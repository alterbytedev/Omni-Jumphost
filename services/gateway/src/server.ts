import { randomUUID } from "node:crypto";
import { createServer } from "node:http";
import { WebSocketServer } from "ws";
import { AddressError, resolveHost } from "./address.ts";
import { clearDrives, startRdp } from "./rdp.ts";
import { encode } from "./protocol.ts";
import { redeemTicket, type Session } from "./session.ts";
import { startSsh } from "./ssh.ts";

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
const drives = setting("DRIVE_DIR");
clearDrives(drives);

const sockets = new WebSocketServer({ noServer: true, maxPayload: 1024 * 1024 });
const server = createServer((_request, response) => response.writeHead(404).end());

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
    session = await redeemTicket(APP_URL, SECRET, ticket);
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
  log(`start: target ${opened.target.id}`);
  sockets.handleUpgrade(request, socket, head, (ws) => {
    if (barred) {
      log(`closed: ${barred}`);
      ws.send(opened.target.type === "rdp" ? encode("error", barred, 515) : JSON.stringify({ type: "closed", reason: barred, isError: true }));
      return ws.close(opened.target.type === "rdp" ? 1011 : 1000, opened.target.type === "rdp" ? "515" : "");
    }
    if (opened.target.type === "rdp") void startRdp(ws, opened, { address, guacd, drives }, log);
    else startSsh(ws, opened.target, address, log);
  });
});

server.listen(3000, () => console.log("Gateway ready"));
