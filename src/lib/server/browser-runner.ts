import "server-only";

import { createHmac } from "node:crypto";
import { env } from "@/config/env";
import { reportError } from "@/lib/server/report-error";
import type { HostInfo } from "@/lib/types";

/**
 * The browser runner, services/browser-runner, over signed requests. The app only asks which public browsers run, and
 * removes them. The gateway starts them.
 */

interface RunningBrowser {
  id: string;
  hostId: string;
  mode: "public" | "private";
  /** The id of the person. */
  startedBy: string;
}

async function call<T>(method: "GET" | "DELETE", path: string, timeoutMs: number): Promise<T> {
  const time = String(Math.floor(Date.now() / 1000));
  const key = Buffer.from(env.RUNNER_SECRET!.slice("whsec_".length), "base64");
  const signature = createHmac("sha256", key).update(`${time}.${method} ${path}\n`).digest("base64");
  const response = await fetch(`${env.RUNNER_URL}${path}`, {
    method,
    headers: { "x-time": time, "x-signature": signature },
    cache: "no-store",
    signal: AbortSignal.timeout(timeoutMs),
  });
  // Gone already is removed too.
  if (!response.ok && response.status !== 404) throw new Error(`The browser service answered ${response.status}`);
  return (await response.json()) as T;
}

const isSetUp = (): boolean => Boolean(env.RUNNER_URL && env.RUNNER_SECRET);

/** The public browsers of a tenant that run. */
export async function listPublicBrowsers(tenantId: string): Promise<RunningBrowser[]> {
  if (!isSetUp()) return [];
  const all = await call<RunningBrowser[]>("GET", `/browsers?tenantId=${encodeURIComponent(tenantId)}`, 2000);
  return all.filter(({ mode }) => mode === "public");
}

/** Removes the public browser of a host, with its logins. Everyone in it is disconnected. */
export async function removePublicBrowser(tenantId: string, hostId: string): Promise<void> {
  const found = (await listPublicBrowsers(tenantId)).filter((browser) => browser.hostId === hostId);
  await Promise.all(found.map(({ id }) => call("DELETE", `/browsers/${id}?tenantId=${encodeURIComponent(tenantId)}`, 30_000)));
}

/** Marks the hosts whose public browser runs. Without an answer of the runner none is marked, and the list still shows. */
export async function markRunning(hosts: HostInfo[], { tenantId, userId, canManage }: { tenantId: string; userId: string; canManage: boolean }): Promise<HostInfo[]> {
  if (!hosts.some(({ type }) => type === "browser-public")) return hosts;
  try {
    const running = new Map((await listPublicBrowsers(tenantId)).map((browser) => [browser.hostId, browser.startedBy]));
    return hosts.map((host) => {
      const startedBy = running.get(host.id);
      return startedBy === undefined ? host : { ...host, running: { canDisable: canManage || startedBy === userId } };
    });
  } catch (error) {
    await reportError(error, "browser-runner");
    return hosts;
  }
}
