import type { Status } from "guacamole-common-js";

/** Where the proxy sends the WebSocket on to the gateway, see services/gateway/Caddyfile. */
const GATEWAY_PATH = "/gateway";
/** `Guacamole.Client.State.CONNECTED`: the first picture is there. */
const CONNECTED = 3;
const DISCONNECTED = 5;

export interface OpenSession {
  close: () => void;
}

interface Events {
  /** With the milliseconds since `startedAt`. */
  onConnected: (milliseconds: number) => void;
  onClosed: (reason: string) => void;
}

/** Shows the remote screen in `element`, and sends its keys, mouse and size back. */
export async function openSession(element: HTMLElement, ticket: string, startedAt: number, { onConnected, onClosed }: Events): Promise<OpenSession> {
  // Needs a window, so it is not loaded on the server.
  const { default: Guacamole } = await import("guacamole-common-js");
  const client = new Guacamole.Client(new Guacamole.WebSocketTunnel(GATEWAY_PATH));
  const display = client.getDisplay().getElement();
  element.replaceChildren(display);

  let problem = "";
  const onError = (status: Status) => {
    problem ||= `${status.message || "The connection was lost"} (code ${status.code})`;
  };
  client.onerror = (status) => {
    onError(status);
    client.disconnect();
  };

  const keyboard = new Guacamole.Keyboard(element);
  keyboard.onkeydown = (key) => client.sendKeyEvent(1, key);
  keyboard.onkeyup = (key) => client.sendKeyEvent(0, key);
  const releaseKeys = () => keyboard.reset();
  element.addEventListener("blur", releaseKeys);

  const mouse = new Guacamole.Mouse(display);
  mouse.on("mousedown", () => element.focus({ preventScroll: true }));
  mouse.onEach(["mousedown", "mouseup", "mousemove"], (event) => {
    if (event instanceof Guacamole.Mouse.Event) client.sendMouseState(event.state, true);
  });

  const resize = new ResizeObserver(() => client.sendSize(element.clientWidth, element.clientHeight));

  client.onstatechange = (state) => {
    if (state === CONNECTED) {
      resize.observe(element);
      element.focus({ preventScroll: true });
      onConnected(Math.round(performance.now() - startedAt));
    }
    if (state === DISCONNECTED) {
      resize.disconnect();
      element.removeEventListener("blur", releaseKeys);
      keyboard.onkeydown = keyboard.onkeyup = null;
      onClosed(problem || "The session ended.");
    }
  };

  client.connect(`ticket=${encodeURIComponent(ticket)}`);
  return { close: () => client.disconnect() };
}
