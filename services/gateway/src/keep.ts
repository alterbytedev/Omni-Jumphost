/**
 * Always-on terminals. A terminal talks to a `Screen` that stands between it and the browser. A browser that leaves
 * only detaches: the login stays, and the next connect of the same person to the same host attaches again, with the
 * last output. They live in this process, so a restart of the gateway ends them.
 */
import { EventEmitter } from "node:events";
import type { WebSocket } from "ws";
import type { Audit } from "./audit.ts";
import { keepAlive } from "./heartbeat.ts";
import { track, type Tracked } from "./live.ts";
import type { Session } from "./session.ts";

const MOST_OUTPUT = 512 * 1024;
const MOST_EACH_PERSON = 10;
/** Nobody came back for this long. */
const FORGOTTEN_MS = 7 * 24 * 60 * 60 * 1000;

type Log = (text: string) => void;

const screens = new Map<string, Screen>();
const keyOf = ({ owner, target }: Session): string => `${owner.tenantId}/${owner.userId}/${target.id}`;
/** A host that was changed since needs a new login. */
const loginOf = ({ target }: Session): string => JSON.stringify([target.type, target.host, target.port, target.username, target.password, target.privateKey, target.passphrase]);

/** Looks like a `WebSocket` to `startSsh` and `startTelnet`. */
class Screen extends EventEmitter {
  readonly OPEN = 1;
  readonly isPaused = false;
  readyState = 1;
  login: string;
  #session: Session;
  #log: Log;
  #audit: Audit;
  #browser: WebSocket | undefined;
  #output: Buffer[] = [];
  #bytes = 0;
  #ready: string | undefined;
  #closed: string | undefined;
  #forget: NodeJS.Timeout | undefined;
  #tracked: Tracked;

  constructor(session: Session, log: Log, audit: Audit) {
    super();
    this.#session = session;
    this.#log = log;
    this.#audit = audit;
    this.login = loginOf(session);
    this.#tracked = track(session, (reason) => this.stop(reason), () => this.isKept);
  }

