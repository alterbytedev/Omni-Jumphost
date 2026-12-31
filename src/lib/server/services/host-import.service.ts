import "server-only";

import { randomUUID } from "node:crypto";
import { parseCsv, toCsvFile } from "@/lib/csv";
import { prisma } from "@/lib/server/prisma";
import { logActivity, type ActivityContext } from "@/lib/server/services/activity.service";
import { toData } from "@/lib/server/services/host.service";
import { seal } from "@/lib/server/vault";
import { canAskLogin, hostSchema, type HostInput } from "@/lib/validation/host";
import { IMPORT_COLUMNS, MOST_IMPORTED } from "@/lib/validation/host-import";

/** Hosts from a CSV file: all of them, or none when a line is wrong. And the hosts as such a file. */

type Line = HostInput & { password: string };

/** The line of the file, for the person who has to fix it. */
function readLine(cells: Record<string, string>): { host: Line } | { problem: string } {
  const protocol = (cells.protocol || "ssh").trim().toLowerCase();
  const password = cells.password ?? "";
  const parsed = hostSchema.safeParse({
    name: cells.name ?? "", folder: cells.folder ?? "", protocol, address: cells.address ?? "",
    port: cells.port?.trim() ? Number(cells.port) : undefined,
    username: cells.username ?? "", password, notes: cells.notes ?? "",
    oldAlgorithms: false,
    // A line without a password is a host that asks for it.
    askLogin: canAskLogin(protocol) && !password,
  });
  if (parsed.success) return { host: { ...parsed.data, password } };
  const issue = parsed.error.issues[0]!;
  return { problem: `${String(issue.path[0] ?? "line")}: ${issue.message}` };
}

export async function importCsv(ctx: ActivityContext, text: string): Promise<{ added: number; skipped: number } | { error: string }> {
  const [header = [], ...rows] = parseCsv(text, MOST_IMPORTED + 2);
  const columns = header.map((name) => name.trim().toLowerCase());
  const unknown = columns.filter((name) => !(IMPORT_COLUMNS as readonly string[]).includes(name));
  if (!columns.includes("name") || !columns.includes("address") || unknown.length) {
    return { error: `The first line names the columns: ${IMPORT_COLUMNS.join(", ")}. name and address have to be there.` };
  }
  if (!rows.length) return { error: "There is no host under the first line." };
  if (rows.length > MOST_IMPORTED) return { error: `At most ${MOST_IMPORTED} hosts at once. Split the file.` };

  const hosts: Line[] = [];
  const problems: string[] = [];
  rows.forEach((row, index) => {
    const read = readLine(Object.fromEntries(columns.map((name, at) => [name, row[at] ?? ""])));
    if ("host" in read) hosts.push(read.host);
    else problems.push(`Line ${index + 2}, ${read.problem}`);
  });
  if (problems.length) return { error: `Nothing was imported. ${problems.slice(0, 5).join(". ")}${problems.length > 5 ? `. And ${problems.length - 5} more.` : ""}` };

  const tenantId = ctx.tenant.id;
  const key = (folder: string, name: string) => JSON.stringify([folder, name]);
  // All: only the names, to leave out what is there already, as after a second import.
  const there = await prisma.host.findMany({ where: { tenantId }, select: { folder: true, name: true } });
  const taken = new Set(there.map(({ folder, name }) => key(folder, name)));
  const data = hosts.flatMap((host) => {
    const row = toData(host);
    if (taken.has(key(row.folder, row.name))) return [];
    taken.add(key(row.folder, row.name));
    const id = randomUUID();
    return [{ ...row, id, tenantId, secret: seal(id, row.askLogin ? "" : host.password) }];
  });
  if (data.length) {
    await prisma.host.createMany({ data: data.map((row) => ({ ...row, tenantId })) });
    await logActivity(ctx, "host.imported", `imported ${data.length} hosts from a CSV file`);
  }
  return { added: data.length, skipped: hosts.length - data.length };
}

/** The columns of the import, with no password in any line: a saved one never leaves the server. */
export async function exportCsv(ctx: ActivityContext): Promise<string> {
  // All: the file holds every host.
  const hosts = await prisma.host.findMany({
    where: { tenantId: ctx.tenant.id },
    select: { name: true, protocol: true, address: true, port: true, username: true, folder: true, notes: true },
    orderBy: [{ folder: "asc" }, { name: "asc" }],
  });
  await logActivity(ctx, "host.exported", `exported ${hosts.length} hosts to a CSV file`);
  return toCsvFile([[...IMPORT_COLUMNS], ...hosts.map((host) => IMPORT_COLUMNS.map((column) => (column === "password" ? "" : host[column])))]);
}
