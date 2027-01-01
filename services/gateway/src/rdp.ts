import { randomUUID } from "node:crypto";
import { rm } from "node:fs/promises";
import { connect } from "node:net";
import { join } from "node:path";
import type { WebSocket } from "ws";
import type { FileStore } from "./files.ts";
import { hostSessions } from "./host-files.ts";
import { keepAlive } from "./heartbeat.ts";
import type { Audit } from "./audit.ts";
import { track } from "./live.ts";
import { refuseHostKey, saveHostKey } from "./host-keys.ts";
import { relay, UPSTREAM_ERROR, recordingValues } from "./guac.ts";
import { encode } from "./protocol.ts";
import { askRdpServer, RdpError, type RdpServer } from "./rdp-certificate.ts";
import type { Session } from "./session.ts";
import { smbFiles } from "./smb.ts";
import { watchTransfers } from "./transfers.ts";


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

export type RdpOptions = { guacd: { host: string; port: number }; store: FileStore; audit?: Audit; screenId?: string };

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
export async function startRdp(ws: WebSocket, session: Session, { address, guacd, store, audit, screenId }: RdpOptions & { address: string }, log: (text: string) => void): Promise<void> {
  const name = `${session.target.host}:${session.target.port}`;
  let drive = "";
  /** Of this session: the browser gets it, and names it to copy files of the host. */
  const id = randomUUID();
  let socket: ReturnType<typeof connect> | undefined;
  let closed = false;
  const transfers = watchTransfers(log);

  const close = (why: string, reason = "", status = 0): void => {
    if (closed) return;
    closed = true;
    stopHeartbeat();
    tracked.gone();
    transfers.close();
    hostSessions.delete(id);
    log(`closed: ${why}`);
    audit?.closed(reason || why);
    if (reason && ws.readyState === ws.OPEN) ws.send(encode("error", reason, status));
    socket?.destroy();
    // The Guacamole client reads its status code from the close reason.
    ws.close(status ? 1011 : 1000, String(status));
    if (drive) leave(drive);
  };
  const stopHeartbeat = keepAlive(ws, () => close("the browser stopped answering"));
  const tracked = track(session, (reason) => close(reason, reason, UPSTREAM_ERROR));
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
  relay(ws, {
    guacd, protocol: "rdp", screen: session.screen, transfers, log, close, isClosed: () => closed,
    input: tracked.input,
    values: { ...parameters(session, address, server, drive), ...recordingValues(screenId) }, reasons: REASONS, name: "RDP",
    opened: (toGuacd) => { socket = toGuacd; },
    ready: (connection) => {
      tracked.desktop(connection);
      audit?.connected();
      const { host, username, password } = session.target;
      hostSessions.set(id, { owner: session.owner, host: `${host}:445`, ...smbFiles({ address, username, password }) });
    },
    // Our own random id: the guacd id would let whoever reaches guacd join the session.
    id,
  });
}
