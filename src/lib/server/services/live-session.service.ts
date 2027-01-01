import "server-only";

import { env } from "@/config/env";
import { getPermissions } from "@/lib/server/permissions";
import { prisma } from "@/lib/server/prisma";
import { logActivity, type ActivityContext } from "@/lib/server/services/activity.service";
import { seesAllHosts } from "@/lib/server/services/grant.service";
import { findHostName, findVisibleHost } from "@/lib/server/services/host.service";
import { issueWatchTicket } from "@/lib/server/services/session-ticket.service";
import { signBody } from "@/lib/server/signature";
import { findTenant } from "@/lib/server/tenant";
import { plainText } from "@/lib/transcript";
import type { RunningSession } from "@/lib/types";
import type { CheckedSession } from "@/lib/validation/session";
import { inTurn } from "@/lib/utils";

/** The sessions that run now. The gateway holds them, and every request to it names the tenant. */

type Asked = { op: "list"; tenantId: string; preview?: boolean } | { op: "end"; tenantId: string; id: string };
type Listed = { id: string; userId: string; hostId: string; type: string; notes: string; since: number; idleSeconds: number; kept: boolean; preview?: string };

/** Null when there is no gateway, or it does not answer. */
async function askGateway<T>(asked: Asked): Promise<T | null> {
  if (!env.GATEWAY_URL || !env.GATEWAY_SECRET) return null;
  const header = Buffer.from(JSON.stringify(asked)).toString("base64");
  try {
    const response = await fetch(`${env.GATEWAY_URL}/sessions`, {
      method: "POST",
      headers: { ...signBody(env.GATEWAY_SECRET, header), "x-sessions": header },
      cache: "no-store",
      signal: AbortSignal.timeout(5000),
    });
    return response.ok ? ((await response.json()) as { data: T }).data : null;
  } catch {
    // The page says that the jump host does not answer.
    return null;
  }
}

/** Lines of a terminal on a tile of the wall. */
const PREVIEW_LINES = 12;

const readPreview = (tail: string): string =>
  plainText([[0, "o", Buffer.from(tail, "base64").toString()]]).split("\n").filter(Boolean).slice(-PREVIEW_LINES).join("\n");

/** Oldest first. Null when the gateway does not answer. `isPreview`: with the end of each terminal, for who may watch. */
export async function listRunning(tenantId: string, isPreview = false): Promise<RunningSession[] | null> {
  const listed = await askGateway<Listed[]>({ op: "list", tenantId, ...(isPreview && { preview: true }) });
  if (!listed) return null;
  if (!listed.length) return [];
  const [members, hosts] = await Promise.all([
    // All: only the people and hosts of the running sessions.
    prisma.tenantMember.findMany({ where: { tenantId, userId: { in: listed.map(({ userId }) => userId) } }, select: { userId: true, user: { select: { email: true } } } }),
    prisma.host.findMany({ where: { tenantId, id: { in: listed.map(({ hostId }) => hostId) } }, select: { id: true, name: true } }),
  ]);
  const people = new Map(members.map(({ userId, user }) => [userId, user.email]));
  const names = new Map(hosts.map(({ id, name }) => [id, name]));
  return listed
    .sort((a, b) => a.since - b.since)
    .map(({ id, userId, hostId, type, notes, since, idleSeconds, kept, preview }) => ({
      id, type, notes, kept, idleSeconds,
      ...(preview !== undefined && { preview: readPreview(preview) }),
      since: new Date(since),
      who: people.get(userId) ?? "Someone who was removed",
      host: names.get(hostId) ?? "A removed host",
    }));
}

export async function endRunningSession(ctx: ActivityContext, id: string, reason = ""): Promise<"ended" | "gone" | "unreachable"> {
  const tenantId = ctx.tenant.id;
  const running = await listRunning(tenantId);
  if (!running) return "unreachable";
  const session = running.find((one) => one.id === id);
  if (!session) return "gone";
  const answer = await askGateway<{ ended: boolean }>({ op: "end", tenantId, id });
  if (!answer) return "unreachable";
  if (!answer.ended) return "gone";
  await logActivity(ctx, "session.ended-by-admin", `ended the session of ${session.who} with “${session.host}”`, { notes: reason || undefined });
  return "ended";
}

/** When each person last opened the wall, so that its refreshes do not fill the log. */
const looked = new Map<string, number>();
const LOOK_AGAIN_MS = 15 * 60 * 1000;

/** The wall shows what is on the screens of others: that goes into the activity log. */
export async function logWallView(ctx: ActivityContext): Promise<void> {
  const key = `${ctx.tenant.id}/${ctx.user.id}`;
  const now = Date.now();
  if (now - (looked.get(key) ?? 0) < LOOK_AGAIN_MS) return;
  looked.set(key, now);
  await logActivity(ctx, "session.wall-viewed", "opened the live view of the running sessions");
}

/** A ticket to look along, and a line in the activity log. */
export async function watchRunningSession(ctx: ActivityContext, id: string): Promise<{ ticket: string; type: string } | "gone" | "unreachable"> {
  const tenantId = ctx.tenant.id;
  const running = await listRunning(tenantId);
  if (!running) return "unreachable";
  const session = running.find((one) => one.id === id);
  if (!session) return "gone";
  await logActivity(ctx, "session.watched", `watched the session of ${session.who} with “${session.host}”`);
  return { ticket: issueWatchTicket({ tenantId, userId: ctx.user.id }, id), type: session.type };
}

async function mayGoOn({ tenantId, userId, hostId }: CheckedSession): Promise<boolean> {
  const [user, tenant] = await Promise.all([
    prisma.user.findUnique({ where: { id: userId }, select: { id: true, superAdmin: true } }),
    findTenant(userId),
  ]);
  if (!user || tenant?.id !== tenantId) return false;
  const permissions = await getPermissions(user);
  if (!permissions.includes("hosts:connect")) return false;
  const seesAll = seesAllHosts(permissions);
  return Boolean(seesAll ? await findHostName(tenantId, hostId) : await findVisibleHost(tenantId, { userId, seesAll }, hostId));
}

/** The ids whose person may not use that host any more. */
export async function sessionsWithoutAccess(sessions: CheckedSession[]): Promise<string[]> {
  const ended: string[] = [];
  // One after the other: this asks every few seconds, and must not take every database connection.
  await inTurn(sessions, async (session) => {
    if (!(await mayGoOn(session))) ended.push(session.id);
  });
  return ended;
}
