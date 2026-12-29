import { Client, type AuthenticationType, type ClientChannel } from "ssh2";
import type { WebSocket } from "ws";
import { HostOffer, offer, oldOnes } from "./algorithms.ts";
import { refuseHostKey, saveHostKey } from "./host-keys.ts";
import type { Session } from "./session.ts";

const READY_TIMEOUT_MS = 15_000;
const KEEPALIVE_MS = 30_000;
const HIGH_WATER = 1024 * 1024;

type Target = Session["target"];
type Size = { cols: number; rows: number };
type SshError = Error & { level?: string; code?: string | number };

function readSize(text: string): Size | undefined {
  const { type, cols, rows } = JSON.parse(text) as { type?: unknown; cols?: unknown; rows?: unknown };
  const isSize = (value: unknown): value is number => Number.isInteger(value) && Number(value) > 0 && Number(value) <= 1000;
  return type === "resize" && isSize(cols) && isSize(rows) ? { cols, rows } : undefined;
}

/** A reason that a person can act on. It names no address: the browser may not know it. */
function explain(error: SshError, target: Target, isConnected: boolean, methods: string[], hostOffer: HostOffer): string {
  const { level, code, message } = error;
  if (code === "ENOTFOUND" || code === "EAI_AGAIN") return "The name of this host was not found in DNS.";
  if (code === "ECONNREFUSED") return `Port ${target.port} of this host is closed.`;
  if (level === "client-timeout") {
    if (message.startsWith("Keepalive")) return "The host stopped answering.";
    return isConnected
      ? "The host accepts the connection, but does not finish the SSH handshake."
      : `The host does not answer on port ${target.port}. A firewall may block it, or the host is off.`;
  }
  if (level === "client-socket") return `The connection to the host failed (${code ?? message}).`;
  if (level === "client-authentication") {
    return methods.some((method) => method === "password" || method === "keyboard-interactive")
      ? "The host did not accept the username or password."
      : `This host does not accept a password, only: ${methods.join(", ")}.`;
  }
  return hostOffer.explain(message, target.oldAlgorithms) ?? `The SSH connection failed: ${message}`;
}

/**
 * One SSH terminal. Binary messages are what is typed and printed. Text messages are JSON: `resize` from the
 * browser, `ready` and `closed` to it.
 */
export function startSsh(ws: WebSocket, target: Target, log: (text: string) => void): void {
  const name = `${target.host}:${target.port}`;
  const client = new Client();
  const hostOffer = new HostOffer();
  let size: Size = { cols: 80, rows: 24 };
  let channel: ClientChannel | undefined;
  let hostKey: Buffer | undefined;
  let old: string[] = [];
  let methods: string[] = [];
  let isConnected = false;
  let isAlive = true;
  let closed = false;

  const close = (reason: string, isError = true): void => {
    if (closed) return;
    closed = true;
    clearInterval(heartbeat);
    log(`closed: ${reason}`);
    if (ws.readyState === ws.OPEN) ws.send(JSON.stringify({ type: "closed", reason, isError }));
    ws.close(1000);
    client.end();
    // A host that does not answer keeps its half of the connection open.
    setTimeout(() => client.destroy(), 2000).unref();
  };

  // A laptop that goes to sleep does not say goodbye, and its login must not stay open.
  const heartbeat = setInterval(() => {
    // While a long paste waits for a slow host, nothing of the browser is read, also not its answer.
    if (ws.isPaused) return;
    if (!isAlive) { close("the browser stopped answering"); ws.terminate(); return; }
    isAlive = false;
    ws.ping();
  }, KEEPALIVE_MS);
  ws.on("pong", () => { isAlive = true; });
  ws.on("error", (error) => log(`browser: ${error.message}`));
  ws.on("close", () => close("the browser left", false));

  const toBrowser = (data: Buffer): void => {
    if (closed) return;
    ws.send(data, () => { if (ws.bufferedAmount < HIGH_WATER) channel?.resume(); });
    if (ws.bufferedAmount >= HIGH_WATER) channel?.pause();
  };

  ws.on("message", (data: Buffer, isBinary) => {
    if (isBinary) {
      if (channel?.writable && !channel.write(data)) ws.pause();
      return;
    }
    try {
      size = readSize(data.toString()) ?? size;
      channel?.setWindow(size.rows, size.cols, 0, 0);
    } catch {
      close("The browser sent something that is not a message.");
    }
  });

  client.on("connect", () => { isConnected = true; });
  client.on("handshake", (negotiated) => {
    if (closed || !hostKey) return;
    try {
      old = oldOnes(negotiated);
      const { kex, serverHostKey, cs } = negotiated;
      log(`handshake: ${kex}, ${serverHostKey}, ${cs.cipher}, ${cs.mac || "no MAC"}; ${saveHostKey(name, hostKey)}`);
      if (old.length) log(`warning: old algorithms: ${old.join(", ")}`);
    } catch (error) {
      log(`host key not saved: ${(error as Error).message}`);
      close("The host key could not be saved.");
    }
  });
  client.on("keyboard-interactive", (_name, _text, _language, prompts, answer) => {
    // Older devices ask for the password this way. Any other question gets no password.
    answer(prompts.length === 1 && !prompts[0]?.echo ? [target.password] : prompts.map(() => ""));
  });
  client.on("ready", () => {
    client.shell({ term: "xterm-256color", ...size }, (error, opened) => {
      if (error) return close(`The host refused a terminal: ${error.message}`);
      channel = opened;
      opened.setWindow(size.rows, size.cols, 0, 0);
      opened.on("data", toBrowser);
      opened.stderr.on("data", toBrowser);
      opened.on("drain", () => ws.resume());
      opened.on("close", () => close("The session ended.", false));
      log("ready");
      if (!closed) ws.send(JSON.stringify({ type: "ready", old }));
    });
  });
  client.on("error", (error: SshError) => close(explain(error, target, isConnected, methods, hostOffer)));
  client.on("close", () => close("The host closed the connection."));

  // One try with the password: a second one could lock the account on the host.
  let triedPassword = false;
  client.connect({
    host: target.host, port: target.port, username: target.username, password: target.password,
    tryKeyboard: true,
    algorithms: offer(target.oldAlgorithms),
    readyTimeout: READY_TIMEOUT_MS,
    keepaliveInterval: KEEPALIVE_MS,
    // Holds the username and more, so only `HostOffer` sees it, and it keeps the lists of algorithms alone.
    debug: (line) => hostOffer.read(line),
    hostVerifier: (key: Buffer) => {
      try {
        const refused = refuseHostKey(name, key);
        if (refused) close(refused);
        hostKey = key;
        return !refused;
      } catch (error) {
        log(`host keys not read: ${(error as Error).message}`);
        close("The saved host keys could not be read.");
        return false;
      }
    },
    authHandler: (left: AuthenticationType[] | null, _partial: boolean | null) => {
      // The first request asks the host which ways it has.
      if (!left) return "none";
      if (triedPassword) return false;
      methods = left;
      triedPassword = true;
      if (left.includes("password")) return "password";
      return left.includes("keyboard-interactive") ? "keyboard-interactive" : false;
    },
  });
}
