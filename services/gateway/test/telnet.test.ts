import assert from "node:assert/strict";
import { once } from "node:events";
import { createServer, type AddressInfo, type Socket } from "node:net";
import { test } from "node:test";
import { WebSocket, WebSocketServer } from "ws";
import { startTelnet, telnetProtocol } from "../src/telnet.ts";

const bytes = (...parts: (number[] | string)[]) => Buffer.concat(parts.map((part) => Buffer.from(part)));

async function until(ready: () => boolean): Promise<void> {
  const end = Date.now() + 5000;
  while (!ready()) {
    if (Date.now() > end) assert.fail("Too slow");
    await new Promise((done) => setTimeout(done, 5));
  }
}

test("answers the commands of a host, also in two halves, and keeps the text", () => {
  const sent: Buffer[] = [];
  const protocol = telnetProtocol((answer) => sent.push(answer));
  assert.equal(protocol.read(bytes([255, 251, 1, 255, 253, 24, 255])).toString(), "");
  const text = protocol.read(bytes([253, 31, 255, 251, 5], "hi", [255, 255, 255, 250, 24, 1, 255, 240]));
  assert.deepEqual(text, bytes("hi", [255]));
  assert.deepEqual(Buffer.concat(sent), bytes(
    [255, 253, 1], [255, 251, 24],
    [255, 251, 31, 255, 250, 31, 0, 80, 0, 24, 255, 240], [255, 254, 5],
    [255, 250, 24, 0], "xterm-256color", [255, 240],
  ));
  sent.length = 0;
  // Said again: no answer, else both would go on forever.
  protocol.read(bytes([255, 251, 1, 255, 253, 24]));
  assert.equal(sent.length, 0);
  protocol.resize({ cols: 255, rows: 40 });
  assert.deepEqual(Buffer.concat(sent), bytes([255, 250, 31, 0, 255, 255, 0, 40, 255, 240]));
});

test("signs in with the saved login, and passes on what is typed", async () => {
  let received = "";
  let host: Socket | undefined;
  const server = createServer((socket) => {
    host = socket;
    socket.on("data", (data) => { received += data.toString("latin1"); });
    socket.write("Ubuntu\r\nlogin: ");
  });
  server.listen(0, "127.0.0.1");
  await once(server, "listening");
  const sockets = new WebSocketServer({ port: 0, host: "127.0.0.1" });
  const target = { id: "T", type: "telnet" as const, host: "127.0.0.1", port: (server.address() as AddressInfo).port, username: "demo", password: "secret", oldAlgorithms: false };
  const logs: string[] = [];
  sockets.on("connection", (ws) => startTelnet(ws, target, "127.0.0.1", (text) => logs.push(text)));
  await once(sockets, "listening");
  const ws = new WebSocket(`ws://127.0.0.1:${(sockets.address() as AddressInfo).port}`);
  const messages: { type: string; reason?: string }[] = [];
  let screen = "";
  ws.on("message", (data: Buffer, isBinary) => {
    if (isBinary) screen += data.toString();
    else messages.push(JSON.parse(data.toString()));
  });

  await until(() => received === "demo\r\0");
  host!.write("Password: ");
  await until(() => received === "demo\r\0secret\r\0");
  assert.equal(messages[0]?.type, "ready");

  ws.send(Buffer.from("ls\r"));
  await until(() => received.endsWith("ls\r\0"));
  // Asked again later: the password is not typed a second time.
  host!.write("\r\nPassword: ");
  await until(() => screen.endsWith("\r\nPassword: "));
  assert.equal(received.split("secret").length, 2);
  assert.ok(!logs.join().includes("secret"));

  host!.end();
  await until(() => messages.some(({ type }) => type === "closed"));
  sockets.close();
  server.close();
});
