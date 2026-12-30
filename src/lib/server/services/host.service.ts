import "server-only";

import { randomUUID } from "node:crypto";
import type { Target } from "@/config/targets";
import { prisma } from "@/lib/server/prisma";
import { logActivity, type ActivityContext } from "@/lib/server/services/activity.service";
import { visibleTo, type Viewer } from "@/lib/server/services/grant.service";
import { open, seal } from "@/lib/server/vault";
import type { HostInfo } from "@/lib/types";
import { DEFAULT_PORTS, isBrowser, type HostDetails, type HostInput, type HostProtocol } from "@/lib/validation/host";

/** Every query names the tenant, so a guessed id never reaches someone else's host. */

/** The hosts that this person may see: no address, no login. */
export async function listHosts(tenantId: string, viewer: Viewer): Promise<HostInfo[]> {
  const visible = await visibleTo(tenantId, viewer);
  // All: the menu and the list show every host of a person, a team has some hundreds at most.
  const rows = await prisma.host.findMany({
    where: { tenantId, ...visible },
    select: { id: true, name: true, folder: true, protocol: true, oldAlgorithms: true },
    orderBy: [{ folder: "asc" }, { name: "asc" }, { id: "asc" }],
  });
  return rows.map(({ name, protocol, ...row }) => ({ ...row, label: name, type: protocol as HostProtocol }));
}

/** Whether this person may open this host, with its name. Null when not, and when it is not there. */
export async function findVisibleHost(tenantId: string, viewer: Viewer, id: string) {
  return prisma.host.findFirst({ where: { id, tenantId, ...(await visibleTo(tenantId, viewer)) }, select: { id: true, name: true } });
}

/** For the form, of who may manage hosts. Null when it is not there. */
export async function readHost(tenantId: string, id: string): Promise<HostDetails | null> {
  const row = await prisma.host.findFirst({
    where: { id, tenantId },
    select: { id: true, name: true, folder: true, protocol: true, address: true, port: true, username: true, oldAlgorithms: true, notes: true },
  });
  return row && { ...row, protocol: row.protocol as HostProtocol, notes: row.notes ?? "" };
}

/** What the gateway needs to sign in. Never for a browser. The password is null after another VAULT_KEY. */
export async function readLogin(tenantId: string, id: string) {
  const row = await prisma.host.findFirst({
    where: { id, tenantId },
    select: { protocol: true, address: true, port: true, username: true, secret: true, oldAlgorithms: true },
  });
  if (!row) return null;
  const { protocol, address, secret, ...rest } = row;
  // A browser has no login, so another VAULT_KEY does not matter to it.
  return { ...rest, id, type: protocol as HostProtocol, host: address, password: isBrowser(protocol) ? "" : open(id, secret) };
}

function toData({ name, folder, protocol, address, port, username, oldAlgorithms, notes }: HostInput) {
  const browser = isBrowser(protocol);
  return {
    name, protocol, address: address ?? "",
    username: browser ? "" : (username ?? ""),
    folder: folder ?? "",
    port: browser ? 0 : (port ?? DEFAULT_PORTS[protocol]),
    // Only SSH has them.
    oldAlgorithms: protocol === "ssh" && oldAlgorithms,
    notes: notes || null,
  };
}

export async function createHost(ctx: ActivityContext, input: HostInput & { password: string }): Promise<string> {
  const id = randomUUID();
  await prisma.host.create({ data: { ...toData(input), id, tenantId: ctx.tenant.id, secret: seal(id, input.password) } });
  await logActivity(ctx, "host.created", `added the host “${input.name}”`);
  return id;
}

/**
 * "missing" when it is not there. "password" when the login would go to another place: else who may change a host
 * could send its saved password to a machine of their own.
 */
export async function updateHost(ctx: ActivityContext, id: string, input: HostInput): Promise<"saved" | "missing" | "password"> {
  const tenantId = ctx.tenant.id;
  const old = await readHost(tenantId, id);
  if (!old) return "missing";
  const data = toData(input);
  const moved = (["protocol", "address", "port", "username"] as const).some((field) => data[field] !== old[field]);
  // A browser has no login: the saved one goes. From a browser to a host, a login has to be typed.
  const toBrowser = isBrowser(data.protocol);
  if (!toBrowser && !input.password) {
    if (isBrowser(old.protocol) && data.protocol !== "telnet") return "password";
    // An empty saved password, as telnet may have, gives nothing away.
    if (moved && (await readLogin(tenantId, id))?.password !== "") return "password";
  }
  const password = toBrowser ? "" : input.password || undefined;
  const { count } = await prisma.host.updateMany({ where: { id, tenantId }, data: { ...data, ...(password !== undefined && { secret: seal(id, password) }) } });
  if (count === 0) return "missing";
  await logActivity(ctx, "host.updated", `changed the host “${data.name}”`);
  return "saved";
}

/** False when it does not exist or belongs to another tenant. */
export async function deleteHost(ctx: ActivityContext, id: string): Promise<boolean> {
  const tenantId = ctx.tenant.id;
  const old = await readHost(tenantId, id);
  if (!old) return false;
  const { count } = await prisma.host.deleteMany({ where: { id, tenantId } });
  if (count > 0) await logActivity(ctx, "host.deleted", `deleted the host “${old.name}”`);
  return count > 0;
}

export const hasHosts = async (tenantId: string): Promise<boolean> => (await prisma.host.count({ where: { tenantId }, take: 1 })) > 0;

/** Puts the hosts of `.env` in an empty list, and says how many. */
export async function importHosts(ctx: ActivityContext, targets: readonly Target[]): Promise<number> {
  const tenantId = ctx.tenant.id;
  if (await hasHosts(tenantId)) return 0;
  const { count } = await prisma.host.createMany({
    data: targets.map(({ label, folder, type, host, port, username, password, oldAlgorithms }) => {
      const id = randomUUID();
      return { id, tenantId, name: label, folder, protocol: type, address: host, port, username, oldAlgorithms, secret: seal(id, password) };
    }),
  });
  await logActivity(ctx, "host.imported", `imported ${count} hosts from .env`);
  return count;
}
