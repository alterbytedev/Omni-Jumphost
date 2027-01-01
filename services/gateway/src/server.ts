import { randomUUID } from "node:crypto";
import { createServer } from "node:http";
import { WebSocketServer } from "ws";
import { AddressError, resolveHost } from "./address.ts";
import { fileApi, FILES_PATH } from "./file-api.ts";
import { fileStore } from "./files.ts";
import { hostSessions } from "./host-files.ts";
import { hostKeyApi, HOST_KEYS_PATH } from "./host-key-api.ts";
import { startRdp } from "./rdp.ts";
import { encode } from "./protocol.ts";
import { keptHosts, openTerminal } from "./keep.ts";
import { endRunning, listRunning } from "./live.ts";
import { liveApi, SESSIONS_PATH } from "./live-api.ts";
import { REACH_PATH, reachApi } from "./reach.ts";
import { createAudit } from "./audit.ts";
import { createRecorder } from "./record.ts";
import { checkAccess, redeemTicket, sendEvent, type Session } from "./session.ts";
import { startSsh } from "./ssh.ts";
import { storageApi, STORAGE_PATH } from "./storage.ts";
import { startWatch } from "./watch.ts";
import { startTelnet } from "./telnet.ts";
import { browserRunner } from "./runner.ts";
import { startBrowser } from "./web.ts";

const setting = (name: string): string => {
  const value = process.env[name];
  if (!value) throw new Error(`${name} is missing`);
  return value;
};

const APP_URL = setting("APP_URL");
const SECRET = setting("GATEWAY_SECRET");
// The addresses of the page, separated by commas.
const PUBLIC_ORIGINS = new Set(setting("PUBLIC_ORIGINS").split(",").flatMap((url) => URL.parse(url.trim())?.origin ?? []));

const guacd = { host: setting("GUACD_HOST"), port: 4822 };
const store = fileStore(setting("FILES_DIR"));
// Without it, everything works but the browsers.
const runner = process.env.RUNNER_URL && process.env.RUNNER_SECRET ? browserRunner(process.env.RUNNER_URL, process.env.RUNNER_SECRET) : undefined;
/** Private browsers of before a restart belong to nobody. The runner may still be starting. */
const removeForgotten = (tries = 10): void => {
  runner?.removePrivate().catch((error: Error) => {
    if (tries > 1) setTimeout(() => removeForgotten(tries - 1), 3000).unref();
    else console.log(`private browsers not removed: ${error.message}`);
  });
};
removeForgotten();
const clean = (): void => { store.clean().catch((error: Error) => console.log(`old files not removed: ${error.message}`)); };
clean();
setInterval(clean, 60 * 60 * 1000).unref();

const sockets = new WebSocketServer({ noServer: true, maxPayload: 1024 * 1024 });
const files = fileApi({
  store,
  redeem: (ticket) => redeemTicket(APP_URL, SECRET, ticket),
  origins: PUBLIC_ORIGINS,
  sessions: hostSessions,
  kept: keptHosts,
  log: (text) => console.log(`${new Date().toISOString()} ${text}`),
});
// For the app only: the proxy in front passes on nothing but /gateway.
const storage = storageApi({ secret: SECRET, log: (text) => console.log(`${new Date().toISOString()} ${text}`) });
const sessions = liveApi({ secret: SECRET, log: (text) => console.log(`${new Date().toISOString()} ${text}`) });

const reach = reachApi({ secret: SECRET });
const hostKeys = hostKeyApi({ secret: SECRET, log: (text) => console.log(`${new Date().toISOString()} ${text}`) });

/** Access that was taken away ends the session. While the app does not answer, sessions go on. */
const ACCESS_MS = 10_000;
async function endWithoutAccess(): Promise<void> {
  const running = listRunning();
  if (!running.length) return;
  const asked = running.map(({ id, tenantId, userId, hostId }) => ({ id, tenantId, userId, hostId }));
  for (const id of await checkAccess(APP_URL, SECRET, asked)) {
    const found = asked.find((one) => one.id === id);
    if (found) endRunning(found.tenantId, id, "Your access to this host was taken away.");
  }
}
const watchAccess = (): void => {
  setTimeout(() => {
    void endWithoutAccess().catch((error: Error) => console.log(`${new Date().toISOString()} access not checked: ${error.message}`)).finally(watchAccess);
  }, ACCESS_MS).unref();
};
watchAccess();

