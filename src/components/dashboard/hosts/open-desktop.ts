import type { Status } from "guacamole-common-js";
import { GATEWAY_PATH, type OpenSession, type SessionEvents } from "./open-session";

const DISCONNECTED = 5;
/** Saves what the host put in the folder Download of the drive. */
function save(blob: Blob, name: string) {
  const link = document.createElement("a");
  link.href = URL.createObjectURL(blob);
  link.download = name;
  link.click();
  URL.revokeObjectURL(link.href);
}

/** Shows a remote desktop in `element`, and sends its keys, mouse and size back. `isWatching`: of someone else, to look only. */
export async function openDesktop(element: HTMLElement, ticket: string, { onConnected, onClosed }: SessionEvents, isWatching = false): Promise<OpenSession> {
  // Needs a window, so it is not loaded on the server.
  const { default: Guacamole } = await import("guacamole-common-js");
  const tunnel = new Guacamole.WebSocketTunnel(GATEWAY_PATH);
  const client = new Guacamole.Client(tunnel);
  const display = client.getDisplay();
  element.tabIndex = 0;
  element.replaceChildren(display.getElement());

  let problem = "";
  const onError = (status: Status) => {
    problem ||= status.message || `The connection was lost (code ${status.code}).`;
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

  const mouse = new Guacamole.Mouse(display.getElement());
  mouse.on("mousedown", () => element.focus({ preventScroll: true }));
  mouse.onEach(["mousedown", "mouseup", "mousemove"], (event) => {
    if (event instanceof Guacamole.Mouse.Event) client.sendMouseState(event.state, true);
  });

  // Text copies both ways, when the browser allows it. It asks the person once.
  let remoteText = "";
  client.onclipboard = (stream, mimetype) => {
    // What someone else copies is none of the watcher's.
    if (isWatching || !mimetype.startsWith("text/")) return;
    const reader = new Guacamole.StringReader(stream);
    let text = "";
    reader.ontext = (part) => { text += part; };
    reader.onend = () => {
      remoteText = text;
      void navigator.clipboard?.writeText(text).catch(() => {});
    };
  };
  // What was copied on the computer goes over when the person comes back to the desktop, before they paste there.
  const sendClipboard = async () => {
    if (isWatching || !element.contains(document.activeElement)) return;
    const text = await navigator.clipboard?.readText().catch(() => "");
    if (!text || text === remoteText) return;
    remoteText = text;
    const writer = new Guacamole.StringWriter(client.createClipboardStream("text/plain"));
    writer.sendText(text);
    writer.sendEnd();
  };
  const onFocus = () => void sendClipboard();
  element.addEventListener("focus", onFocus);
  window.addEventListener("focus", onFocus);

  // A host that cannot change its size is shown smaller.
  const fit = () => {
    const [width, height] = [display.getWidth(), display.getHeight()];
    if (width && height) display.scale(Math.min(1, element.clientWidth / width, element.clientHeight / height));
  };
  const resize = new ResizeObserver(() => {
    client.sendSize(element.clientWidth, element.clientHeight);
    fit();
  });

  client.onfile = (stream, mimetype, name) => {
    if (isWatching) return;
    const reader = new Guacamole.BlobReader(stream, mimetype);
    reader.onprogress = () => stream.sendAck("OK", Guacamole.Status.Code.SUCCESS);
    reader.onend = () => save(reader.getBlob(), name);
    stream.sendAck("OK", Guacamole.Status.Code.SUCCESS);
  };

  // The state "connected" of the client comes before the host accepted the password. The screen of the host comes after.
  let isShown = false;
  display.onresize = (width) => {
    fit();
    if (isShown || !width) return;
    isShown = true;
    resize.observe(element);
    element.focus({ preventScroll: true });
    // The id that the gateway gave this session, to copy files of its host.
    onConnected([], tunnel.uuid ?? undefined);
  };

  client.onstatechange = (state) => {
    if (state === DISCONNECTED) {
      resize.disconnect();
      element.removeEventListener("blur", releaseKeys);
      element.removeEventListener("focus", onFocus);
      window.removeEventListener("focus", onFocus);
      keyboard.onkeydown = keyboard.onkeyup = null;
      onClosed(problem || "The session ended.");
    }
  };

  client.connect(`ticket=${encodeURIComponent(ticket)}`);
  const close = () => client.disconnect();
  return { close, dispose: () => { close(); element.replaceChildren(); }, focus: () => element.focus({ preventScroll: true }) };
}
