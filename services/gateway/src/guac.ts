/** Between the browser and guacd: the handshake, then whole instructions both ways. Used for RDP and for VNC. */
import { connect, type Socket } from "node:net";
import type { WebSocket } from "ws";
import { encode, InstructionReader } from "./protocol.ts";
import type { watchTransfers } from "./transfers.ts";

const PROTOCOL_VERSIONS = ["VERSION_1_0_0", "VERSION_1_1_0", "VERSION_1_3_0", "VERSION_1_5_0"];
const HANDSHAKE_TIMEOUT_MS = 20_000;
const DPI = 96;
const HIGH_WATER = 1024 * 1024;

// https://guacamole.apache.org/doc/gug/protocol-reference.html#status-codes
export const SERVER_ERROR = 512;
export const UPSTREAM_ERROR = 515;

export type Relay = {
  guacd: { host: string; port: number };
  protocol: "rdp" | "vnc";
  /** What people call it in a message. */
  name: string;
  /** Named as in https://guacamole.apache.org/doc/gug/configuring-guacamole.html */
  values: Record<string, string>;
  screen: { width: number; height: number };
  /** For the browser: what the status codes of guacd mean. */
  reasons: Record<string, string>;
  /** The id that the browser gets. */
  id: string;
  log: (text: string) => void;
  close: (why: string, reason?: string, status?: number) => void;
  isClosed: () => boolean;
  /** The connection to guacd, to end it with the session. */
  opened: (socket: Socket) => void;
  ready?: (connection: string) => void;
  /** The connection of another session to look along with, and nothing more. */
  join?: string;
  /** The person pressed a key or used the mouse. */
  input?: () => void;
  transfers?: ReturnType<typeof watchTransfers>;
};

/**
 * guacd writes what the screen shows to this folder, in a file of the given name: the app plays it. Keys are not
 * written, so no password ends up in it.
 */
export const recordingValues = (id: string | undefined): Record<string, string> => (id ? { "recording-path": "/recordings", "recording-name": id } : {});

export function relay(ws: WebSocket, { guacd, protocol, name, values, screen, reasons, id, log, close, isClosed, opened, ready: whenReady, transfers, input, join }: Relay): void {
  const toGuacd = connect(guacd).setNoDelay(true).setEncoding("utf8");
  opened(toGuacd);
  const fromGuacd = new InstructionReader();
  const fromBrowser = new InstructionReader();
  let ready = false;
  const timer = setTimeout(() => close("guacd handshake took too long", "The host did not answer in time.", 514), HANDSHAKE_TIMEOUT_MS);
  toGuacd.on("close", () => clearTimeout(timer));

  const toBrowser = (raw: string): void => {
    if (isClosed()) return;
    ws.send(raw, () => { if (ws.bufferedAmount < HIGH_WATER) toGuacd.resume(); });
    if (ws.bufferedAmount >= HIGH_WATER) toGuacd.pause();
  };

  toGuacd.on("connect", () => toGuacd.write(encode("select", join ?? protocol)));
  toGuacd.on("data", (text) => {
    try {
      for (const { raw, opcode, args } of fromGuacd.push(String(text))) {
        if (opcode === "error") {
          const [message = "", status = String(UPSTREAM_ERROR)] = args;
          return close(`guacd: ${message} (${status})`, reasons[status] ?? `The ${name} connection failed: ${message}`, Number(status));
        }
        if (ready) {
          transfers?.fromGuacd(opcode, args);
          toBrowser(raw);
        } else if (opcode === "args") {
          toGuacd.write(
            encode("size", screen.width, screen.height, DPI) + encode("audio") + encode("video") +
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
          whenReady?.(args[0] ?? "");
          toBrowser(encode("", id));
        } else {
          return close(`guacd refused the handshake (${opcode})`, `The ${name} service refused the session.`, UPSTREAM_ERROR);
        }
      }
    } catch (error) {
      close(`bad data from guacd: ${(error as Error).message}`, `The ${name} service sent bad data.`, SERVER_ERROR);
    }
  });
  toGuacd.on("error", (error) => close(`guacd: ${error.message}`, `The ${name} service cannot be reached.`, UPSTREAM_ERROR));
  toGuacd.on("close", () => close("guacd ended the session"));

  ws.on("message", (data) => {
    try {
      for (const { raw, opcode, args } of fromBrowser.push(String(data))) {
        // An empty opcode is between browser and relay only. A ping gets the same answer back.
        if (opcode === "") { if (args[0] === "ping") toBrowser(raw); }
        // Who only looks answers that it showed a picture, and sends nothing else.
        else if (ready && toGuacd.writable && (!join || opcode === "sync" || opcode === "nop")) {
          if (opcode === "key" || opcode === "mouse") input?.();
          transfers?.fromBrowser(opcode, args);
          if (!toGuacd.write(raw)) ws.pause();
        }
      }
    } catch (error) {
      close(`bad data from the browser: ${(error as Error).message}`, "The browser sent bad data.", SERVER_ERROR);
    }
  });
  toGuacd.on("drain", () => ws.resume());
}
