import "@xterm/xterm/css/xterm.css";

/** Where the proxy sends the WebSocket on to the gateway, see services/gateway/Caddyfile. */
export const GATEWAY_PATH = "/gateway";

export interface OpenSession {
  /** Ends the session, and leaves its last text on the screen. */
  close: () => void;
  /** Ends the session and clears the screen. */
  dispose: () => void;
  /** Gives it the keyboard. */
  focus: () => void;
}

export interface SessionEvents {
  /** With the old algorithms that the host needed, and the id over which files of the host are copied. */
  onConnected: (old: string[], id?: string) => void;
  onClosed: (reason: string) => void;
}

/** What services/gateway/src/ssh.ts and telnet.ts send next to the text of the terminal. */
type GatewayMessage = { type: "ready"; old: string[]; session?: string } | { type: "closed"; reason: string };

/** Shows the terminal in `element`, and sends its keys and size back. */
export async function openSession(element: HTMLElement, ticket: string, { onConnected, onClosed }: SessionEvents): Promise<OpenSession> {
  // They need a window, so they are not loaded on the server.
  const [{ Terminal }, { FitAddon }] = await Promise.all([import("@xterm/xterm"), import("@xterm/addon-fit")]);
  const { fontFamily } = getComputedStyle(element);
  // The terminal measures a letter once, so the font has to be there first. This fails when a computer lacks one of
  // the spare fonts, and then the session must still open.
  await Promise.allSettled([document.fonts.load(`12px ${fontFamily}`)]);
  const terminal = new Terminal({
    fontFamily, fontSize: 12, scrollback: 5000,
    // The ground of the page around it.
    theme: { background: getComputedStyle(element).backgroundColor },
  });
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

  const encoder = new TextEncoder();
  terminal.onData((text) => { if (isOpen()) socket.send(encoder.encode(text)); });
  // Mouse reports of some programs: every character is one byte.
  terminal.onBinary((text) => { if (isOpen()) socket.send(Uint8Array.from(text, (letter) => letter.charCodeAt(0))); });

  let reason = "The connection to the gateway was lost.";
  socket.onopen = sendSize;
  socket.onmessage = ({ data }: MessageEvent<ArrayBuffer | string>) => {
    if (typeof data !== "string") return terminal.write(new Uint8Array(data));
    const message = JSON.parse(data) as GatewayMessage;
    if (message.type === "closed") {
      reason = message.reason;
    } else {
      terminal.focus();
      onConnected(message.old, message.session);
    }
  };
  socket.onclose = () => {
    resize.disconnect();
    terminal.options.disableStdin = true;
    onClosed(reason);
  };

  const close = () => {
    reason = "The session ended.";
    socket.close();
  };
  return { close, dispose: () => { close(); terminal.dispose(); }, focus: () => terminal.focus() };
}
