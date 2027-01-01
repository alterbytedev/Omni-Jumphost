import "server-only";

import { env } from "@/config/env";
import { visibleTo, type Viewer } from "@/lib/server/services/grant.service";
import { prisma } from "@/lib/server/prisma";
import { signBody } from "@/lib/server/signature";
import { isBrowser } from "@/lib/validation/host";

/** Whether the hosts of a person answer. The gateway checks, and holds each answer for a while. */
export interface Reach {
  /** By id of the host. A browser on the jump host is not in it. */
  up: Record<string, boolean>;
  /** So many have no answer yet: ask again soon. */
  pending: number;
}

const NONE: Reach = { up: {}, pending: 0 };

/** Nothing when there is no gateway, or it does not answer. No address leaves the server. */
export async function readReach(tenantId: string, viewer: Viewer): Promise<Reach> {
  if (!env.GATEWAY_URL || !env.GATEWAY_SECRET) return NONE;
  // All: the hosts that the list shows.
  const hosts = await prisma.host.findMany({ where: { tenantId, ...(await visibleTo(tenantId, viewer)) }, select: { id: true, protocol: true, address: true, port: true } });
  const body = JSON.stringify({ targets: hosts.filter(({ protocol }) => !isBrowser(protocol)).map(({ id, address, port }) => ({ id, host: address, port })) });
  try {
    const response = await fetch(`${env.GATEWAY_URL}/reach`, { method: "POST", headers: signBody(env.GATEWAY_SECRET, body), body, cache: "no-store", signal: AbortSignal.timeout(6000) });
    return response.ok ? ((await response.json()) as { data: Reach }).data : NONE;
  } catch {
    // The list shows no dots.
    return NONE;
  }
}
