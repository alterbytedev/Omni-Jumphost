import { randomUUID } from "node:crypto";
import { rm } from "node:fs/promises";
import { connect } from "node:net";
import { join } from "node:path";
import type { WebSocket } from "ws";
import type { FileStore } from "./files.ts";
import { hostSessions } from "./host-files.ts";
import { keepAlive } from "./heartbeat.ts";
import { refuseHostKey, saveHostKey } from "./host-keys.ts";
import { encode, InstructionReader } from "./protocol.ts";
import { askRdpServer, RdpError, type RdpServer } from "./rdp-certificate.ts";
import type { Session } from "./session.ts";
import { smbFiles } from "./smb.ts";
import { watchTransfers } from "./transfers.ts";

const PROTOCOL_VERSIONS = ["VERSION_1_0_0", "VERSION_1_1_0", "VERSION_1_3_0", "VERSION_1_5_0"];
const HANDSHAKE_TIMEOUT_MS = 20_000;
const DPI = 96;
const HIGH_WATER = 1024 * 1024;

// https://guacamole.apache.org/doc/gug/protocol-reference.html#status-codes
const SERVER_ERROR = 512;
const UPSTREAM_ERROR = 515;
const REASONS: Record<string, string> = {
  514: "The host did not answer in time.",
  516: "The host could not be found.",
  519: "The host could not be reached.",
  520: "The host closed the connection.",
  521: "Another sign-in took over this session.",
  522: "The session was idle too long.",
  523: "The session was closed on the host.",
  769: "The host did not accept the username or password.",
  771: "This account may not sign in to the host.",
};

export type RdpOptions = { guacd: { host: string; port: number }; store: FileStore };

/** The open desktops of each person, by the folder that is their drive. */
const desktops = new Map<string, number>();

/** What a desktop put in `Download` went to a browser. It goes with the last desktop of the person. */
function leave(drive: string): void {
  const left = (desktops.get(drive) ?? 1) - 1;
  if (left) return void desktops.set(drive, left);
  desktops.delete(drive);
  // guacd may still be writing for a moment.
  setTimeout(() => {
    if (!desktops.has(drive)) rm(join(drive, "Download"), { recursive: true, force: true }).catch(() => {});
  }, 2000).unref();
}

/**
 * guacd parameters, named as in https://guacamole.apache.org/doc/gug/configuring-guacamole.html#rdp
 * Only the certificate that was just checked is accepted.
 */
function parameters({ target }: Session, address: string, { security, certificate }: RdpServer, drive: string): Record<string, string> {
  const [, domain = "", username = target.username] = /^([^\\]+)\\(.+)$/.exec(target.username) ?? [];
  return {
    hostname: address,
    port: String(target.port),
    domain,
    username,
    password: target.password,
    security,
    "ignore-cert": "false",
    "cert-fingerprints": certificate.fingerprint.replace("SHA256:", "sha256:"),
    "enable-drive": "true",
    "drive-name": "Jumphost",
    "drive-path": drive,
    "create-drive-path": "true",
    // Files come in over the file requests, which hold the limits. The host itself may write to the drive.
    "disable-upload": "true",
    "resize-method": "display-update",
    "enable-font-smoothing": "true",
    // The page plays no sound.
    "disable-audio": "true",
    // Text is copied both ways. Line ends become those of Windows on the way in.
    "normalize-clipboard": "windows",
  };
}

