import { connect } from "node:net";
import type { WebSocket } from "ws";
import { keepAlive } from "./heartbeat.ts";
import type { Session } from "./session.ts";

const CONNECT_TIMEOUT_MS = 15_000;
/** The saved login is typed only at the start: a later question for a password is for the person. */
const LOGIN_MS = 30_000;
const HIGH_WATER = 1024 * 1024;

// The commands and options of RFC 854, 857, 858, 1091 and 1073.
const [SE, SB, WILL, WONT, DO, DONT, IAC] = [240, 250, 251, 252, 253, 254, 255];
const [ECHO, SGA, TTYPE, NAWS] = [1, 3, 24, 31];
const TERMINAL = "xterm-256color";

type Size = { cols: number; rows: number };

/** Takes the telnet commands out of what a host sends, and answers them. Everything else is for the screen. */
export function telnetProtocol(send: (bytes: Buffer) => void) {
  const theirs = new Set<number>();
  const ours = new Set<number>();
  let rest = Buffer.alloc(0);
  let size: Size = { cols: 80, rows: 24 };

  const sendSize = (): void => {
    const numbers = [size.cols >> 8, size.cols & 255, size.rows >> 8, size.rows & 255].flatMap((byte) => (byte === IAC ? [IAC, IAC] : [byte]));
    send(Buffer.from([IAC, SB, NAWS, ...numbers, IAC, SE]));
  };

  function negotiate(verb: number, option: number): void {
    if (verb === WILL && !theirs.has(option)) {
      const wanted = option === ECHO || option === SGA;
      if (wanted) theirs.add(option);
      send(Buffer.from([IAC, wanted ? DO : DONT, option]));
    } else if (verb === DO && !ours.has(option)) {
      const wanted = option === SGA || option === TTYPE || option === NAWS;
      if (wanted) ours.add(option);
      send(Buffer.from([IAC, wanted ? WILL : WONT, option]));
      if (option === NAWS) sendSize();
    } else if (verb === WONT && theirs.delete(option)) {
      send(Buffer.from([IAC, DONT, option]));
    } else if (verb === DONT && ours.delete(option)) {
      send(Buffer.from([IAC, WONT, option]));
    }
  }

  return {
    resize(next: Size): void {
      size = next;
      if (ours.has(NAWS)) sendSize();
    },
    /** A command may arrive in two halves, so the rest is kept. */
    read(data: Buffer): Buffer {
      const bytes = Buffer.concat([rest, data]);
      const text: number[] = [];
      let at = 0;
      while (at < bytes.length) {
        const byte = bytes[at]!;
        if (byte !== IAC) {
          text.push(byte);
          at += 1;
          continue;
        }
        const verb = bytes[at + 1];
        if (verb === undefined) break;
        if (verb === IAC) {
          text.push(IAC);
          at += 2;
        } else if (verb === SB) {
          const end = bytes.indexOf(Buffer.from([IAC, SE]), at + 2);
          if (end === -1) break;
          // The one question that is answered: which terminal this is.
          if (bytes[at + 2] === TTYPE && bytes[at + 3] === 1) send(Buffer.concat([Buffer.from([IAC, SB, TTYPE, 0]), Buffer.from(TERMINAL), Buffer.from([IAC, SE])]));
          at = end + 2;
        } else if (verb >= WILL) {
          const option = bytes[at + 2];
          if (option === undefined) break;
          negotiate(verb, option);
          at += 3;
        } else {
          at += 2;
        }
      }
      // A host that never ends a command must not fill the memory.
      rest = bytes.subarray(at).length > 4096 ? Buffer.alloc(0) : Buffer.from(bytes.subarray(at));
      return Buffer.from(text);
    },
  };
}

/** What the person types, as a host expects it: Enter is CR NUL, and the byte of a command is doubled. */
function escape(typed: Buffer): Buffer {
  return Buffer.from([...typed].flatMap((byte) => (byte === 13 ? [13, 0] : byte === IAC ? [IAC, IAC] : [byte])));
}

/** Types the saved username and password, once each, when the host asks for them. */
function autoLogin(username: string, password: string, type: (text: string) => void) {
  const end = Date.now() + LOGIN_MS;
  let seen = "";
  let name = username;
  let secret = password;
  return {
    stop(): void { name = secret = ""; },
    read(text: Buffer): void {
      if ((!name && !secret) || Date.now() > end) return;
      seen = (seen + text.toString()).slice(-80);
      const answer = name && /(login|username|user name)\s*:\s*$/i.test(seen) ? name
        : secret && /password\s*:\s*$/i.test(seen) ? secret
        : "";
      if (!answer) return;
      if (answer === secret) name = secret = "";
      else name = "";
      seen = "";
      type(`${answer}\r`);
    },
  };
}

function explain(error: NodeJS.ErrnoException, port: number): string {
  if (error.code === "ECONNREFUSED") return `Port ${port} of this host is closed.`;
  return `The connection to the host failed (${error.code ?? error.message}).`;
}

/** One telnet terminal. The browser speaks to it as to `startSsh`. Nothing of it is encrypted on the way to the host. */
export function startTelnet(ws: WebSocket, target: Session["target"], address: string, log: (text: string) => void): void {
  const socket = connect({ host: address, port: target.port });
  let closed = false;

  const close = (reason: string, isError = true): void => {
    if (closed) return;
    closed = true;
    stopHeartbeat();
    log(`closed: ${reason}`);
    if (ws.readyState === ws.OPEN) ws.send(JSON.stringify({ type: "closed", reason, isError }));
    ws.close(1000);
    socket.destroy();
  };

  const write = (bytes: Buffer): void => {
    if (socket.writable && !socket.write(bytes)) ws.pause();
  };
  const protocol = telnetProtocol(write);
  const login = autoLogin(target.username, target.password, (text) => write(escape(Buffer.from(text))));

  const stopHeartbeat = keepAlive(ws, () => close("the browser stopped answering"));
  ws.on("error", (error) => log(`browser: ${error.message}`));
  ws.on("close", () => close("the browser left", false));
  ws.on("message", (data: Buffer, isBinary) => {
    if (isBinary) {
      login.stop();
      return write(escape(data));
    }
    try {
      const { type, cols, rows } = JSON.parse(data.toString()) as { type?: unknown; cols?: unknown; rows?: unknown };
      const isSize = (value: unknown): value is number => Number.isInteger(value) && Number(value) > 0 && Number(value) <= 1000;
      if (type === "resize" && isSize(cols) && isSize(rows)) protocol.resize({ cols, rows });
    } catch {
      close("The browser sent something that is not a message.");
    }
  });

  const tooSlow = setTimeout(() => close(`The host does not answer on port ${target.port}. A firewall may block it, or the host is off.`), CONNECT_TIMEOUT_MS);
  socket.on("connect", () => {
    clearTimeout(tooSlow);
    socket.setKeepAlive(true, 30_000);
    log("ready");
    log("warning: telnet is not encrypted");
    if (!closed) ws.send(JSON.stringify({ type: "ready", old: [] }));
  });
  socket.on("data", (data: Buffer) => {
    if (closed) return;
    const text = protocol.read(data);
    if (!text.length) return;
    login.read(text);
    ws.send(text, () => { if (ws.bufferedAmount < HIGH_WATER) socket.resume(); });
    if (ws.bufferedAmount >= HIGH_WATER) socket.pause();
  });
  socket.on("drain", () => ws.resume());
  socket.on("error", (error) => close(explain(error, target.port)));
  socket.on("close", () => {
    clearTimeout(tooSlow);
    close("The host closed the connection.", false);
  });
}
