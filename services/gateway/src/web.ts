/** A browser on the jump host: the runner starts it, guacd shows it over VNC. */
import { randomUUID } from "node:crypto";
import type { Socket } from "node:net";
import type { WebSocket } from "ws";
import type { Audit } from "./audit.ts";
import { recordingValues, relay, UPSTREAM_ERROR } from "./guac.ts";
import { keepAlive } from "./heartbeat.ts";
import { track } from "./live.ts";
import { encode } from "./protocol.ts";
import { RunnerError, type Runner, type Screen } from "./runner.ts";
import type { Session } from "./session.ts";

/** While a browser starts, the page hears from us, or it gives up. */
const WAITING_MS = 3000;

export async function startBrowser(ws: WebSocket, session: Session, { guacd, runner, audit, screenId }: { guacd: { host: string; port: number }; runner: Runner | undefined; audit?: Audit; screenId?: string }, log: (text: string) => void): Promise<void> {
  const { owner: { tenantId, userId }, screen, target } = session;
  const mode = target.type === "browser-public" ? "public" : "private";
  let browser: Screen | undefined;
  let socket: Socket | undefined;
  let closed = false;

  const end = (why: string, reason: string, status: number): void => {
    if (reason && ws.readyState === ws.OPEN) ws.send(encode("error", reason, status));
    log(`closed: ${why}`);
    audit?.closed(reason || why);
    ws.close(status ? 1011 : 1000, String(status));
  };
  /** A private browser goes with its session. */
  const remove = (): void => {
    if (mode !== "private" || !browser) return;
    runner?.remove(tenantId, browser.id).catch((error: Error) => log(`browser not removed: ${error.message}`));
  };
  const close = (why: string, reason = "", status = 0): void => {
    if (closed) return;
    closed = true;
    clearInterval(waiting);
    stopHeartbeat();
    tracked.gone();
    socket?.destroy();
    const id = browser?.id;
    remove();
    // A public browser that is gone was disabled, which people should hear instead of a lost connection.
    if (mode === "public" && id && runner) {
      void runner.list(tenantId).then(
        (running) => (running.some((one) => one.id === id) ? end(why, reason, status) : end("disabled", "The public browser was disabled.", UPSTREAM_ERROR)),
        () => end(why, reason, status),
      );
    } else end(why, reason, status);
  };
  const stopHeartbeat = keepAlive(ws, () => close("the browser stopped answering"));
  const tracked = track(session, (reason) => close(reason, reason, UPSTREAM_ERROR));
  const waiting = setInterval(() => { if (ws.readyState === ws.OPEN) ws.send(encode("nop")); }, WAITING_MS);
  ws.on("error", (error) => log(`browser: ${error.message}`));
  ws.on("close", () => close("the browser left"));

  try {
    if (!runner) throw new RunnerError("The browser service is not set up on this jump host.");
    const started = await runner.start({ tenantId, hostId: target.id, mode, startedBy: userId, startUrl: target.host, width: screen.width, height: screen.height });
    browser = started;
    if (closed) return remove();
  } catch (error) {
    return close((error as Error).message, error instanceof RunnerError ? error.message : "The browser service does not answer.", UPSTREAM_ERROR);
  }
  clearInterval(waiting);
  relay(ws, {
    guacd, protocol: "vnc", name: "browser", screen, log, close, input: tracked.input, isClosed: () => closed,
    values: {
      hostname: browser.vncHost, port: String(browser.vncPort), password: browser.password,
      "color-depth": "24", "clipboard-encoding": "UTF-8",
      // Its screen has the size of who started it. Another page shows it smaller.
      "disable-display-resize": "true",
      ...recordingValues(screenId),
    },
    reasons: {}, id: randomUUID(),
    opened: (toGuacd) => { socket = toGuacd; },
    ready: (connection) => { tracked.desktop(connection); audit?.connected(); },
  });
}
