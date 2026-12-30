import "server-only";

import { prisma } from "@/lib/server/prisma";
import { logActivity, type ActivityContext } from "@/lib/server/services/activity.service";
import { findHostName } from "@/lib/server/services/host.service";
import type { SessionEvent } from "@/lib/validation/session";

/** Sessions with hosts in the activity log: who connected where, why, and who was refused. */

const hostCalled = async (tenantId: string, hostId: string): Promise<string> => {
  const name = await findHostName(tenantId, hostId);
  return name === undefined ? "an unknown host" : `“${name}”`;
};

/** The app gave no ticket. */
export async function logRefusal(ctx: ActivityContext, hostId: string, reason: string, notes?: string): Promise<void> {
  await logActivity(ctx, "session.refused", `was refused a connection to ${await hostCalled(ctx.tenant.id, hostId)}: ${reason}`, notes);
}

const duration = (seconds: number): string => (seconds < 60 ? `${seconds} s` : `${Math.round(seconds / 60)} min`);

/** What the gateway saw. Only the gateway may say it: the route checks its signature. */
export async function logSessionEvent({ tenantId, userId, hostId, event, reason, seconds, notes }: SessionEvent): Promise<void> {
  const user = await prisma.user.findUnique({ where: { id: userId }, select: { id: true, email: true } });
  if (!user) return;
  const host = await hostCalled(tenantId, hostId);
  const summary = {
    connected: `connected to ${host}`,
    resumed: `came back to the always-on session of ${host}`,
    failed: `could not connect to ${host}${reason ? `: ${reason}` : ""}`,
    ended: `ended the session with ${host}${seconds === undefined ? "" : ` after ${duration(seconds)}`}${reason ? `: ${reason}` : ""}`,
  }[event];
  await logActivity({ tenant: { id: tenantId }, user }, `session.${event}`, summary, notes);
}
