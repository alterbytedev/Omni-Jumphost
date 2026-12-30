import type { Status } from "guacamole-common-js";
import { GATEWAY_PATH, type OpenSession, type SessionEvents } from "./open-session";

const DISCONNECTED = 5;
/** Parts of an upload that are on their way. One at a time would wait a round trip for every 6 KB. */
const PARTS_AT_ONCE = 32;

/** Saves what the host put in the folder Download of the drive. */
function save(blob: Blob, name: string) {
  const link = document.createElement("a");
  link.href = URL.createObjectURL(blob);
  link.download = name;
  link.click();
  URL.revokeObjectURL(link.href);
}

/** Shows a remote desktop in `element`, and sends its keys, mouse and size back. */
export async function openDesktop(element: HTMLElement, ticket: string, { onConnected, onClosed, onFile }: SessionEvents): Promise<OpenSession> {
  // Needs a window, so it is not loaded on the server.
  const { default: Guacamole } = await import("guacamole-common-js");
  const client = new Guacamole.Client(new Guacamole.WebSocketTunnel(GATEWAY_PATH));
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
    const reader = new Guacamole.BlobReader(stream, mimetype);
    reader.onprogress = () => stream.sendAck("OK", Guacamole.Status.Code.SUCCESS);
    reader.onend = () => save(reader.getBlob(), name);
    stream.sendAck("OK", Guacamole.Status.Code.SUCCESS);
  };

  const upload = async (file: File) => {
    const data = await file.arrayBuffer();
    const writer = new Guacamole.ArrayBufferWriter(client.createFileStream(file.type || "application/octet-stream", file.name));
    let sent = 0;
    // The first answer says that the file is open. After it, each part has its own answer.
    let unanswered = 1;
    writer.onack = (status) => {
      if (status.isError()) {
        writer.onack = null;
        onFile(`${file.name} was not uploaded: ${status.message ?? status.code}`, false);
        return;
      }
      unanswered--;
      while (unanswered < PARTS_AT_ONCE && sent < data.byteLength) {
        writer.sendData(data.slice(sent, sent + writer.blobLength));
        sent += writer.blobLength;
        unanswered++;
      }
      if (unanswered > 0) return;
      writer.sendEnd();
      onFile(`${file.name} is on the drive Jumphost`, true);
    };
  };

  // The state "connected" of the client comes before the host accepted the password. The screen of the host comes after.
  let isShown = false;
  display.onresize = (width) => {
    fit();
    if (isShown || !width) return;
    isShown = true;
    resize.observe(element);
    element.focus({ preventScroll: true });
    onConnected([]);
  };

  client.onstatechange = (state) => {
    if (state === DISCONNECTED) {
      resize.disconnect();
      element.removeEventListener("blur", releaseKeys);
      keyboard.onkeydown = keyboard.onkeyup = null;
      onClosed(problem || "The session ended.");
    }
  };

  client.connect(`ticket=${encodeURIComponent(ticket)}`);
  const close = () => client.disconnect();
  return { close, dispose: () => { close(); element.replaceChildren(); }, upload: (file) => void upload(file), focus: () => element.focus({ preventScroll: true }) };
}
