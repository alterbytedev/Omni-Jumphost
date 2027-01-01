import "@xterm/xterm/css/xterm.css";
import { createBrake } from "@/lib/dangerous-command";
import type { Step } from "@/lib/diagnosis";
import { createHighlighter } from "@/lib/highlight";
import { terminalLook } from "./terminal-look";
import { getTerminalPrefs, onTerminalPrefs } from "./terminal-prefs";

/** Where the proxy sends the WebSocket on to the gateway, see services/gateway/Caddyfile. */
export const GATEWAY_PATH = "/gateway";

export interface OpenSession {
  /** Ends the session, and leaves its last text on the screen. */
  close: () => void;
  /** Leaves and clears the screen. The session ends, unless it is always-on. */
  dispose: () => void;
  /** Ends it, also when it is always-on. */
  end?: () => void;
  /** Switches always-on, for a terminal. */
  keep?: (on: boolean) => void;
  /** Gives it the keyboard. */
  focus: () => void;
}

export interface SessionEvents {
  /** With the old algorithms that the host needed, and the id over which files of the host are copied. */
  /** `isRecorded`: what the gateway says of a terminal. A desktop does not say. */
  onConnected: (old: string[], id?: string, isRecorded?: boolean) => void;
  onClosed: (reason: string) => void;
  /** How far an SSH connect is. */
  onStep?: (done: Step) => void;
  /** A terminal is about to send a dangerous command. Nothing is sent unless `send` is called. */
  onDangerous?: (command: string, send: () => void) => void;
  /** Always-on is on or off. `reason`: why it could not be switched on. */
  onKept?: (on: boolean, reason?: string) => void;
}

/** What services/gateway/src/ssh.ts and telnet.ts send next to the text of the terminal. */
type GatewayMessage =
  | { type: "ready"; old: string[]; session?: string; keep?: boolean; recorded?: boolean }
  | { type: "keep"; on: boolean; reason?: string }
  | { type: "step"; done: Step }
  | { type: "closed"; reason: string };

/** Shows the terminal in `element`, and sends its keys and size back. */
export async function openSession(element: HTMLElement, ticket: string, { onConnected, onClosed, onKept, onStep, onDangerous }: SessionEvents): Promise<OpenSession> {
  // They need a window, so they are not loaded on the server.
  const [{ Terminal }, { FitAddon }] = await Promise.all([import("@xterm/xterm"), import("@xterm/addon-fit")]);
  // The font and ground of the page around it, before a theme changes them.
  const style = getComputedStyle(element);
  const page = { fontFamily: style.fontFamily, background: style.backgroundColor };
  const look = () => terminalLook(getTerminalPrefs(), page);
  // The terminal measures a letter once, so the font has to be there first. This fails when a computer lacks one of
  // the spare fonts, and then the session must still open.
  const loadFont = ({ fontFamily, fontSize }: ReturnType<typeof look>) => Promise.allSettled([document.fonts.load(`${fontSize}px ${fontFamily}`)]);
  await loadFont(look());
  const terminal = new Terminal({ ...look(), scrollback: 5000 });
  element.style.backgroundColor = look().theme.background;
  const fit = new FitAddon();
  terminal.loadAddon(fit);
  terminal.open(element);
  fit.fit();

  const socket = new WebSocket(`wss://${location.host}${GATEWAY_PATH}?ticket=${encodeURIComponent(ticket)}`);
  socket.binaryType = "arraybuffer";
  const isOpen = () => socket.readyState === WebSocket.OPEN;
  const sendSize = () => {
    if (isOpen()) socket.send(JSON.stringify({ type: "resize", cols: terminal.cols, rows: terminal.rows }));
  };
  const resize = new ResizeObserver(() => fit.fit());
  resize.observe(element);
  terminal.onResize(sendSize);
  const stopFollowing = onTerminalPrefs(() => {
    const next = look();
    void loadFont(next).then(() => {
      element.style.backgroundColor = next.theme.background;
      Object.assign(terminal.options, next);
      fit.fit();
    });
  });

  const encoder = new TextEncoder();
  const brake = createBrake();
  /** The line at the cursor, with the rows that it wrapped over. */
  const cursorLine = () => {
    const buffer = terminal.buffer.active;
    let row = buffer.baseY + buffer.cursorY;
    let line = buffer.getLine(row)?.translateToString(true) ?? "";
    while (buffer.getLine(row)?.isWrapped) line = (buffer.getLine(--row)?.translateToString() ?? "") + line;
    return line;
  };
  const send = (text: string) => { if (isOpen()) socket.send(encoder.encode(text)); };
  terminal.onData((text) => {
    // A program over the whole screen, such as an editor, runs no command on Enter.
    const command = terminal.buffer.active.type === "normal" ? brake(text, cursorLine) : null;
    if (command && onDangerous) onDangerous(command, () => { send(text); terminal.focus(); });
    else send(text);
  });
  // Mouse reports of some programs: every character is one byte.
  terminal.onBinary((text) => { if (isOpen()) socket.send(Uint8Array.from(text, (letter) => letter.charCodeAt(0))); });

  const highlight = createHighlighter();
  let reason = "The connection to the gateway was lost.";
  socket.onopen = sendSize;
  socket.onmessage = ({ data }: MessageEvent<ArrayBuffer | string>) => {
    if (typeof data !== "string") return terminal.write(highlight(new Uint8Array(data), getTerminalPrefs().highlight));
    const message = JSON.parse(data) as GatewayMessage;
    if (message.type === "closed") {
      reason = message.reason;
    } else if (message.type === "step") {
      onStep?.(message.done);
    } else if (message.type === "keep") {
      onKept?.(message.on, message.reason);
    } else {
      onKept?.(Boolean(message.keep));
      terminal.focus();
      onConnected(message.old, message.session, message.recorded);
    }
  };
  socket.onclose = () => {
    resize.disconnect();
    terminal.options.disableStdin = true;
    onClosed(reason);
  };

  const say = (message: object) => { if (isOpen()) socket.send(JSON.stringify(message)); };
  const end = () => say({ type: "end" });
  const close = () => {
    reason = "The session ended.";
    end();
    socket.close();
  };
  return {
    close, end,
    keep: (on) => say({ type: "keep", on }),
    dispose: () => { stopFollowing(); element.style.backgroundColor = ""; socket.close(); terminal.dispose(); },
    focus: () => terminal.focus(),
  };
}
