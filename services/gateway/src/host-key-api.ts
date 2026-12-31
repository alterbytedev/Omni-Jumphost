/**
 * The saved key of a host, for the app: read it, or trust the one that was refused. Only the app asks, under /host-keys,
 * which the proxy in front does not pass on. `x-host-keys` says what, and is what the signature covers.
 */
import type { IncomingMessage, ServerResponse } from "node:http";
import { readHostKey, trustHostKey } from "./host-keys.ts";
import { isSigned } from "./storage.ts";

export const HOST_KEYS_PATH = "/host-keys";

type Asked = { op: "read"; name: string } | { op: "trust"; name: string; fingerprint: string };

export function hostKeyApi({ secret, log }: { secret: string; log: (text: string) => void }) {
  return function handle(request: IncomingMessage, response: ServerResponse): void {
    request.resume();
    const header = String(request.headers["x-host-keys"] ?? "");
    if (request.method !== "POST" || !isSigned(secret, request.headers, header)) return void response.writeHead(401).end();
    let data: unknown;
    try {
      const asked = JSON.parse(Buffer.from(header, "base64").toString()) as Asked;
      if (typeof asked.name !== "string" || (asked.op !== "read" && asked.op !== "trust")) return void response.writeHead(400).end();
      if (asked.op === "read") data = { key: readHostKey(asked.name) };
      else {
        data = { trusted: trustHostKey(asked.name, asked.fingerprint) };
        log("a new host key was trusted by an administrator");
      }
    } catch (error) {
      log(`host keys not read: ${(error as Error).message}`);
      return void response.writeHead(500).end();
    }
    response.writeHead(200, { "Content-Type": "application/json", "Cache-Control": "no-store" }).end(JSON.stringify({ data }));
  };
}
