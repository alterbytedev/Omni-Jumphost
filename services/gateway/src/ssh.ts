import { randomUUID } from "node:crypto";
import ssh2, { Client, type AuthenticationType, type ClientChannel, type ConnectConfig } from "ssh2";
import type { WebSocket } from "ws";
import { HostOffer, offer, oldOnes } from "./algorithms.ts";
import { keepAlive } from "./heartbeat.ts";
import { listFolder } from "./browse.ts";
import { checkName, type Owner } from "./files.ts";
import { hostSessions } from "./host-files.ts";
import { refuseHostKey, saveHostKey, sshKey } from "./host-keys.ts";
import { fetch, NoChannelError, ScpError, send } from "./scp.ts";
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
    if (target.privateKey) {
      return methods.includes("publickey") || methods.includes("password") || methods.includes("keyboard-interactive")
        ? "The host did not accept the username or private key."
        : `This host does not accept a private key, only: ${methods.join(", ")}.`;
    }
    return methods.some((method) => method === "password" || method === "keyboard-interactive")
      ? "The host did not accept the username or password."
      : `This host does not accept a password, only: ${methods.join(", ")}.`;
  }
  return hostOffer.explain(message, target.oldAlgorithms) ?? `The SSH connection failed: ${message}`;
}

/** How every connection to a host signs in. `methods` gets the ways that the host offers. */
function signIn(client: Client, target: Target, address: string, methods: (offered: string[]) => void): ConnectConfig {
  // One try with the key and one with the password: a second one could lock the account on the host.
  let triedKey = false;
  let triedPassword = false;
  client.on("keyboard-interactive", (_name, _text, _language, prompts, answer) => {
    // Older devices ask for the password this way. Any other question gets no password.
    answer(prompts.length === 1 && !prompts[0]?.echo ? [target.password] : prompts.map(() => ""));
  });
  return {
    host: address, port: target.port, username: target.username, password: target.password,
    ...(target.privateKey && { privateKey: target.privateKey, ...(target.passphrase && { passphrase: target.passphrase }) }),
    tryKeyboard: true,
    algorithms: offer(target.oldAlgorithms),
    readyTimeout: READY_TIMEOUT_MS,
    keepaliveInterval: KEEPALIVE_MS,
    authHandler: (left: AuthenticationType[] | null, partial: boolean | null) => {
      // The first request asks the host which ways it has.
      if (!left) return "none";
      if (target.privateKey && !triedKey) {
        methods(left);
        triedKey = true;
        return left.includes("publickey") ? "publickey" : false;
      }
      // A refused key is no reason to try the password: only a host that wants both gets it.
      if (triedPassword || (triedKey && (!partial || !target.password))) return false;
      methods(left);
      triedPassword = true;
      if (left.includes("password")) return "password";
      return left.includes("keyboard-interactive") ? "keyboard-interactive" : false;
    },
  };
}

/** A connection only for a copy, for a host that gives one channel to each. The host key has to be the saved one. */
function secondConnection(target: Target, address: string): Promise<Client> {
  const client = new Client();
  return new Promise((done, fail) => {
    const refuse = () => { client.end(); fail(new ScpError("The host did not open a second connection for the copy.")); };
    client.on("ready", () => done(client));
    client.on("error", refuse);
    client.on("close", refuse);
    client.connect({
      ...signIn(client, target, address, () => {}),
      hostVerifier: (key: Buffer) => !refuseHostKey(`${target.host}:${target.port}`, sshKey(key)),
    });
  });
}

/**
 * One SSH terminal. Binary messages are what is typed and printed. Text messages are JSON: `resize` from the
 * browser, `ready` and `closed` to it.
 */
export function startSsh(ws: WebSocket, target: Target, address: string, log: (text: string) => void, owner?: Owner): void {
  const id = randomUUID();
  const name = `${target.host}:${target.port}`;
  const client = new Client();
  const hostOffer = new HostOffer();
  let size: Size = { cols: 80, rows: 24 };
  let channel: ClientChannel | undefined;
  let hostKey: Buffer | undefined;
  let old: string[] = [];
  let methods: string[] = [];
  let isConnected = false;
  let closed = false;

  const close = (reason: string, isError = true): void => {
    if (closed) return;
    closed = true;
    hostSessions.delete(id);
    stopHeartbeat();
    log(`closed: ${reason}`);
    if (ws.readyState === ws.OPEN) ws.send(JSON.stringify({ type: "closed", reason, isError }));
    ws.close(1000);
    client.end();
    // A host that does not answer keeps its half of the connection open.
    setTimeout(() => client.destroy(), 2000).unref();
  };

  const stopHeartbeat = keepAlive(ws, () => close("the browser stopped answering"));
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

  /** How far the connect is, for the browser to show. */
  const step = (done: "name" | "port" | "identity") => { if (!closed && ws.readyState === ws.OPEN) ws.send(JSON.stringify({ type: "step", done })); };
  client.on("connect", () => {
    isConnected = true;
    step("port");
  });
  client.on("handshake", (negotiated) => {
    if (closed || !hostKey) return;
    try {
      old = oldOnes(negotiated);
      const { kex, serverHostKey, cs } = negotiated;
      log(`handshake: ${kex}, ${serverHostKey}, ${cs.cipher}, ${cs.mac || "no MAC"}; ${saveHostKey(name, sshKey(hostKey))}`);
      if (old.length) log(`warning: old algorithms: ${old.join(", ")}`);
    } catch (error) {
      log(`host key not saved: ${(error as Error).message}`);
      close("The host key could not be saved.");
    }
    step("identity");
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
      if (closed) return;
      if (owner) hostSessions.set(id, {
        owner, host: name,
        list: (path) => run((connection) => listFolder(connection, path)),
        fetch: (path, top, sink) => run((connection) => fetch(connection, path, top, checkName, sink)),
        send: (path, items) => run((connection) => send(connection, path, items)),
      });
      ws.send(JSON.stringify({ type: "ready", old, session: id }));
    });
  });
  client.on("error", (error: SshError) => close(explain(error, target, isConnected, methods, hostOffer)));
  client.on("close", () => close("The host closed the connection."));

  // Else `connect` throws.
  if (target.privateKey && ssh2.utils.parseKey(target.privateKey, target.passphrase || undefined) instanceof Error) {
    return close("The private key cannot be read. Check the key and its passphrase in the settings of the host.");
  }
  // The address was looked up before.
  step("name");
  client.connect({
    ...signIn(client, target, address, (offered) => { methods = offered; }),
    // Holds the username and more, so only `HostOffer` sees it, and it keeps the lists of algorithms alone.
    debug: (line) => hostOffer.read(line),
    hostVerifier: (key: Buffer) => {
      try {
        const refused = refuseHostKey(name, sshKey(key));
        if (refused) close(refused);
        hostKey = key;
        return !refused;
      } catch (error) {
        log(`host keys not read: ${(error as Error).message}`);
        close("The saved host keys could not be read.");
        return false;
      }
    },
  });

  /** Runs a copy on this login, or on one of its own when the host gives no second channel. */
  async function run<T>(work: (connection: Client) => Promise<T>): Promise<T> {
    try {
      return await work(client);
    } catch (error) {
      if (!(error instanceof NoChannelError)) throw error;
      log(`no second channel: ${error.message}`);
      const other = await secondConnection(target, address);
      try {
        return await work(other);
      } catch (again) {
        throw again instanceof NoChannelError ? new ScpError("The host did not start the copy.") : again;
      } finally {
        other.end();
      }
    }
  }
}
