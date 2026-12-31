import "server-only";

import { prisma } from "@/lib/server/prisma";
import { logActivity, type ActivityContext } from "@/lib/server/services/activity.service";
import { findHostName } from "@/lib/server/services/host.service";
import { removeScreenRecordings } from "@/lib/server/services/screen-recordings";
import { hasVault, open, seal } from "@/lib/server/vault";
import type { RecordedEvent, RecordingPartInput, SessionEvent } from "@/lib/validation/session";

/** Sessions with hosts in the activity log: who connected where, why, and who was refused. */

const hostCalled = async (tenantId: string, hostId: string): Promise<string> => {
  const name = await findHostName(tenantId, hostId);
  return name === undefined ? "an unknown host" : `“${name}”`;
};

/** The app gave no ticket. */
export async function logRefusal(ctx: ActivityContext, hostId: string, reason: string, notes?: string): Promise<void> {
  await logActivity(ctx, "session.refused", `was refused a connection to ${await hostCalled(ctx.tenant.id, hostId)}: ${reason}`, { notes });
}

const duration = (seconds: number): string => (seconds < 60 ? `${seconds} s` : `${Math.round(seconds / 60)} min`);

/** What the gateway saw. Only the gateway may say it: the route checks its signature. */
export async function logSessionEvent({ tenantId, userId, hostId, event, reason, seconds, notes, recordingId: id, screen }: SessionEvent): Promise<void> {
  const user = await prisma.user.findUnique({ where: { id: userId }, select: { id: true, email: true } });
  if (!user) return;
  const hostName = await findHostName(tenantId, hostId);
  const host = hostName === undefined ? "an unknown host" : `“${hostName}”`;
  let recordingId = id;
  // A screen has no parts that make its row: the start of the session does.
  if (screen && id && event === "connected" && hostName !== undefined) {
    await prisma.sessionRecording.upsert({ where: { id }, create: { id, tenantId, actor: user.email, hostName, notes: notes || null, screen: true }, update: {} });
  }
  // A session that never started has nothing to watch.
  if (event === "failed") {
    if (screen && id) await removeScreenRecordings([id]);
    recordingId = undefined;
  }
  const summary = {
    connected: `connected to ${host}`,
    resumed: `came back to the always-on session of ${host}`,
    failed: `could not connect to ${host}${reason ? `: ${reason}` : ""}`,
    ended: `ended the session with ${host}${seconds === undefined ? "" : ` after ${duration(seconds)}`}${reason ? `: ${reason}` : ""}`,
  }[event];
  if (event === "ended" && recordingId) await prisma.sessionRecording.updateMany({ where: { id: recordingId, tenantId }, data: { endedAt: new Date() } });
  await logActivity({ tenant: { id: tenantId }, user }, `session.${event}`, summary, { notes, recordingId });
}

/** Only from the gateway. The first part makes the recording, so the order with the events does not matter. */
export async function saveRecordingPart({ tenantId, userId, hostId, notes, recordingId: id, seq, events, truncated }: RecordingPartInput): Promise<void> {
  // Without the key there is no safe place for it, and no host with a saved login either.
  if (!hasVault()) return;
  let found = await prisma.sessionRecording.findUnique({ where: { id }, select: { tenantId: true } });
  if (!found) {
    const user = await prisma.user.findUnique({ where: { id: userId }, select: { email: true } });
    const hostName = await findHostName(tenantId, hostId);
    if (!user || hostName === undefined) return;
    found = await prisma.sessionRecording.upsert({ where: { id }, create: { id, tenantId, actor: user.email, hostName, notes: notes || null }, update: {}, select: { tenantId: true } });
  }
  if (found.tenantId !== tenantId) return;
  const data = seal(id, JSON.stringify(events));
  await prisma.recordingPart.upsert({ where: { recordingId_seq: { recordingId: id, seq } }, create: { recordingId: id, tenantId, seq, data }, update: {} });
  if (truncated) await prisma.sessionRecording.updateMany({ where: { id, tenantId }, data: { truncated } });
}

/** Whether this screen recording is one of the tenant: ask before its file is read. */
export async function hasScreenRecording(tenantId: string, id: string): Promise<boolean> {
  return Boolean(await prisma.sessionRecording.findFirst({ where: { id, tenantId, screen: true }, select: { id: true } }));
}

/** For who may read the activity log, of the own tenant. Null when it is not there, also after its time. */
export async function readRecording(tenantId: string, id: string) {
  const row = await prisma.sessionRecording.findFirst({
    where: { id, tenantId },
    select: { actor: true, hostName: true, notes: true, startedAt: true, endedAt: true, truncated: true, screen: true, parts: { select: { data: true }, orderBy: { seq: "asc" } } },
  });
  if (!row) return null;
  const { parts, ...rest } = row;
  const opened = parts.map((part) => open(id, part.data));
  // Another VAULT_KEY: it cannot be read any more.
  return { ...rest, events: opened.flatMap((text) => (text === null ? [] : (JSON.parse(text) as RecordedEvent[]))), isUnreadable: opened.includes(null) };
}
