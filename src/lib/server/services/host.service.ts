import "server-only";

import { randomUUID } from "node:crypto";
import type { Target } from "@/config/targets";
import { prisma } from "@/lib/server/prisma";
import { logActivity, type ActivityContext } from "@/lib/server/services/activity.service";
import { visibleTo, type Viewer } from "@/lib/server/services/grant.service";
import { open, seal } from "@/lib/server/vault";
import type { HostInfo } from "@/lib/types";
import { canAskLogin, DEFAULT_PORTS, isBrowser, type HostDetails, type HostInput, type HostProtocol } from "@/lib/validation/host";

/** Every query names the tenant, so a guessed id never reaches someone else's host. */

/** The hosts that this person may see: no address, no login. */
export async function listHosts(tenantId: string, viewer: Viewer): Promise<HostInfo[]> {
  const visible = await visibleTo(tenantId, viewer);
  // All: the menu and the list show every host of a person, a team has some hundreds at most.
  const rows = await prisma.host.findMany({
    where: { tenantId, ...visible },
    select: { id: true, name: true, folder: true, protocol: true, oldAlgorithms: true, askLogin: true, username: true },
    orderBy: [{ folder: "asc" }, { name: "asc" }, { id: "asc" }],
  });
  // The username stays here: the page only learns whether it has to ask for one.
  return rows.map(({ name, protocol, askLogin, username, ...row }) => ({
    ...row, label: name, type: protocol as HostProtocol, ...(askLogin && { asksLogin: username ? "password" as const : "both" as const }),
  }));
}

/** Where each host is, by id, as one text. Only for who manages hosts: a browser never gets it otherwise. */
export async function readAddresses(tenantId: string): Promise<Record<string, string>> {
  // All: the list shows every host, as `listHosts`.
  const rows = await prisma.host.findMany({ where: { tenantId }, select: { id: true, protocol: true, address: true, port: true } });
  return Object.fromEntries(rows.map(({ id, protocol, address, port }) => [id, !address || port === DEFAULT_PORTS[protocol as HostProtocol] ? address : `${address}:${port}`]));
}

/** Whether this person may open this host, with its name. Null when not, and when it is not there. */
export async function findVisibleHost(tenantId: string, viewer: Viewer, id: string) {
  return prisma.host.findFirst({ where: { id, tenantId, ...(await visibleTo(tenantId, viewer)) }, select: { id: true, name: true } });
}

/** For a line of the activity log. */
export async function findHostName(tenantId: string, id: string): Promise<string | undefined> {
  return (await prisma.host.findFirst({ where: { id, tenantId }, select: { name: true } }))?.name;
}

/** To keep with a recording, so its kind is known when the host is gone. */
export async function findHostProtocol(tenantId: string, id: string): Promise<string> {
  return (await prisma.host.findFirst({ where: { id, tenantId }, select: { protocol: true } }))?.protocol ?? "";
}

/** For the form, of who may manage hosts. Null when it is not there. */
export async function readHost(tenantId: string, id: string): Promise<HostDetails | null> {
  const row = await prisma.host.findFirst({
    where: { id, tenantId },
    select: { id: true, name: true, folder: true, protocol: true, address: true, port: true, username: true, oldAlgorithms: true, askLogin: true, notes: true, sshKeyId: true },
  });
  if (!row) return null;
  return { ...row, protocol: row.protocol as HostProtocol, notes: row.notes ?? "", sshKeyId: row.sshKeyId ?? "" };
}

/** Empty without a key, null when it cannot be read. */
function openKey(saved: { id: string; secret: string } | null | undefined): { key: string; passphrase: string } | null {
  if (!saved) return { key: "", passphrase: "" };
  const text = open(saved.id, saved.secret);
  return text === null ? null : (JSON.parse(text) as { key: string; passphrase: string });
}

/** A key of this tenant, so a guessed id never signs in with someone else's. */
const isKnownKey = async (tenantId: string, id: string): Promise<boolean> => (await prisma.sshKey.count({ where: { id, tenantId } })) > 0;

/** What the gateway needs to sign in. Never for a browser. Password and key are null after another VAULT_KEY. */
export async function readLogin(tenantId: string, id: string) {
  const row = await prisma.host.findFirst({
    where: { id, tenantId },
    select: { protocol: true, address: true, port: true, username: true, secret: true, sshKey: { select: { id: true, secret: true } }, oldAlgorithms: true, askLogin: true },
  });
  if (!row) return null;
  const { protocol, address, secret, sshKey, ...rest } = row;
  const login = openKey(sshKey);
  // A browser has no login, so another VAULT_KEY does not matter to it.
  return { ...rest, id, type: protocol as HostProtocol, host: address, password: isBrowser(protocol) ? "" : open(id, secret), privateKey: login && login.key, passphrase: login?.passphrase ?? "" };
}

