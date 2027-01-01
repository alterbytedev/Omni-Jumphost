/**
 * Whether the port of a host answers, for the dots in the list of hosts. A check is one TCP connection that closes at
 * once. So that devices are not flooded: an answer holds for two minutes, for everyone, and only a few checks run
 * at a time. Only the app asks, under /reach, which the proxy in front does not pass on.
 */
import type { IncomingMessage, ServerResponse } from "node:http";
import { connect } from "node:net";
import { resolveHost } from "./address.ts";
import { isSigned } from "./storage.ts";

export const REACH_PATH = "/reach";
const HOLDS_MS = 2 * 60_000;
const AT_ONCE = 8;
const TIMEOUT_MS = 3000;
/** How long one request waits. What is not checked by then comes with the next. */
const WAIT_MS = 3000;
const MOST_TARGETS = 500;
const MOST_BYTES = 256 * 1024;

export type Target = { id: string; host: string; port: number };
type Check = (host: string, port: number) => Promise<boolean>;

const dial: Check = async (host, port) => {
  // Refuses an address that leads back into the jump host.
  const address = await resolveHost(host);
  return new Promise((done) => {
    const socket = connect({ host: address, port });
    const end = (isUp: boolean) => {
      socket.destroy();
      done(isUp);
    };
    socket.setTimeout(TIMEOUT_MS, () => end(false));
    socket.once("connect", () => end(true));
    socket.once("error", () => end(false));
  });
};

export function reacher(check: Check = dial, now: () => number = Date.now) {
  const known = new Map<string, { at: number; isUp: boolean }>();
  const checking = new Map<string, Promise<void>>();
  const waiting: (() => void)[] = [];
  let running = 0;

  async function run(key: string, { host, port }: Target): Promise<void> {
    // Woken ones look again: another may have taken the place.
    while (running >= AT_ONCE) await new Promise<void>((free) => waiting.push(free));
    running++;
    try {
      known.set(key, { at: now(), isUp: await check(host, port).catch(() => false) });
    } finally {
      running--;
      checking.delete(key);
      waiting.shift()?.();
    }
  }

  /** By id of the host, what is known. `pending`: how many have no answer yet. */
  return async function reach(targets: readonly Target[], wait = WAIT_MS): Promise<{ up: Record<string, boolean>; pending: number }> {
    for (const [key, { at }] of known) if (now() - at > 60 * 60_000) known.delete(key);
    const asked = targets.slice(0, MOST_TARGETS).map((target) => ({ target, key: `${target.host}:${target.port}` }));
    const started: Promise<void>[] = [];
    for (const { target, key } of asked) {
      const answer = known.get(key);
      if (answer && now() - answer.at < HOLDS_MS) continue;
      let check = checking.get(key);
      if (!check) checking.set(key, (check = run(key, target)));
      // An old answer shows until the new one is there.
      if (!answer) started.push(check);
    }
    let timer: NodeJS.Timeout | undefined;
    if (started.length) await Promise.race([Promise.all(started), new Promise((done) => (timer = setTimeout(done, wait)))]);
    clearTimeout(timer);
    const up: Record<string, boolean> = {};
    let pending = 0;
    for (const { target, key } of asked) {
      const answer = known.get(key);
      if (answer) up[target.id] = answer.isUp;
      else pending++;
    }
    return { up, pending };
  };
}

export function reachApi({ secret, reach = reacher() }: { secret: string; reach?: ReturnType<typeof reacher> }) {
  return function handle(request: IncomingMessage, response: ServerResponse): void {
    const parts: Buffer[] = [];
    let bytes = 0;
    request.on("data", (part: Buffer) => {
      bytes += part.length;
      if (bytes > MOST_BYTES) return void request.destroy();
      parts.push(part);
    });
    request.on("end", () => {
      const body = Buffer.concat(parts).toString();
      if (request.method !== "POST" || !isSigned(secret, request.headers, body)) return void response.writeHead(401).end();
      let targets: unknown;
      try {
        ({ targets } = JSON.parse(body) as { targets?: unknown });
      } catch {
        return void response.writeHead(400).end();
      }
      const isTarget = (one: Target) => typeof one?.id === "string" && typeof one.host === "string" && Number.isInteger(one.port) && one.port > 0 && one.port < 65536;
      if (!Array.isArray(targets) || !targets.every(isTarget)) return void response.writeHead(400).end();
      void reach(targets as Target[]).then((data) =>
        response.writeHead(200, { "Content-Type": "application/json", "Cache-Control": "no-store" }).end(JSON.stringify({ data })),
      );
    });
  };
}
