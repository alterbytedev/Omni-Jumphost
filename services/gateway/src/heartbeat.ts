import type { WebSocket } from "ws";

export const HEARTBEAT_MS = 30_000;

/** A laptop that goes to sleep does not say goodbye, and its login must not stay open. Gives the function that stops it. */
export function keepAlive(ws: WebSocket, onDead: () => void): () => void {
  let isAlive = true;
  ws.on("pong", () => { isAlive = true; });
  const timer = setInterval(() => {
    // While a long paste waits for a slow host, nothing of the browser is read, also not its answer.
    if (ws.isPaused) return;
    if (!isAlive) {
      onDead();
      ws.terminate();
      return;
    }
    isAlive = false;
    ws.ping();
  }, HEARTBEAT_MS);
  return () => clearInterval(timer);
}