const server = createServer((request, response) => {
  if (request.url === STORAGE_PATH) void storage(request, response);
  else if (request.url === HOST_KEYS_PATH) hostKeys(request, response);
  else if (request.url === SESSIONS_PATH) sessions(request, response);
  else if (request.url === REACH_PATH) reach(request, response);
  else if (request.url === FILES_PATH || request.url?.startsWith(`${FILES_PATH}?`)) void files(request, response);
  else response.writeHead(404).end();
});
// A large file over a slow line takes longer than the five minutes of Node.js.
server.requestTimeout = 4 * 60 * 60 * 1000;

server.on("upgrade", async (request, socket, head) => {
  // Never write the address of the request here: the ticket is in it.
  const id = randomUUID().slice(0, 8);
  const log = (text: string): void => console.log(`${new Date().toISOString()} [${id}] ${text}`);
  const refuse = (status: string, why: string): void => {
    log(`refused: ${why}`);
    socket.end(`HTTP/1.1 ${status}\r\nConnection: close\r\nContent-Length: 0\r\n\r\n`);
  };
  const onEarlyError = (): void => { socket.destroy(); };
  socket.on("error", onEarlyError);

  if (!PUBLIC_ORIGINS.has(request.headers.origin ?? "")) return refuse("403 Forbidden", "another origin");
  const ticket = new URL(request.url ?? "/", "http://gateway").searchParams.get("ticket") ?? "";
  let session: Session | undefined;
  let watched: { tenantId: string; id: string } | undefined;
  try {
    const grant = await redeemTicket(APP_URL, SECRET, ticket);
    // A ticket for files opens no session.
    if (grant && "target" in grant) session = grant;
    else if (grant?.watch) watched = { tenantId: grant.owner.tenantId, id: grant.watch };
  } catch (error) {
    return refuse("502 Bad Gateway", `ticket not checked: ${(error as Error).message}`);
  }
  if (watched) {
    const { tenantId, id: sessionId } = watched;
    socket.off("error", onEarlyError);
    return sockets.handleUpgrade(request, socket, head, (ws) => startWatch(ws, tenantId, sessionId, guacd, log));
  }
  if (!session) return refuse("403 Forbidden", "ticket used, too old or unknown");
  // Before the upgrade, so no message of the browser arrives while nothing listens.
  let address = "";
  let barred = "";
  // A browser has a start page instead of a host, and its own way to keep out of the jump host.
  const isBrowser = session.target.type.startsWith("browser-");
  // Both speak the protocol of Guacamole with the page.
  const isDesktop = isBrowser || session.target.type === "rdp";
  try {
    if (!isBrowser) address = await resolveHost(session.target.host);
  } catch (error) {
    if (!(error instanceof AddressError)) log(`address not tested: ${(error as Error).message}`);
    barred = error instanceof AddressError ? error.message : "The address of the host could not be tested.";
  }
  if (socket.destroyed) return log("the browser left before the session started");

  socket.off("error", onEarlyError);
  const opened = session;
  const { owner: { tenantId, userId }, target: { id: hostId, type }, notes } = opened;
  const who = { tenantId, userId, hostId, notes };
  const recordingId = opened.record ? randomUUID() : undefined;
  // A terminal is recorded here, a screen by guacd.
  const screenId = isDesktop ? recordingId : undefined;
  const recording = recordingId && !isDesktop
    ? createRecorder((part) => sendEvent(APP_URL, SECRET, { ...who, recordingId, ...part }, "record"), log)
    : undefined;
  const audit = createAudit((event, reason, seconds) => {
    sendEvent(APP_URL, SECRET, { ...who, event, seconds, ...(event !== "resumed" && { recordingId, ...(screenId && { screen: true }) }), ...(reason && { reason: reason.slice(0, 200) }) })
      .catch((error: Error) => log(`not in the activity log: ${error.message}`));
  }, recording);
  log(`start: target ${opened.target.id}, user ${opened.owner.userId}`);
  sockets.handleUpgrade(request, socket, head, (ws) => {
    if (barred) {
      log(`closed: ${barred}`);
      audit.closed(barred);
      ws.send(isDesktop ? encode("error", barred, 515) : JSON.stringify({ type: "closed", reason: barred, isError: true }));
      return ws.close(isDesktop ? 1011 : 1000, isDesktop ? "515" : "");
    }
    if (isBrowser) void startBrowser(ws, opened, { guacd, runner, audit, screenId }, log);
    else if (opened.target.type === "rdp") void startRdp(ws, opened, { address, guacd, store, audit, screenId }, log);
    else openTerminal(ws, opened, log, audit, (screen) => {
      if (opened.target.type === "telnet") startTelnet(screen, opened.target, address, log);
      else startSsh(screen, opened.target, address, log, opened.owner);
    });
  });
});

server.listen(3000, () => console.log("Gateway ready"));
