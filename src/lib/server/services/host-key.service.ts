import "server-only";

import { env } from "@/config/env";
import { logActivity, type ActivityContext } from "@/lib/server/services/activity.service";
import { prisma } from "@/lib/server/prisma";
import { signBody } from "@/lib/server/signature";
import type { KnownHostKey } from "@/lib/types";

/** The SSH key or RDP certificate of a host. The gateway keeps them, under `address:port`. */

type Asked = { op: "read"; name: string } | { op: "trust"; name: string; fingerprint: string };

/** Null when there is no gateway, or it does not answer. */
async function askGateway<T>(asked: Asked): Promise<T | null> {
  if (!env.GATEWAY_URL || !env.GATEWAY_SECRET) return null;
  const header = Buffer.from(JSON.stringify(asked)).toString("base64");
  try {
    const response = await fetch(`${env.GATEWAY_URL}/host-keys`, {
      method: "POST",
      headers: { ...signBody(env.GATEWAY_SECRET, header), "x-host-keys": header },
      cache: "no-store",
      signal: AbortSignal.timeout(5000),
    });
    return response.ok ? ((await response.json()) as { data: T }).data : null;
  } catch {
    // The form says that the jump host does not answer.
    return null;
  }
}

/** Only SSH and RDP show who they are. The address comes from the row of this tenant, never from the browser. */
async function findHost(tenantId: string, id: string) {
  const host = await prisma.host.findFirst({ where: { id, tenantId }, select: { name: true, protocol: true, address: true, port: true } });
  if (!host || (host.protocol !== "ssh" && host.protocol !== "rdp")) return null;
  return { name: host.name, at: `${host.address}:${host.port}` };
}

/** `key` is null when no connection saved one yet. */
export async function readHostKey(tenantId: string, id: string): Promise<{ key: KnownHostKey | null } | "missing" | "unreachable"> {
  const host = await findHost(tenantId, id);
  if (!host) return "missing";
  return (await askGateway<{ key: KnownHostKey | null }>({ op: "read", name: host.at })) ?? "unreachable";
}

export async function trustHostKey(ctx: ActivityContext, id: string, fingerprint: string): Promise<"trusted" | "missing" | "changed" | "unreachable"> {
  const host = await findHost(ctx.tenant.id, id);
  if (!host) return "missing";
  const answer = await askGateway<{ trusted: boolean }>({ op: "trust", name: host.at, fingerprint });
  if (!answer) return "unreachable";
  if (!answer.trusted) return "changed";
  await logActivity(ctx, "host.key-approved", `trusted the new host key of “${host.name}”: ${fingerprint}`);
  return "trusted";
}
