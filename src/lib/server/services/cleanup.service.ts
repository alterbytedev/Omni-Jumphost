import "server-only";

import { matching, logActivity, type ActivityContext } from "@/lib/server/services/activity.service";
import { removeCopied } from "@/lib/server/services/recording-copy.service";
import { readStorage } from "@/lib/server/services/recording-storage.service";
import { removeScreenRecordings, screenSize } from "@/lib/server/services/screen-recordings";
import { recordingWhere } from "@/lib/server/services/session-log.service";
import { prisma } from "@/lib/server/prisma";
import { inTurn } from "@/lib/utils";
import { activityParamsSchema, recordingParamsSchema, toActivityFilter } from "@/lib/validation/activity";
import type { Cleanup } from "@/lib/validation/cleanup";

/** How much the recordings and the activity log take, and deleting from them by hand. */

/** A recording without an end that started this recently may still run. */
const MAY_RUN_MS = 24 * 60 * 60 * 1000;
/** Rows of one round, so that a long list does not make one huge query. */
const ROUND = 500;
/** The lines that say who deleted stay until the time of the log is over. */
const PROOF = ["activity.deleted", "recordings.deleted"];

/** Bytes of each of these recordings: its encrypted parts, or its screen file. */
export async function readRecordingSizes(tenantId: string, ids: string[]): Promise<Record<string, number>> {
  if (!ids.length) return {};
  const [parts, screens] = await Promise.all([
    prisma.$queryRaw<{ id: string; bytes: bigint }[]>`SELECT "recordingId" AS id, sum(octet_length(data)) AS bytes FROM "RecordingPart" WHERE "tenantId" = ${tenantId} AND "recordingId" = ANY(${ids}) GROUP BY 1`,
    // All: at most the ids of one page.
    prisma.sessionRecording.findMany({ where: { tenantId, id: { in: ids }, screen: true }, select: { id: true } }),
  ]);
  const files = await Promise.all(screens.map(async ({ id }) => [id, await screenSize(id)] as const));
  return Object.fromEntries([...parts.map(({ id, bytes }) => [id, Number(bytes)] as const), ...files]);
}

export async function readRecordingTotal(tenantId: string): Promise<{ count: number; bytes: number }> {
  const [count, parts, screens] = await Promise.all([
    prisma.sessionRecording.count({ where: { tenantId } }),
    prisma.$queryRaw<{ bytes: bigint | null }[]>`SELECT sum(octet_length(data)) AS bytes FROM "RecordingPart" WHERE "tenantId" = ${tenantId}`,
    // All: every screen file has to be looked at for its size.
    prisma.sessionRecording.findMany({ where: { tenantId, screen: true }, select: { id: true } }),
  ]);
  let bytes = Number(parts[0]?.bytes ?? 0);
  const rounds = Array.from({ length: Math.ceil(screens.length / ROUND) }, (_, round) => screens.slice(round * ROUND, (round + 1) * ROUND));
  await inTurn(rounds, async (round) => {
    for (const size of await Promise.all(round.map(({ id }) => screenSize(id)))) bytes += size;
  });
  return { count, bytes };
}

export async function readLogTotal(tenantId: string): Promise<{ count: number; bytes: number }> {
  const [row] = await prisma.$queryRaw<{ count: bigint; bytes: bigint | null }[]>`SELECT count(*) AS count, sum(pg_column_size(entry.*)) AS bytes FROM "ActivityLog" AS entry WHERE "tenantId" = ${tenantId}`;
  return { count: Number(row?.count ?? 0), bytes: Number(row?.bytes ?? 0) };
}

const counted = (count: number, one: string, many: string): string => `${count} ${count === 1 ? one : many}`;
const how = (what: Cleanup): string => ("ids" in what ? "ticked" : "matching" in what ? "all that a filter showed" : "all");

/** With their files and their copies. One that may still run stays, and so does one whose copy cannot be removed. */
export async function deleteRecordings(ctx: ActivityContext, what: Cleanup): Promise<{ deleted: number; kept: number }> {
  const tenantId = ctx.tenant.id;
  const chosen = "ids" in what ? { tenantId, id: { in: what.ids } } : "matching" in what ? recordingWhere(tenantId, recordingParamsSchema.parse(what.matching)) : { tenantId };
  const where = { AND: [chosen, { tenantId }] };
  const storage = await readStorage();
  const running = { endedAt: null, startedAt: { gt: new Date(Date.now() - MAY_RUN_MS) } };
  const kept = await prisma.sessionRecording.count({ where: { AND: [where, running] } });
  let deleted = 0;
  const nextRound = async (after: string): Promise<void> => {
    const rows = await prisma.sessionRecording.findMany({ where: { AND: [where, { NOT: running }, { id: { gt: after } }] }, select: { id: true, screen: true, copiedAt: true, copyName: true }, orderBy: { id: "asc" }, take: ROUND });
    const last = rows.at(-1);
    if (!last) return;
    const copied = rows.filter(({ copiedAt }) => copiedAt);
    const local = rows.filter(({ copiedAt }) => !copiedAt);
    await removeScreenRecordings(local.filter(({ screen }) => screen).map(({ id }) => id));
    const ids = local.map(({ id }) => id);
    deleted += (await prisma.sessionRecording.deleteMany({ where: { tenantId, id: { in: ids } } })).count;
    deleted += await removeCopied(tenantId, storage, copied);
    // Else a line of the log would lead nowhere.
    await prisma.activityLog.updateMany({ where: { tenantId, recordingId: { in: ids } }, data: { recordingId: null } });
    await nextRound(last.id);
  };
  await nextRound("");
  if (deleted) await logActivity(ctx, "recordings.deleted", `deleted ${counted(deleted, "recording", "recordings")} (${how(what)})`);
  return { deleted, kept };
}

export async function deleteActivity(ctx: ActivityContext, what: Cleanup, timeZone: string): Promise<number> {
  const tenantId = ctx.tenant.id;
  const chosen = "ids" in what ? { tenantId, id: { in: what.ids } } : "matching" in what ? matching(tenantId, toActivityFilter(activityParamsSchema.parse(what.matching), undefined, timeZone)) : { tenantId };
  const { count } = await prisma.activityLog.deleteMany({ where: { AND: [chosen, { tenantId }, { action: { notIn: PROOF } }] } });
  if (count) await logActivity(ctx, "activity.deleted", `deleted ${counted(count, "line", "lines")} of the activity log (${how(what)})`);
  return count;
}
