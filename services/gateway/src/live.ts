/**
 * The sessions that run now. They are listed for the app, watched and ended by it, and end by themselves at the limits
 * of their tenant. An always-on terminal has no limits.
 */
import { randomUUID } from "node:crypto";
import type { Session } from "./session.ts";

const CHECK_MS = 5000;
const MINUTE = 60_000;
/** The end of a terminal, for a preview and for who starts to watch. */
const TAIL = 64 * 1024;
const PREVIEW = 8 * 1024;

export const IDLE_REASON = "The session was idle for too long.";
export const TOO_LONG_REASON = "The longest duration of a session was reached.";

type Running = {
  session: Session;
  since: number;
  lastInput: number;
  end: (reason: string) => void;
  isKept: () => boolean;
  tail: Buffer[];
  bytes: number;
  size: { cols: number; rows: number };
  /** guacd calls the desktop so, and lets others join it. */
  desktop?: string;
  watchers: Set<Watcher>;
};

/** Who looks along with a session. */
export type Watcher = {
  output: (data: Buffer) => void;
  size: (cols: number, rows: number) => void;
  /** The session ended. */
  gone: () => void;
};

const running = new Map<string, Running>();

export type Tracked = {
  /** A key, a click or a mouse move of the person. */
  input: () => void;
  gone: () => void;
  /** What a terminal printed, and the size it has. */
  output: (data: Buffer) => void;
  size: (cols: number, rows: number) => void;
  /** The connection of guacd, once a desktop or browser shows. */
  desktop: (connection: string) => void;
};

function remove(id: string): void {
  const found = running.get(id);
  if (!found) return;
  running.delete(id);
  for (const watcher of found.watchers) watcher.gone();
}

export function track(session: Session, end: (reason: string) => void, isKept: () => boolean = () => false): Tracked {
  const id = randomUUID();
  const now = Date.now();
  running.set(id, { session, since: now, lastInput: now, end, isKept, tail: [], bytes: 0, size: { cols: 80, rows: 24 }, watchers: new Set() });
  return {
    input(): void {
      const found = running.get(id);
      if (found) found.lastInput = Date.now();
    },
    gone(): void { remove(id); },
    output(data): void {
      const found = running.get(id);
      if (!found) return;
      found.tail.push(data);
      found.bytes += data.length;
      while (found.bytes > TAIL && found.tail.length > 1) found.bytes -= found.tail.shift()!.length;
      for (const watcher of found.watchers) watcher.output(data);
    },
    size(cols, rows): void {
      const found = running.get(id);
      if (!found) return;
      found.size = { cols, rows };
      for (const watcher of found.watchers) watcher.size(cols, rows);
    },
    desktop(connection): void {
      const found = running.get(id);
      if (found) found.desktop = connection;
    },
  };
}

/** What a watcher starts with. Undefined when there is no such session in this tenant. */
export function watch(tenantId: string, id: string, watcher: Watcher) {
  const found = running.get(id);
  if (!found || found.session.owner.tenantId !== tenantId) return undefined;
  found.watchers.add(watcher);
  return {
    type: found.session.target.type,
    screen: found.session.screen,
    desktop: found.desktop,
    size: found.size,
    tail: Buffer.concat(found.tail),
    stop: (): void => void found.watchers.delete(watcher),
  };
}

/** `isPreview`: also the end of what each terminal shows, in base64. */
export function listRunning(tenantId?: string, isPreview = false) {
  const now = Date.now();
  return [...running]
    .filter(([, { session }]) => !tenantId || session.owner.tenantId === tenantId)
    .map(([id, { session: { owner, target, notes }, since, lastInput, isKept, tail }]) => ({
      id, tenantId: owner.tenantId, userId: owner.userId, hostId: target.id, type: target.type, notes: notes ?? "",
      since, idleSeconds: Math.floor((now - lastInput) / 1000), kept: isKept(),
      ...(isPreview && { preview: Buffer.concat(tail).subarray(-PREVIEW).toString("base64") }),
    }));
}

/** False when there is no such session in this tenant. */
export function endRunning(tenantId: string, id: string, reason: string): boolean {
  const found = running.get(id);
  if (!found || found.session.owner.tenantId !== tenantId) return false;
  remove(id);
  found.end(reason);
  return true;
}

export function endExpired(now = Date.now()): void {
  for (const [id, { session: { limits }, since, lastInput, isKept, end }] of running) {
    if (!limits || isKept()) continue;
    const reason = limits.maxMinutes && now - since >= limits.maxMinutes * MINUTE ? TOO_LONG_REASON
      : limits.idleMinutes && now - lastInput >= limits.idleMinutes * MINUTE ? IDLE_REASON
      : "";
    if (!reason) continue;
    remove(id);
    end(reason);
  }
}

setInterval(endExpired, CHECK_MS).unref();
