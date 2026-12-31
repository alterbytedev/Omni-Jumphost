import "server-only";

import { Prisma } from "@/generated/prisma";
import { prisma } from "@/lib/server/prisma";
import { reportError } from "@/lib/server/report-error";
import { removeScreenRecordings } from "@/lib/server/services/screen-recordings";
import { daysFromNow } from "@/lib/utils";
import type { ActiveTenant } from "@/lib/types";
import type { ActivityFilter } from "@/lib/validation/activity";

export const ACTIVITY_PAGE_SIZE = 25;
const DEFAULT_RETENTION_DAYS = 90;
const MAX_SUMMARY = 200;

/** Who does something, and where. Services that write data take this instead of a bare tenant id. */
export interface ActivityContext {
  tenant: Pick<ActiveTenant, "id">;
  user: { id: string; email: string };
}

export async function readLogRetention(tenantId: string): Promise<number> {
  const tenant = await prisma.tenant.findUnique({ where: { id: tenantId }, select: { logRetentionDays: true } });
  return tenant?.logRetentionDays ?? DEFAULT_RETENTION_DAYS;
}

/** Entries and recordings that are older than the tenant keeps them. */
async function deleteOldLogs(tenantId: string): Promise<void> {
  const cutoff = daysFromNow(-(await readLogRetention(tenantId)));
  await prisma.activityLog.deleteMany({ where: { tenantId, createdAt: { lt: cutoff } } });
  // All: the file of every screen recording whose time is over has to go with its row.
  const screens = await prisma.sessionRecording.findMany({ where: { tenantId, startedAt: { lt: cutoff }, screen: true }, select: { id: true } });
  await removeScreenRecordings(screens.map(({ id }) => id));
  // A row with a copy on the storage goes with that copy, see recording-copy.service.ts.
  await prisma.sessionRecording.deleteMany({ where: { tenantId, startedAt: { lt: cutoff }, copiedAt: null } });
}

/** A shorter time takes effect at once. */
export async function setLogRetention(tenantId: string, days: number): Promise<void> {
  await prisma.tenant.update({ where: { id: tenantId }, data: { logRetentionDays: days } });
  await deleteOldLogs(tenantId);
}

/**
 * Writes down that someone changed something in their tenant.
 *
 * Call it after the change worked. `action` is "area.verb" (`member.removed`),
 * `summary` the sentence after the person (`removed ana@example.com`). A failure
 * to write is reported and never stops the change itself.
 */
export async function logActivity(
  { tenant, user }: ActivityContext,
  action: string,
  summary: string,
  { notes, recordingId }: { notes?: string; recordingId?: string } = {}
): Promise<void> {
  try {
    await prisma.activityLog.create({
      data: {
        tenantId: tenant.id,
        actor: user.email,
        actorId: user.id,
        action,
        summary: summary.slice(0, MAX_SUMMARY),
        notes: notes || null,
        recordingId: recordingId || null,
      },
    });
    await deleteOldLogs(tenant.id);
  } catch (error) {
    await reportError(error, "activity-log");
  }
}

/** Where a page starts: the time and id of an entry, as `time_id`. Safe to give to the browser. */
export type ActivityCursor = string;

const CURSOR = /^(\d{4}-\d{2}-\d{2}T[\d:.]+Z)_([\w-]{1,40})$/;

const toCursor = (entry: { createdAt: Date; id: string }): ActivityCursor =>
  `${entry.createdAt.toISOString()}_${entry.id}`;

function parseCursor(cursor: string | undefined) {
  const match = cursor ? CURSOR.exec(cursor) : null;
  const createdAt = match ? new Date(match[1]) : null;
  return match && createdAt && !Number.isNaN(createdAt.getTime()) ? { createdAt, id: match[2] } : null;
}

const select = { id: true, actor: true, summary: true, notes: true, recordingId: true, createdAt: true } as const;
type Entry = { id: string; actor: string; summary: string; notes: string | null; recordingId: string | null; createdAt: Date };

/**
 * The rows next to a cursor. A row comparison `(createdAt, id) < (...)` is a
 * boundary the index can jump to, so it costs the same on page 1 and page 4000.
 * Prisma's `where` would make it an OR that scans from the start. Values are parameters.
 */
