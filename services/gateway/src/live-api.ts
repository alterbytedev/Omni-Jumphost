/**
 * The running sessions of one tenant, for the app: list them or end one. Only the app asks, under /sessions, which the
 * proxy in front does not pass on. `x-sessions` says what, and is what the signature covers.
 */
import type { IncomingMessage, ServerResponse } from "node:http";
import { endRunning, listRunning } from "./live.ts";
import { isSigned } from "./storage.ts";

export const SESSIONS_PATH = "/sessions";
export const ENDED_BY_ADMIN = "An administrator ended this session.";

type Asked = { op: "list"; tenantId: string; preview?: boolean } | { op: "end"; tenantId: string; id: string };

export function liveApi({ secret, log }: { secret: string; log: (text: string) => void }) {
  return function handle(request: IncomingMessage, response: ServerResponse): void {
    request.resume();
    const header = String(request.headers["x-sessions"] ?? "");
    if (request.method !== "POST" || !isSigned(secret, request.headers, header)) return void response.writeHead(401).end();
    let asked: Asked;
    try {
      asked = JSON.parse(Buffer.from(header, "base64").toString()) as Asked;
    } catch {
      return void response.writeHead(400).end();
    }
    if (typeof asked.tenantId !== "string" || !asked.tenantId || (asked.op !== "list" && asked.op !== "end")) return void response.writeHead(400).end();
    let data: unknown;
    if (asked.op === "list") data = listRunning(asked.tenantId, asked.preview === true);
    else {
      data = { ended: endRunning(asked.tenantId, asked.id, ENDED_BY_ADMIN) };
      log("a session was ended by an administrator");
    }
    response.writeHead(200, { "Content-Type": "application/json", "Cache-Control": "no-store" }).end(JSON.stringify({ data }));
  };
}
