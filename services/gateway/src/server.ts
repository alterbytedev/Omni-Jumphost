import { randomUUID } from "node:crypto";
import { createServer } from "node:http";
import { WebSocketServer } from "ws";
import { AddressError, resolveHost } from "./address.ts";
import { fileApi, FILES_PATH } from "./file-api.ts";
import { fileStore } from "./files.ts";
import { hostSessions } from "./host-files.ts";
import { startRdp } from "./rdp.ts";
import { encode } from "./protocol.ts";
import { keptHosts, openTerminal } from "./keep.ts";
import { redeemTicket, type Session } from "./session.ts";
import { startSsh } from "./ssh.ts";
import { startTelnet } from "./telnet.ts";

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
const server = createServer((request, response) => {
  if (request.url === FILES_PATH || request.url?.startsWith(`${FILES_PATH}?`)) void files(request, response);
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
  try {
    const grant = await redeemTicket(APP_URL, SECRET, ticket);
    // A ticket for files opens no session.
    if (grant && "target" in grant) session = grant;
  } catch (error) {
    return refuse("502 Bad Gateway", `ticket not checked: ${(error as Error).message}`);
  }
  if (!session) return refuse("403 Forbidden", "ticket used, too old or unknown");
  // Before the upgrade, so no message of the browser arrives while nothing listens.
  let address = "";
  let barred = "";
  try {
    address = await resolveHost(session.target.host);
  } catch (error) {
    if (!(error instanceof AddressError)) log(`address not tested: ${(error as Error).message}`);
    barred = error instanceof AddressError ? error.message : "The address of the host could not be tested.";
  }
  if (socket.destroyed) return log("the browser left before the session started");

  socket.off("error", onEarlyError);
  const opened = session;
  log(`start: target ${opened.target.id}, user ${opened.owner.userId}`);
  sockets.handleUpgrade(request, socket, head, (ws) => {
    if (barred) {
      log(`closed: ${barred}`);
      ws.send(opened.target.type === "rdp" ? encode("error", barred, 515) : JSON.stringify({ type: "closed", reason: barred, isError: true }));
      return ws.close(opened.target.type === "rdp" ? 1011 : 1000, opened.target.type === "rdp" ? "515" : "");
    }
    if (opened.target.type === "rdp") void startRdp(ws, opened, { address, guacd, store }, log);
    else openTerminal(ws, opened, log, (screen) => {
      if (opened.target.type === "telnet") startTelnet(screen, opened.target, address, log);
      else startSsh(screen, opened.target, address, log, opened.owner);
    });
  });
});

server.listen(3000, () => console.log("Gateway ready"));