function nextTo(tenantId: string, edge: { createdAt: Date; id: string }, direction: "older" | "newer", filter: ActivityFilter) {
  const when = Prisma.sql`(${edge.createdAt.toISOString()}::timestamp(3), ${edge.id}::text)`;
  const conditions = [
    Prisma.sql`"tenantId" = ${tenantId}`,
    direction === "older" ? Prisma.sql`("createdAt", id) < ${when}` : Prisma.sql`("createdAt", id) > ${when}`,
    ...(filter.from ? [Prisma.sql`"createdAt" >= ${filter.from.toISOString()}::timestamp(3)`] : []),
    ...(filter.to ? [Prisma.sql`"createdAt" < ${filter.to.toISOString()}::timestamp(3)`] : []),
    ...(filter.type === "sessions" ? [Prisma.sql`action LIKE 'session.%'`] : []),
    ...(filter.type === "changes" ? [Prisma.sql`action NOT LIKE 'session.%'`] : []),
    ...(filter.type === "recorded" ? [Prisma.sql`action = 'session.connected' AND "recordingId" IS NOT NULL`] : []),
  ];
  const order = direction === "older" ? Prisma.sql`"createdAt" DESC, id DESC` : Prisma.sql`"createdAt" ASC, id ASC`;
  return Prisma.sql`SELECT id, actor, summary, notes, "recordingId", "createdAt" FROM "ActivityLog"
    WHERE ${Prisma.join(conditions, " AND ")} ORDER BY ${order} LIMIT ${ACTIVITY_PAGE_SIZE + 1}`;
}

/** The same filter as in `nextTo`, for a query of Prisma. */
function matching(tenantId: string, { type, from, to }: ActivityFilter): Prisma.ActivityLogWhereInput {
  const session = { action: { startsWith: "session." } };
  return {
    tenantId,
    ...((from || to) && { createdAt: { gte: from, lt: to } }),
    ...(type === "sessions" && session),
    ...(type === "changes" && { NOT: session }),
    // One line for each recording: the one of its start.
    ...(type === "recorded" && { action: "session.connected", recordingId: { not: null } }),
  };
}

/**
 * Newest first, 25 at a time, with the position of the page as a cursor instead of
 * an offset and without a total. Every page costs the same however many entries
 * there are: it is read straight from the index. The tenant comes from the
 * server, never from the request. A cursor that makes no sense gives the first page.
 */
export async function listActivity(
  tenantId: string,
  { before, after }: { before?: string; after?: string } = {},
  filter: ActivityFilter = { type: "all" }
) {
  const from = parseCursor(before);
  const to = parseCursor(after);
  const edge = from ?? to;
  const toNewer = Boolean(to && !from);
  // One more than a page tells whether there is another page, without counting.
  const rows: Entry[] = edge
    ? await prisma.$queryRaw<Entry[]>(nextTo(tenantId, edge, toNewer ? "newer" : "older", filter))
    : await prisma.activityLog.findMany({
        where: matching(tenantId, filter),
        orderBy: [{ createdAt: "desc" }, { id: "desc" }],
        take: ACTIVITY_PAGE_SIZE + 1,
        select,
      });
  if (rows.length === 0 && edge) return listActivity(tenantId, {}, filter);

  const more = rows.length > ACTIVITY_PAGE_SIZE;
  const page = rows.slice(0, ACTIVITY_PAGE_SIZE);
  const items = toNewer ? page.reverse() : page;
  return {
    items,
    // There is a page after this one when we came from the other side, or when a probe row exists.
    olderCursor: items.length > 0 && (toNewer ? true : more) ? toCursor(items[items.length - 1]) : undefined,
    newerCursor: items.length > 0 && (from ? true : to ? more : false) ? toCursor(items[0]) : undefined,
  };
}

/** A file for an audit: the newest entries, at most this many. */
export const ACTIVITY_EXPORT_SIZE = 10_000;

export function exportActivity(tenantId: string, filter: ActivityFilter = { type: "all" }) {
  return prisma.activityLog.findMany({
    where: matching(tenantId, filter),
    orderBy: [{ createdAt: "desc" }, { id: "desc" }],
    take: ACTIVITY_EXPORT_SIZE,
    select: { createdAt: true, actor: true, action: true, summary: true, notes: true },
  });
}
