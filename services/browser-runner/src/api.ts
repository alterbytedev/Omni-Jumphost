/** Signed requests of the app and the gateway. A browser never reaches this. */
import { createHmac, timingSafeEqual } from "node:crypto";
import type { IncomingMessage, ServerResponse } from "node:http";
import { Refused, type browsers, type NewBrowser } from "./browsers.ts";

const MOST_AGE_S = 60;

export function signature(secret: string, time: string, method: string, path: string, body: string): string {
  const key = Buffer.from(secret.replace(/^whsec_/, ""), "base64");
  return createHmac("sha256", key).update(`${time}.${method} ${path}\n${body}`).digest("base64");
}

function isSigned(secret: string, request: IncomingMessage, body: string): boolean {
  const time = String(request.headers["x-time"] ?? "");
  if (!(Math.abs(Date.now() / 1000 - Number(time)) <= MOST_AGE_S)) return false;
  const given = Buffer.from(String(request.headers["x-signature"] ?? ""));
  const right = Buffer.from(signature(secret, time, request.method ?? "", request.url ?? "", body));
  return given.length === right.length && timingSafeEqual(given, right);
}

const ID = /^[A-Za-z0-9_-]{1,64}$/;

/** Undefined when it is not what it should be. */
export function readNewBrowser(value: unknown): NewBrowser | undefined {
  const { tenantId, hostId, mode, startedBy, startUrl, width, height } = (value ?? {}) as Record<string, unknown>;
  const isId = (text: unknown): text is string => typeof text === "string" && ID.test(text);
  if (!isId(tenantId) || !isId(hostId) || !isId(startedBy) || (mode !== "public" && mode !== "private")) return;
  if (typeof startUrl !== "string" || startUrl.length > 253 || (startUrl && !/^https?:\/\/\S+$/.test(startUrl))) return;
  const size = (number: unknown, otherwise: number): number => Math.min(3840, Math.max(320, Math.round(Number(number) || otherwise)));
  return { tenantId, hostId, mode, startedBy, startUrl, width: size(width, 1280), height: size(height, 800) };
}

export function api(secret: string, own: ReturnType<typeof browsers>, log: (text: string) => void) {
  return async (request: IncomingMessage, response: ServerResponse): Promise<void> => {
    const answer = (status: number, data: unknown): void => void response.writeHead(status, { "Content-Type": "application/json" }).end(JSON.stringify(data));
    try {
      let body = "";
      for await (const part of request.setEncoding("utf8")) {
        body += part;
        if (body.length > 10_000) return answer(413, { error: "Too large" });
      }
      if (!isSigned(secret, request, body)) return answer(401, { error: "Not signed" });
      const url = new URL(request.url ?? "/", "http://runner");
      const tenantId = url.searchParams.get("tenantId") ?? "";
      const id = /^\/browsers\/([0-9a-f]+)$/.exec(url.pathname)?.[1];

      if (request.method === "POST" && url.pathname === "/browsers") {
        const wanted = readNewBrowser(JSON.parse(body));
        if (!wanted) return answer(400, { error: "Wrong input" });
        const screen = await own.start(wanted);
        log(`browser ${screen.id}: ${wanted.mode}, host ${wanted.hostId}, user ${wanted.startedBy}`);
        return answer(200, screen);
      }
      if (request.method === "GET" && url.pathname === "/browsers") return answer(200, await own.list(tenantId));
      if (request.method === "DELETE" && id) {
        const removed = await own.remove(tenantId, id);
        if (removed) log(`browser ${id}: removed`);
        return answer(removed ? 200 : 404, {});
      }
      if (request.method === "DELETE" && url.pathname === "/browsers" && url.searchParams.get("mode") === "private") {
        return answer(200, { removed: await own.removePrivate() });
      }
      return answer(404, { error: "Not found" });
    } catch (error) {
      log(`failed: ${(error as Error).message}`);
      if (error instanceof Refused) return answer(error.status, { error: error.message });
      return answer(502, { error: "The browser did not start." });
    }
  };
}
