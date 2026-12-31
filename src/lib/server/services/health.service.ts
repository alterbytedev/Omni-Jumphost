import "server-only";

import { statfs } from "node:fs/promises";
import { env } from "@/config/env";
import { listPublicBrowsers } from "@/lib/server/browser-runner";
import { prisma } from "@/lib/server/prisma";
import { hasVault } from "@/lib/server/vault";
import { formatBytes } from "@/lib/files";

/** A pooler lets a question wait for minutes while the database is gone. */
const PATIENCE_MS = 3000;

/** Whether this server reaches the database now. */
export async function isDatabaseReachable(): Promise<boolean> {
  let timer: ReturnType<typeof setTimeout> | undefined;
  try {
    const tooLate = new Promise<never>((_, reject) => {
      timer = setTimeout(() => reject(new Error(`The database did not answer within ${PATIENCE_MS} ms`)), PATIENCE_MS);
    });
    await Promise.race([prisma.$queryRaw`SELECT 1`, tooLate]);
    return true;
  } catch (error) {
    // Not in the error log: that is in the database that does not answer.
    console.error("[health]", error);
    return false;
  } finally {
    clearTimeout(timer);
  }
}

export interface HealthCheck {
  name: string;
  /** "off": not set up, and nothing is wrong. */
  state: "ok" | "problem" | "off";
  detail: string;
}

/** Less free than this, and recordings and files soon do not fit. */
const LOW_DISK = 2 * 1024 ** 3;

async function gateway(): Promise<HealthCheck> {
  const name = "Jump host gateway";
  if (!env.GATEWAY_URL) return { name, state: "off", detail: "GATEWAY_URL is not set, so the app cannot ask it." };
  try {
    // Any answer is one: it has no page of its own.
    await fetch(env.GATEWAY_URL, { cache: "no-store", signal: AbortSignal.timeout(PATIENCE_MS) });
    return { name, state: "ok", detail: "It answers." };
  } catch {
    return { name, state: "problem", detail: "No answer, so no session can start. See: docker compose logs gateway" };
  }
}

async function browsers(): Promise<HealthCheck> {
  const name = "Browser service";
  if (!env.RUNNER_URL || !env.RUNNER_SECRET) return { name, state: "off", detail: "Without it there are no browser hosts." };
  try {
    // A tenant that is not there: only whether it answers.
    await listPublicBrowsers("health");
    return { name, state: "ok", detail: "It answers." };
  } catch {
    return { name, state: "problem", detail: "No answer, so browser hosts do not start. See: docker compose logs runner" };
  }
}

async function disk(): Promise<HealthCheck> {
  const name = "Disk for recordings and files";
  if (!env.RECORDINGS_DIR) return { name, state: "off", detail: "RECORDINGS_DIR is not set." };
  try {
    const { bavail, bsize } = await statfs(env.RECORDINGS_DIR);
    const free = bavail * bsize;
    return { name, state: free < LOW_DISK ? "problem" : "ok", detail: `${formatBytes(free)} free.` };
  } catch {
    return { name, state: "problem", detail: "The folder of the recordings cannot be read." };
  }
}

/** For the page of the person who runs the site. */
export async function checkHealth(): Promise<HealthCheck[]> {
  const [database, ...rest] = await Promise.all([isDatabaseReachable(), gateway(), browsers(), disk()]);
  return [
    { name: "Database", state: database ? "ok" : "problem", detail: database ? "It answers." : "No answer." },
    ...rest,
    { name: "Vault key", state: hasVault() ? "ok" : "problem", detail: hasVault() ? "Set. Keep a copy of it with your backups." : "VAULT_KEY is not set, so no password can be saved." },
  ];
}
