/** The browser runner, over signed requests. It alone can start containers, see services/browser-runner. */
import { createHmac } from "node:crypto";

export type Screen = { id: string; vncHost: string; vncPort: number; password: string };
export type NewBrowser = { tenantId: string; hostId: string; mode: "public" | "private"; startedBy: string; startUrl: string; width: number; height: number };

/** A refusal of the runner, with a reason for the person. */
export class RunnerError extends Error {}

export type Runner = ReturnType<typeof browserRunner>;

export function browserRunner(url: string, secret: string) {
  async function call<T>(method: string, path: string, data?: unknown): Promise<T> {
    const body = data === undefined ? "" : JSON.stringify(data);
    const time = String(Math.floor(Date.now() / 1000));
    const key = Buffer.from(secret.slice("whsec_".length), "base64");
    const signature = createHmac("sha256", key).update(`${time}.${method} ${path}\n${body}`).digest("base64");
    const response = await fetch(`${url}${path}`, {
      method, body: body || undefined, headers: { "x-time": time, "x-signature": signature }, signal: AbortSignal.timeout(90_000),
    });
    if (response.ok) return (await response.json()) as T;
    const { error } = (await response.json().catch(() => ({}))) as { error?: string };
    throw new RunnerError(error ?? `The browser service answered ${response.status}.`);
  }
  return {
    start: (wanted: NewBrowser) => call<Screen>("POST", "/browsers", wanted),
    list: (tenantId: string) => call<{ id: string }[]>("GET", `/browsers?tenantId=${encodeURIComponent(tenantId)}`),
    remove: (tenantId: string, id: string) => call("DELETE", `/browsers/${id}?tenantId=${encodeURIComponent(tenantId)}`),
    removePrivate: () => call("DELETE", "/browsers?mode=private"),
  };
}
