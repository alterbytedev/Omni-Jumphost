import "server-only";

import { open, rm, stat } from "node:fs/promises";
import { join } from "node:path";
import { Readable } from "node:stream";
import { env } from "@/config/env";

/** The screen recordings that guacd writes, one file each, named after the row of `SessionRecording`. */
const NAME = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

const pathOf = (id: string): string | null => (env.RECORDINGS_DIR && NAME.test(id) ? join(env.RECORDINGS_DIR, id) : null);

/** The caller checks who may see it. Null when there is no file. */
export async function openScreenRecording(id: string): Promise<{ stream: ReadableStream; size: number } | null> {
  const path = pathOf(id);
  if (!path) return null;
  const file = await open(path).catch((error: NodeJS.ErrnoException) => {
    if (error.code === "ENOENT") return null;
    throw error;
  });
  if (!file) return null;
  const { size } = await file.stat();
  return { stream: Readable.toWeb(file.createReadStream()) as ReadableStream, size };
}

export async function removeScreenRecordings(ids: string[]): Promise<void> {
  await Promise.all(ids.flatMap((id) => pathOf(id) ?? []).map((path) => rm(path, { force: true })));
}

/** Bytes of the file, 0 when there is none. */
export async function screenSize(id: string): Promise<number> {
  const path = pathOf(id);
  if (!path) return 0;
  return stat(path).then(({ size }) => size).catch((error: NodeJS.ErrnoException) => {
    if (error.code === "ENOENT") return 0;
    throw error;
  });
}
