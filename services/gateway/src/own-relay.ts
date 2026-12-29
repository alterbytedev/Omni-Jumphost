import { randomUUID } from "node:crypto";
import { connect } from "node:net";
import type { WebSocket } from "ws";
import { encode, InstructionReader } from "./protocol.ts";
import { guacdParameters, type Guacd, type Session } from "./session.ts";

const PROTOCOL_VERSIONS = ["VERSION_1_0_0", "VERSION_1_1_0", "VERSION_1_3_0", "VERSION_1_5_0"];
const HANDSHAKE_TIMEOUT_MS = 15_000;
const DPI = 96;
const HIGH_WATER = 1024 * 1024;

// https://guacamole.apache.org/doc/gug/protocol-reference.html#status-codes
const SERVER_ERROR = 512;
const UPSTREAM_ERROR = 515;

/** Our own relay: does the handshake with guacd, then passes whole instructions both ways. */
export function ownRelay(ws: WebSocket, session: Session, guacd: Guacd, log: (text: string) => void): void {
  const socket = connect(guacd).setNoDelay(true).setEncoding("utf8");
  const fromGuacd = new InstructionReader();
  const fromBrowser = new InstructionReader();
  let ready = false;
  let closed = false;

  const close = (why: string, status = 0): void => {
    if (closed) return;
    closed = true;
    clearTimeout(timer);
    log(`closed: ${why}`);
    socket.destroy();
    // The Guacamole client reads its status code from the close reason.
    ws.close(status ? 1011 : 1000, String(status));
  };
  const timer = setTimeout(() => close("guacd handshake took too long", UPSTREAM_ERROR), HANDSHAKE_TIMEOUT_MS);

  const toBrowser = (raw: string): void => {
    ws.send(raw, () => { if (ws.bufferedAmount < HIGH_WATER) socket.resume(); });
    if (ws.bufferedAmount >= HIGH_WATER) socket.pause();
  };

  socket.on("connect", () => socket.write(encode("select", session.target.type)));
  socket.on("data", (text) => {
    try {
      for (const { raw, opcode, args } of fromGuacd.push(String(text))) {
        if (ready) {
          toBrowser(raw);
        } else if (opcode === "args") {
          const parameters = guacdParameters(session);
          const { width, height } = session.screen;
          socket.write(
            encode("size", width, height, DPI) + encode("audio") + encode("video") +
            encode("image", "image/png", "image/jpeg", "image/webp") +
            encode("connect", ...args.map((name) =>
              name.startsWith("VERSION_")
                ? (PROTOCOL_VERSIONS.includes(name) ? name : "VERSION_1_5_0")
                : parameters[name] ?? "")),
          );
        } else if (opcode === "ready") {
          ready = true;
          clearTimeout(timer);
          log("ready");
          // Our own random id: the guacd id would let whoever reaches guacd join the session.
          toBrowser(encode("", randomUUID()));
        } else {
          close(`guacd refused the handshake (${opcode})`, UPSTREAM_ERROR);
          return;
        }
      }
    } catch (error) {
      close(`bad data from guacd: ${(error as Error).message}`, SERVER_ERROR);
    }
  });
  socket.on("error", (error) => close(`guacd: ${error.message}`, UPSTREAM_ERROR));
  socket.on("close", () => close("guacd ended the session"));

  ws.on("message", (data) => {
    try {
      for (const { raw, opcode, args } of fromBrowser.push(String(data))) {
        // An empty opcode is between browser and relay only. A ping gets the same answer back.
        if (opcode === "") { if (args[0] === "ping") toBrowser(raw); }
        else if (ready) socket.write(raw);
      }
    } catch (error) {
      close(`bad data from the browser: ${(error as Error).message}`, SERVER_ERROR);
    }
  });
  ws.on("error", (error) => close(`browser: ${error.message}`));
  ws.on("close", () => close("the browser left"));
}