/** One RDP session. Messages are instructions of the Guacamole protocol, both ways. */
export async function startRdp(ws: WebSocket, session: Session, { address, guacd, store }: RdpOptions & { address: string }, log: (text: string) => void): Promise<void> {
  const name = `${session.target.host}:${session.target.port}`;
  let drive = "";
  /** Of this session: the browser gets it, and names it to copy files of the host. */
  const id = randomUUID();
  let socket: ReturnType<typeof connect> | undefined;
  let closed = false;
  let timer: NodeJS.Timeout | undefined;
  const transfers = watchTransfers(log);

  const close = (why: string, reason = "", status = 0): void => {
    if (closed) return;
    closed = true;
    clearTimeout(timer);
    stopHeartbeat();
    transfers.close();
    hostSessions.delete(id);
    log(`closed: ${why}`);
    if (reason && ws.readyState === ws.OPEN) ws.send(encode("error", reason, status));
    socket?.destroy();
    // The Guacamole client reads its status code from the close reason.
    ws.close(status ? 1011 : 1000, String(status));
    if (drive) leave(drive);
  };
  const stopHeartbeat = keepAlive(ws, () => close("the browser stopped answering"));
  ws.on("error", (error) => log(`browser: ${error.message}`));
  ws.on("close", () => close("the browser left"));

  let server: RdpServer;
  try {
    server = await askRdpServer(address, session.target.port);
    const refused = refuseHostKey(name, server.certificate);
    if (refused) return close(refused, refused, UPSTREAM_ERROR);
    log(`tested: ${server.security}; ${saveHostKey(name, server.certificate)}`);
    // The files of the person are the drive. guacd runs as the same user, and writes in it.
    const folder = await store.ownerFolder(session.owner);
    if (closed) return;
    drive = folder;
    desktops.set(drive, (desktops.get(drive) ?? 0) + 1);
  } catch (error) {
    const reason = error instanceof RdpError ? error.message : "The host could not be tested.";
    return close((error as Error).message, reason, UPSTREAM_ERROR);
  }
  if (closed) return;
  relay(server);

  /** Does the handshake with guacd, then passes whole instructions both ways. */
  function relay(tested: RdpServer): void {
    const toGuacd = connect(guacd).setNoDelay(true).setEncoding("utf8");
    socket = toGuacd;
    const fromGuacd = new InstructionReader();
    const fromBrowser = new InstructionReader();
    let ready = false;
    timer = setTimeout(() => close("guacd handshake took too long", "The host did not answer in time.", 514), HANDSHAKE_TIMEOUT_MS);

    const toBrowser = (raw: string): void => {
      if (closed) return;
      ws.send(raw, () => { if (ws.bufferedAmount < HIGH_WATER) toGuacd.resume(); });
      if (ws.bufferedAmount >= HIGH_WATER) toGuacd.pause();
    };

    toGuacd.on("connect", () => toGuacd.write(encode("select", "rdp")));
    toGuacd.on("data", (text) => {
      try {
        for (const { raw, opcode, args } of fromGuacd.push(String(text))) {
          if (opcode === "error") {
            const [message = "", status = String(UPSTREAM_ERROR)] = args;
            return close(`guacd: ${message} (${status})`, REASONS[status] ?? `The RDP connection failed: ${message}`, Number(status));
          }
          if (ready) {
            transfers.fromGuacd(opcode, args);
            toBrowser(raw);
          } else if (opcode === "args") {
            const values = parameters(session, address, tested, drive);
            const { width, height } = session.screen;
            toGuacd.write(
              encode("size", width, height, DPI) + encode("audio") + encode("video") +
              encode("image", "image/png", "image/jpeg", "image/webp") +
              encode("connect", ...args.map((arg) =>
                arg.startsWith("VERSION_")
                  ? (PROTOCOL_VERSIONS.includes(arg) ? arg : "VERSION_1_5_0")
                  : values[arg] ?? "")),
            );
          } else if (opcode === "ready") {
            ready = true;
            clearTimeout(timer);
            log("ready");
            const { host, username, password } = session.target;
            hostSessions.set(id, { owner: session.owner, host: `${host}:445`, ...smbFiles({ address, username, password }) });
            // Our own random id: the guacd id would let whoever reaches guacd join the session.
            toBrowser(encode("", id));
          } else {
            return close(`guacd refused the handshake (${opcode})`, "The RDP service refused the session.", UPSTREAM_ERROR);
          }
        }
      } catch (error) {
        close(`bad data from guacd: ${(error as Error).message}`, "The RDP service sent bad data.", SERVER_ERROR);
      }
    });
    toGuacd.on("error", (error) => close(`guacd: ${error.message}`, "The RDP service cannot be reached.", UPSTREAM_ERROR));
    toGuacd.on("close", () => close("guacd ended the session"));

    ws.on("message", (data) => {
      try {
        for (const { raw, opcode, args } of fromBrowser.push(String(data))) {
          // An empty opcode is between browser and relay only. A ping gets the same answer back.
          if (opcode === "") { if (args[0] === "ping") toBrowser(raw); }
          else if (ready && toGuacd.writable) {
            transfers.fromBrowser(opcode, args);
            if (!toGuacd.write(raw)) ws.pause();
          }
        }
      } catch (error) {
        close(`bad data from the browser: ${(error as Error).message}`, "The browser sent bad data.", SERVER_ERROR);
      }
    });
    toGuacd.on("drain", () => ws.resume());
  }
}