  get isKept(): boolean { return screens.get(keyOf(this.#session)) === this; }
  get bufferedAmount(): number { return this.#browser?.bufferedAmount ?? 0; }

  send(data: Buffer | string, sent?: () => void): void {
    if (typeof data !== "string") {
      this.#audit.recording?.output(data);
      this.#tracked.output(data);
      this.#output.push(data);
      this.#bytes += data.length;
      while (this.#bytes > MOST_OUTPUT && this.#output.length > 1) this.#bytes -= this.#output.shift()!.length;
    } else if (data.startsWith('{"type":"step"')) {
      // Only passed on: how far the connect is.
    } else if (data.startsWith('{"type":"ready"')) {
      this.#ready = data;
      this.#audit.connected();
    } else {
      this.#closed = data;
      this.#audit.closed((JSON.parse(data) as { reason: string }).reason);
    }
    const browser = this.#browser;
    if (browser?.readyState !== browser?.OPEN || !browser) return void sent?.();
    browser.send(typeof data === "string" && data === this.#ready ? this.#readyNow() : data, sent);
  }

  #readyNow(): string {
    // `recorded` of this terminal, which an always-on one decided when it started.
    return JSON.stringify({ ...(JSON.parse(this.#ready!) as object), keep: this.isKept, recorded: Boolean(this.#audit.recording) });
  }

  attach(browser: WebSocket): void {
    // The newest window has the keyboard.
    const before = this.#browser;
    this.#browser = browser;
    this.#tracked.input();
    if (before) {
      before.send(JSON.stringify({ type: "closed", reason: "This session was opened in another window.", isError: false }));
      before.close(1000);
    }
    clearTimeout(this.#forget);
    const stopHeartbeat = keepAlive(browser, () => this.#log("the browser stopped answering"));
    browser.on("error", (error) => this.#log(`browser: ${error.message}`));
    browser.on("close", () => {
      stopHeartbeat();
      if (this.#browser !== browser) return;
      this.#browser = undefined;
      if (!this.isKept) return void this.emit("close");
      this.#log("detached: the session stays on");
      this.#expire();
    });
    browser.on("message", (data: Buffer, isBinary: boolean) => {
      if (this.#browser !== browser) return;
      if (!isBinary) {
        const text = data.toString();
        if (text === '{"type":"end"}') return this.end();
        if (text.startsWith('{"type":"keep"')) return this.#keep(text === '{"type":"keep","on":true}');
      }
      if (isBinary) this.#tracked.input();
      this.#record(data, isBinary);
      this.emit("message", data, isBinary);
    });
  }

  /** What was typed, and the size it was typed at. */
  #record(data: Buffer, isBinary: boolean): void {
    const recording = this.#audit.recording;
    if (isBinary) return void recording?.input(data);
    try {
      const { type, cols, rows } = JSON.parse(data.toString()) as { type?: unknown; cols?: unknown; rows?: unknown };
      if (type !== "resize" || typeof cols !== "number" || typeof rows !== "number") return;
      this.#tracked.size(cols, rows);
      recording?.size(cols, rows);
    } catch {
      // `startSsh` and `startTelnet` end a session that sends such a thing.
    }
  }

  /** The output and state so far, for a browser that comes back. */
  replay(): void {
    const browser = this.#browser!;
    for (const part of this.#output) browser.send(part);
    if (this.#ready) browser.send(this.#readyNow());
    if (this.readyState !== this.OPEN) {
      if (this.#closed) browser.send(this.#closed);
      this.#drop();
      browser.close(1000);
    }
  }

  #keep(on: boolean): void {
    const key = keyOf(this.#session);
    const owner = key.slice(0, key.lastIndexOf("/") + 1);
    let reason: string | undefined;
    if (!on) this.#drop();
    else if ([...screens.keys()].filter((other) => other !== key && other.startsWith(owner)).length >= MOST_EACH_PERSON) {
      reason = `At most ${MOST_EACH_PERSON} sessions can be always-on. Disable one first.`;
    } else {
      const other = screens.get(key);
      screens.set(key, this);
      if (other && other !== this) other.end();
    }
    this.#log(reason ?? `always-on ${on ? "enabled" : "disabled"}`);
    this.#browser?.send(JSON.stringify({ type: "keep", on: this.isKept, reason }));
  }

  #drop(): void {
    clearTimeout(this.#forget);
    if (this.isKept) screens.delete(keyOf(this.#session));
  }

  #expire(): void {
    this.#forget = setTimeout(() => this.end(), FORGOTTEN_MS);
    this.#forget.unref();
  }

  /** Ended from outside: the person reads why. */
  stop(reason: string): void {
    this.send(JSON.stringify({ type: "closed", reason, isError: true }));
    const browser = this.#browser;
    this.end();
    browser?.close(1000);
  }

  /** Ends the terminal too, which then calls `close`. */
  end(): void {
    this.#tracked.gone();
    this.#drop();
    if (this.readyState === this.OPEN) this.emit("close");
  }

  close(code?: number): void {
    this.readyState = 3;
    this.#tracked.gone();
    // Ended while nobody looked: what it printed waits for the next look.
    if (!this.#browser && this.isKept) return this.#expire();
    this.#drop();
    this.#browser?.close(code);
  }

  pause(): void { this.#browser?.pause(); }
  resume(): void { this.#browser?.resume(); }
  /** The browser has a heartbeat of its own, see `attach`: a terminal never ends because of it. */
  ping(): void { this.emit("pong"); }
  terminate(): void {}
}

/** Attaches the browser to the always-on terminal of this host, or starts a new one. */
export function openTerminal(browser: WebSocket, session: Session, log: Log, audit: Audit, start: (screen: WebSocket) => void): void {
  const kept = screens.get(keyOf(session));
  if (kept && kept.login === loginOf(session)) {
    log("attached to the always-on session");
    if (kept.readyState === kept.OPEN) audit.resumed();
    kept.attach(browser);
    return kept.replay();
  }
  kept?.end();
  const screen = new Screen(session, log, audit);
  screen.attach(browser);
  start(screen as unknown as WebSocket);
}

/** The hosts with an always-on session of this person. */
export function keptHosts({ tenantId, userId }: Session["owner"]): string[] {
  const start = `${tenantId}/${userId}/`;
  return [...screens.keys()].filter((key) => key.startsWith(start)).map((key) => key.slice(start.length));
}
