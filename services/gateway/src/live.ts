/**
 * The sessions that run now. They are listed for the app, ended by it, and end by themselves at the limits of their
 * tenant. An always-on terminal has no limits.
 */
import { randomUUID } from "node:crypto";
import type { Session } from "./session.ts";

const CHECK_MS = 5000;
const MINUTE = 60_000;

export const IDLE_REASON = "The session was idle for too long.";
export const TOO_LONG_REASON = "The longest duration of a session was reached.";

type Running = {
  session: Session;
  since: number;
  lastInput: number;
  end: (reason: string) => void;
  isKept: () => boolean;
};

const running = new Map<string, Running>();

export type Tracked = {
  /** A key, a click or a mouse move of the person. */
  input: () => void;
  gone: () => void;
};

export function track(session: Session, end: (reason: string) => void, isKept: () => boolean = () => false): Tracked {
  const id = randomUUID();
  const now = Date.now();
  running.set(id, { session, since: now, lastInput: now, end, isKept });
  return {
    input(): void {
      const found = running.get(id);
      if (found) found.lastInput = Date.now();
    },
    gone(): void { running.delete(id); },
  };
}

export function listRunning(tenantId?: string) {
  const now = Date.now();
  return [...running]
    .filter(([, { session }]) => !tenantId || session.owner.tenantId === tenantId)
    .map(([id, { session: { owner, target, notes }, since, lastInput, isKept }]) => ({
      id, tenantId: owner.tenantId, userId: owner.userId, hostId: target.id, type: target.type, notes: notes ?? "",
      since, idleSeconds: Math.floor((now - lastInput) / 1000), kept: isKept(),
    }));
}

/** False when there is no such session in this tenant. */
export function endRunning(tenantId: string, id: string, reason: string): boolean {
  const found = running.get(id);
  if (!found || found.session.owner.tenantId !== tenantId) return false;
  running.delete(id);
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
    running.delete(id);
    end(reason);
  }
}

setInterval(endExpired, CHECK_MS).unref();
