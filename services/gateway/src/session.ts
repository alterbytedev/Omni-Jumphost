import { createHmac, randomUUID } from "node:crypto";

/** The answer of the app for one ticket: `GatewaySession` in session-ticket.service.ts. */
export type Session = {
  relay: "lite" | "own";
  screen: { width: number; height: number };
  target: { id: string; type: "ssh"; host: string; port: number; username: string; password: string };
};

export type Guacd = { host: string; port: number };

/** Signed as in src/lib/server/signature.ts of the app. */
function signBody(secret: string, body: string): Record<string, string> {
  const id = randomUUID();
  const time = String(Math.floor(Date.now() / 1000));
  const key = Buffer.from(secret.slice("whsec_".length), "base64");
  const signature = createHmac("sha256", key).update(`${id}.${time}.${body}`).digest("base64");
  return { "webhook-id": id, "webhook-timestamp": time, "webhook-signature": `v1,${signature}` };
}

/** Trades the ticket for the settings of one session. Undefined when the app refuses it. */
export async function redeemTicket(appUrl: string, secret: string, ticket: string): Promise<Session | undefined> {
  const body = JSON.stringify({ ticket });
  const response = await fetch(`${appUrl}/api/sessions/redeem`, {
    method: "POST",
    headers: { "Content-Type": "application/json", ...signBody(secret, body) },
    body,
    signal: AbortSignal.timeout(10_000),
  });
  if (response.status === 410) return undefined;
  if (!response.ok) throw new Error(`the app answered ${response.status}`);
  return ((await response.json()) as { data: Session }).data;
}

/** guacd parameters, named as in https://guacamole.apache.org/doc/gug/configuring-guacamole.html#ssh */
export function guacdParameters({ target }: Session): Record<string, string> {
  return {
    hostname: target.host,
    port: String(target.port),
    username: target.username,
    password: target.password,
    "terminal-type": "xterm-256color",
    "server-alive-interval": "30",
  };
}