export function toData({ name, folder, protocol, address, port, username, oldAlgorithms, askLogin, notes }: HostInput) {
  const browser = isBrowser(protocol);
  return {
    name, protocol, address: address ?? "",
    username: browser ? "" : (username ?? ""),
    folder: folder ?? "",
    port: browser ? 0 : (port ?? DEFAULT_PORTS[protocol]),
    // Only SSH has them.
    oldAlgorithms: protocol === "ssh" && oldAlgorithms,
    askLogin: canAskLogin(protocol) && askLogin,
    notes: notes || null,
  };
}

/** Null when the chosen key is not there. */
export async function createHost(ctx: ActivityContext, input: HostInput & { password: string }): Promise<string | null> {
  const id = randomUUID();
  const tenantId = ctx.tenant.id;
  const data = toData(input);
  const sshKeyId = (input.protocol === "ssh" && !data.askLogin && input.sshKeyId) || null;
  if (sshKeyId && !(await isKnownKey(tenantId, sshKeyId))) return null;
  await prisma.host.create({ data: { ...data, id, tenantId, secret: seal(id, data.askLogin ? "" : input.password), sshKeyId } });
  await logActivity(ctx, "host.created", `added the host “${input.name}”`);
  return id;
}

/**
 * "missing" when it is not there, "key" when the chosen key is not. "password" when the login would go to another place:
 * else who may change a host could send its saved password to a machine of their own. Also when nothing to sign in
 * with would be left. A key needs no such guard: signing in with it does not give it away.
 */
export async function updateHost(ctx: ActivityContext, id: string, input: HostInput): Promise<"saved" | "missing" | "password" | "key"> {
  const tenantId = ctx.tenant.id;
  const old = await readHost(tenantId, id);
  if (!old) return "missing";
  const data = toData(input);
  const moved = (["protocol", "address", "port", "username"] as const).some((field) => data[field] !== old[field]);
  // A browser has no login: the saved one goes. From a browser to a host, a login has to be typed.
  const toBrowser = isBrowser(data.protocol);
  // Only SSH signs in with a key. `undefined` keeps the chosen one.
  const sshKeyId = data.protocol !== "ssh" || data.askLogin ? null : input.sshKeyId === undefined ? undefined : input.sshKeyId || null;
  if (sshKeyId && !(await isKnownKey(tenantId, sshKeyId))) return "key";
  const hasKey = Boolean(sshKeyId === undefined ? old.sshKeyId : sshKeyId);
  // Asking at each connect leaves nothing to give away, and the saved one goes. Turning it off needs a new one.
  if (!data.askLogin && old.askLogin && !input.password && !hasKey && data.protocol !== "telnet") return "password";
  if (!toBrowser && !data.askLogin && !old.askLogin && !input.password) {
    if (isBrowser(old.protocol) && data.protocol !== "telnet" && !hasKey) return "password";
    const losesKey = Boolean(old.sshKeyId) && !hasKey;
    if (moved || losesKey) {
      // An empty saved password, as telnet or a host with a key may have, gives nothing away.
      const saved = (await readLogin(tenantId, id))?.password;
      if (moved && saved !== "" && !isBrowser(old.protocol)) return "password";
      if (losesKey && saved === "" && data.protocol !== "telnet") return "password";
      // It had no password, and gets no key.
      if (saved === "" && data.protocol !== "telnet" && data.protocol !== old.protocol && !hasKey) return "password";
    }
  }
  const password = toBrowser || data.askLogin ? "" : input.password || undefined;
  const { count } = await prisma.host.updateMany({
    where: { id, tenantId },
    data: { ...data, ...(password !== undefined && { secret: seal(id, password) }), ...(sshKeyId !== undefined && { sshKeyId }) },
  });
  if (count === 0) return "missing";
  const login = [password && "password", sshKeyId && sshKeyId !== old.sshKeyId && "SSH key"].filter(Boolean).join(" and ");
  await logActivity(ctx, "host.updated", `changed the host “${data.name}”${login ? `, with a new ${login}` : ""}`);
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
