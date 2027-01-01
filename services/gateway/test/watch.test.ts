import assert from "node:assert/strict";
import { EventEmitter, once } from "node:events";
import { createServer, type AddressInfo } from "node:net";
import { test } from "node:test";
import type { WebSocket } from "ws";
import { endRunning, listRunning, track } from "../src/live.ts";
import { encode } from "../src/protocol.ts";
import type { Session } from "../src/session.ts";
import { startWatch } from "../src/watch.ts";

const session: Session = {
  owner: { tenantId: "a", userId: "u" }, screen: { width: 800, height: 600 },
  target: { id: "h", type: "ssh", host: "10.0.0.1", port: 22, username: "ops", password: "secret", oldAlgorithms: false },
};
const guacd = { host: "127.0.0.1", port: 1 };

/** A browser that keeps what it was sent. */
function browser() {
  const sent: string[] = [];
  const ws = Object.assign(new EventEmitter(), {
    OPEN: 1, readyState: 1, bufferedAmount: 0, isClosed: false,
    send: (data: Buffer | string) => void sent.push(data.toString()),
    close(): void { ws.isClosed = true; ws.emit("close"); },
    ping: () => ws.emit("pong"), terminate: () => {},
  });
  return { ws, sent, socket: ws as unknown as WebSocket };
}

test("a watcher gets the end of the screen, then what comes, and the end of the session", () => {
  const tracked = track(session, () => {});
  tracked.size(120, 40);
  tracked.output(Buffer.from("$ show version\r\n"));
  const [{ id, preview }] = listRunning("a", true) as [ReturnType<typeof listRunning>[number]];
  assert.equal(Buffer.from(preview!, "base64").toString(), "$ show version\r\n");
  assert.equal(listRunning("a")[0]!.preview, undefined);

  const { ws, sent, socket } = browser();
  startWatch(socket, "a", id, guacd, () => {});
  tracked.output(Buffer.from("IOS 15"));
  // What the watcher types goes nowhere: nothing listens.
  assert.equal(ws.listenerCount("message"), 0);
  endRunning("a", id, "bye");
  tracked.output(Buffer.from("after"));
  assert.deepEqual(sent, ['{"type":"ready","cols":120,"rows":40}', "$ show version\r\n", "IOS 15", '{"type":"closed","reason":"The session has ended."}']);
  assert.equal(ws.isClosed, true);
});

test("another tenant watches nothing", () => {
  const tracked = track(session, () => {});
  const [{ id }] = listRunning("a") as [ReturnType<typeof listRunning>[number]];
  const { sent, socket } = browser();
  startWatch(socket, "b", id, guacd, () => {});
  tracked.output(Buffer.from("secret"));
  assert.deepEqual(sent, ['{"type":"closed","reason":"The session has ended."}']);
  tracked.gone();
});

test("a desktop is joined read only, and keys of the watcher never reach it", async () => {
  let got = "";
  const server = createServer((socket) => {
    socket.on("data", (data) => {
      got += data.toString();
      if (got.endsWith(encode("select", "$the-desktop"))) socket.write(encode("args", "VERSION_1_5_0", "read-only"));
      else if (got.includes("7.connect") && !got.includes("4.sync")) socket.write(encode("ready", "$joined"));
    });
  });
  await once(server.listen(0), "listening");
  const tracked = track({ ...session, target: { ...session.target, type: "rdp" } }, () => {});
  tracked.desktop("$the-desktop");
  const [{ id }] = listRunning("a") as [ReturnType<typeof listRunning>[number]];
  const { ws, sent, socket } = browser();
  startWatch(socket, "a", id, { host: "127.0.0.1", port: (server.address() as AddressInfo).port }, () => {});
  while (!sent.length) await new Promise((done) => setTimeout(done, 10));
  ws.emit("message", encode("key", 65, 1) + encode("mouse", 1, 1, 1) + encode("sync", 7));
  while (!got.includes("4.sync")) await new Promise((done) => setTimeout(done, 10));
  assert.ok(got.includes(encode("connect", "VERSION_1_5_0", "true")), "read only");
  assert.doesNotMatch(got, /3\.key|5\.mouse/);
  ws.close();
  tracked.gone();
  server.close();
});
