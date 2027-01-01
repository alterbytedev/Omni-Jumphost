import "server-only";

import { Readable } from "node:stream";
import { prisma } from "@/lib/server/prisma";
import { reportError } from "@/lib/server/report-error";
import { RuleError } from "@/lib/server/rules";
import { askStorage, readStorage, storageAnswer } from "@/lib/server/services/recording-storage.service";
import { openScreenRecording, removeScreenRecordings } from "@/lib/server/services/screen-recordings";
import { readLogRetention } from "@/lib/server/services/activity.service";
import { readRecording } from "@/lib/server/services/session-log.service";
import { daysFromNow, inTurn } from "@/lib/utils";
import type { RecordedEvent } from "@/lib/validation/session";
import type { RecordingStorage } from "@/lib/validation/recording";

/**
 * Copies finished recordings to the storage, from a timed job. A copy that fails is tried again on a later run.
 * A screen goes as the file of guacd (.guac), a terminal as an asciinema file (.cast), which is not encrypted.
 */
const AT_ONCE = 5;
/** A session whose end was never written down, such as after a restart of the gateway, counts as over after this. */
const OVER_AFTER_DAYS = 2;

type Row = { id: string; tenantId: string; startedAt: Date; endedAt: Date | null; screen: boolean };

/** The terminal, in the format of asciinema, version 2. */
export function toCast(events: RecordedEvent[], startedAt: Date): string {
  const size = events.find(([, kind]) => kind === "r")?.[2] ?? "80x24";
  const [width, height] = size.split("x").map(Number);
  const header = { version: 2, width, height, timestamp: Math.floor(startedAt.getTime() / 1000) };
  return [header, ...events.map(([at, kind, text]) => [at / 1000, kind, text])].map((line) => `${JSON.stringify(line)}\n`).join("");
}

async function contentOf({ id, tenantId, startedAt, screen }: Row): Promise<{ body: Readable; size: number }> {
  if (screen) {
    const file = await openScreenRecording(id);
    if (!file) throw new RuleError("The file of this recording is not on this server.");
    return { body: Readable.fromWeb(file.stream as Parameters<typeof Readable.fromWeb>[0]), size: file.size };
  }
  const recording = await readRecording(tenantId, id);
  if (!recording || recording.isUnreadable) throw new RuleError("The recording cannot be read, because VAULT_KEY changed.");
  const text = Buffer.from(toCast(recording.events, startedAt));
  return { body: Readable.from([text]), size: text.length };
}

async function copy(storage: RecordingStorage, row: Row): Promise<void> {
  const { id, tenantId, startedAt, endedAt, screen } = row;
  const name = `recordings/${tenantId}/${startedAt.toISOString().slice(0, 7)}/${id}.${screen ? "guac" : "cast"}`;
  const { body, size } = await contentOf(row);
  let kept: number | undefined;
  try {
    kept = (await storageAnswer(await askStorage("put", storage, { name, body, size }))).size;
  } finally {
    body.destroy();
  }
  if (kept !== size) throw new RuleError("The copy on the storage has another size than the recording.");
  await prisma.sessionRecording.updateMany({ where: { id, tenantId }, data: { copiedAt: new Date(), copyName: name, copyTriedAt: new Date(), copyError: null } });
  // Only of a session that ended: the file of a running one still grows.
  if (screen && endedAt && storage.deleteLocal) await removeScreenRecordings([id]);
}

/** Copies that are older than their tenant keeps them go, and then their rows. */
async function removeExpiredCopies(storage: RecordingStorage | null): Promise<void> {
  // All: one row for each tenant with a copy.
  const tenants = await prisma.sessionRecording.findMany({ where: { copiedAt: { not: null } }, distinct: ["tenantId"], select: { tenantId: true } });
  await inTurn(tenants, async ({ tenantId }) => {
    const before = daysFromNow(-(await readLogRetention(tenantId)));
    const rows = await prisma.sessionRecording.findMany({ where: { tenantId, copiedAt: { not: null }, startedAt: { lt: before } }, select: { id: true, copyName: true }, take: AT_ONCE * 10 });
    await removeCopied(tenantId, storage, rows);
  });
}

/** The copy first, then the file and the row. A copy that the storage does not remove now keeps its row. */
export async function removeCopied(tenantId: string, storage: RecordingStorage | null, rows: readonly { id: string; copyName: string | null }[]): Promise<number> {
  let removed = 0;
  await inTurn([...rows], async ({ id, copyName }) => {
    // Without a storage, the copy stays where it was put.
    if (storage && copyName) {
      try {
        await storageAnswer(await askStorage("remove", storage, { name: copyName }));
      } catch (error) {
        if (!(error instanceof RuleError)) throw error;
        // The storage is off: the row stays, and a later run tries again.
        return;
      }
    }
    await removeScreenRecordings([id]);
    await prisma.sessionRecording.deleteMany({ where: { id, tenantId } });
    removed++;
  });
  return removed;
}

export async function copyRecordings(): Promise<void> {
  const storage = await readStorage();
  if (storage) {
    const rows = await prisma.sessionRecording.findMany({
      where: {
        copiedAt: null,
        startedAt: { gte: new Date(storage.since) },
        OR: [{ endedAt: { not: null } }, { startedAt: { lt: daysFromNow(-OVER_AFTER_DAYS) } }],
      },
      // What was never tried first, so one that keeps failing holds up no other.
      orderBy: [{ copyTriedAt: { sort: "asc", nulls: "first" } }, { startedAt: "asc" }],
      take: AT_ONCE,
      select: { id: true, tenantId: true, startedAt: true, endedAt: true, screen: true },
    });
    await inTurn(rows, async (row) => {
      try {
        await copy(storage, row);
      } catch (error) {
        if (!(error instanceof RuleError)) await reportError(error, "recording-copy");
        const copyError = error instanceof RuleError ? error.message : "Something went wrong.";
        await prisma.sessionRecording.updateMany({ where: { id: row.id, tenantId: row.tenantId }, data: { copyTriedAt: new Date(), copyError } });
      }
    });
  }
  await removeExpiredCopies(storage);
}

/** The screen of a recording whose local file is gone. The caller checks who may see it. Null when there is no copy. */
export async function openCopy(tenantId: string, id: string): Promise<{ stream: ReadableStream; size?: number } | null> {
  const row = await prisma.sessionRecording.findFirst({ where: { id, tenantId, screen: true, copiedAt: { not: null } }, select: { copyName: true } });
  const storage = row?.copyName ? await readStorage() : null;
  if (!row?.copyName || !storage) return null;
  const response = await askStorage("get", storage, { name: row.copyName });
  const size = Number(response.headers["content-length"] ?? Number.NaN);
  return { stream: Readable.toWeb(response) as ReadableStream, ...(Number.isFinite(size) && { size }) };
}

/** Why the last copy of these recordings failed, by their id. */
export async function readCopyErrors(tenantId: string, ids: string[]): Promise<Map<string, string>> {
  if (ids.length === 0) return new Map();
  // All: at most the recordings of one page of the activity log.
  const rows = await prisma.sessionRecording.findMany({ where: { tenantId, id: { in: ids }, copyError: { not: null } }, select: { id: true, copyError: true } });
  return new Map(rows.map(({ id, copyError }) => [id, copyError!]));
}
