/** Shows the terminal of someone else in `element`. Nothing that is typed here goes anywhere. */
import "@xterm/xterm/css/xterm.css";
import { GATEWAY_PATH } from "@/components/dashboard/hosts/open-session";

/** What services/gateway/src/watch.ts sends next to the text of the terminal. */
type WatchMessage = { type: "ready" | "size"; cols: number; rows: number } | { type: "closed"; reason: string };

export async function watchTerminal(element: HTMLElement, ticket: string, onClosed: (reason: string) => void): Promise<() => void> {
  // It needs a window, so it is not loaded on the server.
  const { Terminal } = await import("@xterm/xterm");
  const terminal = new Terminal({ fontFamily: getComputedStyle(element).fontFamily, fontSize: 12, scrollback: 2000, disableStdin: true, theme: { background: getComputedStyle(element).backgroundColor } });
  terminal.open(element);
  const socket = new WebSocket(`wss://${location.host}${GATEWAY_PATH}?ticket=${encodeURIComponent(ticket)}`);
  socket.binaryType = "arraybuffer";
  let reason = "The connection to the gateway was lost.";
  socket.onmessage = ({ data }: MessageEvent<ArrayBuffer | string>) => {
    if (typeof data !== "string") return terminal.write(new Uint8Array(data));
    const message = JSON.parse(data) as WatchMessage;
    if (message.type === "closed") reason = message.reason;
    // The size of the watched terminal, so that its lines break as they do there.
    else terminal.resize(message.cols, message.rows);
  };
  socket.onclose = () => onClosed(reason);
  return () => {
    socket.onclose = null;
    socket.close();
    terminal.dispose();
  };
}
