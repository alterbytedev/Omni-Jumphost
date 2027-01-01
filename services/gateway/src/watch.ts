/**
 * Looking along with a running session, for an administrator. A terminal sends what it printed last and then what it
 * prints. A desktop or browser is joined in guacd, read only. Nothing that the watcher types or clicks arrives.
 */
import { randomUUID } from "node:crypto";
import type { Socket } from "node:net";
import type { WebSocket } from "ws";
import { relay, UPSTREAM_ERROR } from "./guac.ts";
import { keepAlive } from "./heartbeat.ts";
import { watch } from "./live.ts";
import { encode } from "./protocol.ts";

/** The app decided when this started who may watch. Who may no longer loses it at the latest now. */
export const WATCH_MS = 30 * 60 * 1000;
const MOST_WAITING = 4 * 1024 * 1024;
const GONE = "The session has ended.";

export function startWatch(ws: WebSocket, tenantId: string, id: string, guacd: { host: string; port: number }, log: (text: string) => void): void {
  let closed = false;
  let isDesktop = false;
  let socket: Socket | undefined;
  let found: ReturnType<typeof watch>;

  const close = (why: string, reason = ""): void => {
    if (closed) return;
    closed = true;
    clearTimeout(timer);
    stopHeartbeat();
    found?.stop();
    socket?.destroy();
    log(`watching closed: ${why}`);
    if (reason && ws.readyState === ws.OPEN) ws.send(isDesktop ? encode("error", reason, UPSTREAM_ERROR) : JSON.stringify({ type: "closed", reason }));
    ws.close(1000);
  };
  const stopHeartbeat = keepAlive(ws, () => close("the browser stopped answering"));
  const timer = setTimeout(() => close("watched for long enough", "Watching stops after 30 minutes. Start it again."), WATCH_MS);
  timer.unref();
  ws.on("error", (error) => log(`browser: ${error.message}`));
  ws.on("close", () => close("the browser left"));

  found = watch(tenantId, id, {
    output: (data) => {
      if (closed || isDesktop) return;
      ws.send(data);
      // A line too slow for the output must not fill the memory of the gateway.
      if (ws.bufferedAmount > MOST_WAITING) close("the browser is too slow", "Your connection is too slow to watch this.");
    },
    size: (cols, rows) => { if (!closed && !isDesktop) ws.send(JSON.stringify({ type: "size", cols, rows })); },
    gone: () => close("the session ended", GONE),
  });
  if (!found) return close("no such session", GONE);
  isDesktop = found.type === "rdp" || found.type.startsWith("browser-");
  log("watching started");

  if (!isDesktop) {
    ws.send(JSON.stringify({ type: "ready", ...found.size }));
    if (found.tail.length) ws.send(found.tail);
    return;
  }
  if (!found.desktop) return close("the desktop does not show yet", "This session is still starting.");
  relay(ws, {
    guacd, protocol: found.type === "rdp" ? "rdp" : "vnc", join: found.desktop, name: "watch", screen: found.screen,
    values: { "read-only": "true" }, reasons: {}, id: randomUUID(), log,
    close: (why, reason) => close(why, reason), isClosed: () => closed,
    opened: (toGuacd) => { socket = toGuacd; },
  });
}
