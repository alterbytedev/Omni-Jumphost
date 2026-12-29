import "server-only";

import { randomBytes } from "node:crypto";
import { env } from "@/config/env";
import type { Target } from "@/config/targets";
import type { HostInfo } from "@/lib/types";
import type { StartSession } from "@/lib/validation/session";

export const TICKET_LIFETIME_MS = 30_000;

/** All the gateway needs for one session. It never goes to a browser. */
export interface GatewaySession {
  screen: { width: number; height: number };
  target: Omit<Target, "label" | "folder">;
}

interface Ticket {
  session: GatewaySession;
  expires: number;
}

// Routes are loaded apart from each other, so the tickets hang on the process. The product needs a table:
// several copies of the app do not share this.
const saved = globalThis as typeof globalThis & { __sessionTickets?: Map<string, Ticket> };
const tickets = (saved.__sessionTickets ??= new Map());

/** The hosts as a browser may see them. */
export const listHosts = (): HostInfo[] =>
  env.targets.map(({ id, label, folder, type, oldAlgorithms }) => ({ id, label, folder, type, oldAlgorithms }));

/** A random ticket that works once, for 30 seconds, or null when there is no such host. */
export function issueTicket({ target: id, width = 1280, height = 800 }: StartSession): string | null {
  const found = env.targets.find((target) => target.id === id);
  if (!found) return null;
  const now = Date.now();
  for (const [old, { expires }] of tickets) if (expires <= now) tickets.delete(old);
  const { type, host, port, username, password, oldAlgorithms } = found;
  const ticket = randomBytes(32).toString("base64url");
  tickets.set(ticket, {
    session: { screen: { width, height }, target: { id, type, host, port, username, password, oldAlgorithms } },
    expires: now + TICKET_LIFETIME_MS,
  });
  return ticket;
}

/** Null when the ticket was used, is too old, or never existed. */
export function redeemTicket(ticket: string): GatewaySession | null {
  const found = tickets.get(ticket);
  tickets.delete(ticket);
  return found && found.expires > Date.now() ? found.session : null;
}
