import "server-only";

import { randomBytes } from "node:crypto";
import { env } from "@/config/env";
import type { Target } from "@/config/targets";
import { noteHostUse } from "@/lib/server/services/host-use.service";
import { findVisibleHost, readLogin } from "@/lib/server/services/host.service";
import { readSessionLimits } from "@/lib/server/services/session-limit.service";
import { isRecorded } from "@/lib/server/services/recording-settings.service";
import type { HostProtocol } from "@/lib/validation/host";
import type { StartSession } from "@/lib/validation/session";
import type { SessionLimits } from "@/lib/validation/tenant";

export const TICKET_LIFETIME_MS = 30_000;

/** Whose files on the jump host: a person, in one tenant. */
export interface FileOwner {
  tenantId: string;
  userId: string;
}

/** All the gateway needs for one session. It never goes to a browser. */
export interface GatewaySession {
  owner: FileOwner;
  screen: { width: number; height: number };
  /** What the person typed before they connected. The gateway sends it back with what happens. */
  notes: string;
  /** Decided here, from the site settings. */
  record: boolean;
  limits: SessionLimits;
  /** `host` of a browser is its start page. */
  target: Omit<Target, "label" | "folder" | "type"> & { type: HostProtocol; privateKey: string; passphrase: string };
}

interface Ticket {
  /** A session with a host, only the files of a person, or a session of someone to watch. */
  grant: GatewaySession | { owner: FileOwner; watch?: string };
  expires: number;
}

// Routes are loaded apart from each other, so the tickets hang on the process. The product needs a table:
// several copies of the app do not share this.
const saved = globalThis as typeof globalThis & { __sessionTickets?: Map<string, Ticket> };
const tickets = (saved.__sessionTickets ??= new Map());

/**
 * The gateway takes a session only from a page at APP_URL or MORE_URLS. Says where to go when the page is at another
 * address, so people are not left with "the connection was lost". Null when the address is right.
 */
export function wrongAddress(origin: string | null): string | null {
  const allowed = [env.APP_URL, ...(env.MORE_URLS?.split(",") ?? [])].map((url) => URL.parse(url.trim())?.origin);
  if (origin && allowed.includes(origin)) return null;
  return `Sessions do not work at this address. Open the page at ${env.APP_URL}, or let an admin add this address to MORE_URLS.`;
}

/** A random ticket that works once, for 30 seconds. */
function issue(grant: Ticket["grant"]): string {
  const now = Date.now();
  for (const [old, { expires }] of tickets) if (expires <= now) tickets.delete(old);
  const ticket = randomBytes(32).toString("base64url");
  tickets.set(ticket, { grant, expires: now + TICKET_LIFETIME_MS });
  return ticket;
}

/** For one request about the files of a person. */
export const issueFilesTicket = (owner: FileOwner): { ticket: string } => ({ ticket: issue({ owner }) });

/** To look along with a running session of the tenant. Who may is decided before this. */
export const issueWatchTicket = (owner: FileOwner, watch: string): string => issue({ owner, watch });

/** A ticket for a session with a host, or why there is none. */
export async function issueTicket({ tenantId, userId }: FileOwner, { target: id, width = 1280, height = 800, notes = "", ...typed }: StartSession, seesAll: boolean): Promise<{ ticket: string; isRecorded?: true } | { error: string }> {
  // The same answer as for a host that is not there, so nobody learns which ids exist.
  const found = (await findVisibleHost(tenantId, { userId, seesAll }, id)) && (await readLogin(tenantId, id));
  if (!found) return { error: "This host does not exist" };
  const { type, host, port, privateKey, passphrase, oldAlgorithms, askLogin } = found;
  // Else what a person typed is ignored: nobody signs in to a saved login as someone else.
  const username = askLogin ? found.username || typed.username || "" : found.username;
  const password = askLogin ? typed.password || "" : found.password;
  if (askLogin && (!username || !password)) return { error: "Enter the username and the password of this host." };
  if (password === null || privateKey === null) return { error: "The saved login cannot be read, because VAULT_KEY changed. Edit the host and type it again." };
  const [record, limits] = await Promise.all([isRecorded(type), readSessionLimits(tenantId), noteHostUse(tenantId, userId, id)]);
  return {
    ticket: issue({ owner: { tenantId, userId }, screen: { width, height }, notes, record, limits, target: { id, type, host, port, username, password, privateKey, passphrase, oldAlgorithms } }),
    // For the red mark above the session.
    ...(record && { isRecorded: true as const }),
  };
}

/** Null when the ticket was used, is too old, or never existed. */
export function redeemTicket(ticket: string): Ticket["grant"] | null {
  const found = tickets.get(ticket);
  tickets.delete(ticket);
  return found && found.expires > Date.now() ? found.grant : null;
}
