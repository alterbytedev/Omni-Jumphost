import { createHmac, randomUUID } from "node:crypto";

import type { Owner } from "./files.ts";

/** The answer of the app for one ticket: `GatewaySession` in session-ticket.service.ts, whose files, or a session to watch. */
export type Grant = Session | { owner: Owner; watch?: string };
export type Session = {
  owner: Owner;
  screen: { width: number; height: number };
  /** What the person typed before they connected. */
  notes?: string;
  /** The app says whether this session is recorded. */
  record?: boolean;
  /** Minutes, 0 for none. */
  limits?: { idleMinutes: number; maxMinutes: number };
  target: { id: string; type: "ssh" | "telnet" | "rdp" | "browser-public" | "browser-private"; host: string; port: number; username: string; password: string; privateKey?: string; passphrase?: string; oldAlgorithms: boolean };
};

/** Signed as in src/lib/server/signature.ts of the app. */
function signBody(secret: string, body: string): Record<string, string> {
  const id = randomUUID();
  const time = String(Math.floor(Date.now() / 1000));
  const key = Buffer.from(secret.slice("whsec_".length), "base64");
  const signature = createHmac("sha256", key).update(`${id}.${time}.${body}`).digest("base64");
  return { "webhook-id": id, "webhook-timestamp": time, "webhook-signature": `v1,${signature}` };
}

/** For the activity log of the app. */
export async function sendEvent(appUrl: string, secret: string, event: object, path: "events" | "record" = "events"): Promise<void> {
  const body = JSON.stringify(event);
  const response = await fetch(`${appUrl}/api/sessions/${path}`, {
    method: "POST",
    headers: { "Content-Type": "application/json", ...signBody(secret, body) },
    body,
    signal: AbortSignal.timeout(10_000),
  });
  if (!response.ok) throw new Error(`the app answered ${response.status}`);
}

/** Which of these may not go on, because their person lost the host. */
export async function checkAccess(appUrl: string, secret: string, sessions: { id: string; tenantId: string; userId: string; hostId: string }[]): Promise<string[]> {
  const body = JSON.stringify({ sessions });
  const response = await fetch(`${appUrl}/api/sessions/check`, {
    method: "POST",
    headers: { "Content-Type": "application/json", ...signBody(secret, body) },
    body,
    signal: AbortSignal.timeout(10_000),
  });
  if (!response.ok) throw new Error(`the app answered ${response.status}`);
  return ((await response.json()) as { data: { end: string[] } }).data.end;
}

/** Trades the ticket for what it opens. Undefined when the app refuses it. */
export async function redeemTicket(appUrl: string, secret: string, ticket: string): Promise<Grant | undefined> {
  const body = JSON.stringify({ ticket });
  const response = await fetch(`${appUrl}/api/sessions/redeem`, {
    method: "POST",
    headers: { "Content-Type": "application/json", ...signBody(secret, body) },
    body,
    signal: AbortSignal.timeout(10_000),
  });
  if (response.status === 410) return undefined;
  if (!response.ok) throw new Error(`the app answered ${response.status}`);
  return ((await response.json()) as { data: Grant }).data;
}
