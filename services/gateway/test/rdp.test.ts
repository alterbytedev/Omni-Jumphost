import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { once } from "node:events";
import { mkdtempSync, readdirSync, readFileSync, rmSync } from "node:fs";
import { createServer, type AddressInfo, type Server, type Socket } from "node:net";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { after, test } from "node:test";
import { TLSSocket } from "node:tls";
import { WebSocket, WebSocketServer } from "ws";
import { encode, InstructionReader } from "../src/protocol.ts";

const folder = mkdtempSync(join(tmpdir(), "gateway-rdp-"));
const drives = mkdtempSync(join(folder, "drive-"));
process.env.HOST_KEYS_FILE = join(folder, "keys.json");
const { startRdp } = await import("../src/rdp.ts");
const { fileStore } = await import("../src/files.ts");
const { askRdpServer } = await import("../src/rdp-certificate.ts");
after(() => rmSync(folder, { recursive: true, force: true }));

const PASSWORD = "pässword €";
const [NLA, TLS, NONE] = [2, 1, 0];

/** A certificate that nobody signed, as most RDP hosts have. */
function newCertificate(): { key: Buffer; cert: Buffer } {
  const [key, cert] = [join(folder, "key.pem"), join(folder, "cert.pem")];
  execFileSync("openssl", ["req", "-x509", "-newkey", "rsa:2048", "-nodes", "-days", "1", "-subj", "/CN=test", "-keyout", key, "-out", cert], { stdio: "ignore" });
  return { key: readFileSync(key), cert: readFileSync(cert) };
}

async function listen(server: Server, port = 0) {
  const sockets = new Set<Socket>();
  server.on("connection", (socket) => sockets.add(socket));
  server.listen(port, "127.0.0.1");
  await once(server, "listening");
  const stop = (): Promise<void> => new Promise((done) => {
    server.close(() => done());
    for (const socket of sockets) socket.destroy();
  });
  return { port: (server.address() as AddressInfo).port, stop };
}

/** Answers the first two steps of RDP: the choice of protocol, and TLS. */
function rdpHost(protocol: number, certificate = newCertificate(), port = 0) {
  return listen(createServer((socket) => {
    socket.on("error", () => {});
    socket.once("data", () => {
      const answer = Buffer.from("030000130ed000001234000200080000000000", "hex");
      answer.writeUInt32LE(protocol, 15);
      socket.write(answer);
      new TLSSocket(socket, { isServer: true, ...certificate }).on("error", () => {});
    });
  }), port);
}

/** Does what guacd does until the picture starts, and keeps what it was told. */
async function guacdService() {
  const told = new Map<string, string[]>();
  const host = await listen(createServer((socket) => {
    const reader = new InstructionReader();
    socket.setEncoding("utf8").on("error", () => {}).on("data", (text) => {
      for (const { opcode, args } of reader.push(String(text))) {
        told.set(opcode, args);
        if (opcode === "select") socket.write(encode("args", "VERSION_1_5_0", "hostname", "username", "domain", "password", "ignore-cert", "cert-fingerprints", "drive-path"));
        if (opcode === "connect") socket.write(encode("ready", "$id-of-guacd") + encode("size", 0, 800, 600));
      }
    });
  }));
  return { ...host, told };
}

/** Opens one session through the gateway, and collects what the browser and the log get. */
async function open(port: number, guacdPort: number, username = "demo") {
  const logs: string[] = [];
  let received = "";
  const server = new WebSocketServer({ port: 0, host: "127.0.0.1" });
  server.on("connection", (ws) => void startRdp(ws, {
    owner: { tenantId: "t1", userId: "me" },
    screen: { width: 800, height: 600 },
    target: { id: "W", type: "rdp", host: "127.0.0.1", port, username, password: PASSWORD, oldAlgorithms: false },
  }, { address: "127.0.0.1", guacd: { host: "127.0.0.1", port: guacdPort }, store: fileStore(drives) }, (text) => logs.push(text)));
  await once(server, "listening");
  const ws = new WebSocket(`ws://127.0.0.1:${(server.address() as AddressInfo).port}`);
  ws.on("message", (data: Buffer) => { received += data.toString(); });
  const until = async (ready: () => boolean): Promise<void> => {
    const end = Date.now() + 5000;
    while (!ready()) {
      if (Date.now() > end) assert.fail(`Too slow. Received: ${received}. Log: ${logs.join("; ")}`);
      await new Promise((done) => setTimeout(done, 5));
    }
  };
  return {
    logs, ws, until, received: () => received,
    stop: async () => { if (ws.readyState !== ws.CLOSED) { ws.close(); await once(ws, "close"); } server.close(); },
  };
}

test("the reader takes instructions in any pieces, and refuses what is none", () => {
  const reader = new InstructionReader();
  const text = encode("key", "a😀,;", 1);
  assert.deepEqual([...text].flatMap((part) => reader.push(part)).map(({ opcode, args }) => [opcode, ...args]), [["key", "a😀,;", "1"]]);
  assert.throws(() => new InstructionReader().push("x.key;"), /length/);
  assert.throws(() => new InstructionReader().push("3.keyboard;"), /terminator/);
});

test("guacd gets the password and only the checked certificate, the browser and the log get neither", async () => {
  const host = await rdpHost(NLA);
  const guacd = await guacdService();
  const session = await open(host.port, guacd.port, "CORP\\demo");
  await session.until(() => session.received().includes("4.size"));
  const [, hostname, username, domain, password, ignore, fingerprint, drive] = guacd.told.get("connect")!;
  assert.deepEqual([hostname, username, domain, password, ignore], ["127.0.0.1", "demo", "CORP", PASSWORD, "false"]);
  assert.match(fingerprint!, /^sha256:([0-9A-F]{2}:){31}[0-9A-F]{2}$/);
  // The drive is the folder of the person, with their two places.
  assert.equal(drive, join(drives, "t1", "me"));
  assert.deepEqual(readdirSync(drive!).sort(), ["Persistent", "Temporary"]);
  // The id of guacd stays here.
  assert.ok(!session.received().includes("id-of-guacd"));
  assert.ok(!(session.received() + session.logs.join()).includes(PASSWORD));
  await session.stop();
  await guacd.stop();
  await host.stop();
});

test("a changed certificate is refused before guacd gets anything", async () => {
  const first = await rdpHost(TLS);
  const guacd = await guacdService();
  const known = await open(first.port, guacd.port);
  await known.until(() => known.received().includes("4.size"));
  await known.stop();
  await first.stop();
  guacd.told.clear();

  const second = await rdpHost(TLS, newCertificate(), first.port);
  const session = await open(second.port, guacd.port);
  await once(session.ws, "close");
  assert.match(session.received(), /The certificate changed, so the connection is refused/);
  assert.equal(guacd.told.size, 0);
  await session.stop();
  await guacd.stop();
  await second.stop();
});

test("a host that cannot prove who it is, or is no RDP host, is named", async () => {
  const plain = await rdpHost(NONE);
  await assert.rejects(askRdpServer("127.0.0.1", plain.port), /offers no TLS and no NLA/);
  await plain.stop();
  const other = await listen(createServer((socket) => socket.end("SSH-2.0-x\r\n")));
  await assert.rejects(askRdpServer("127.0.0.1", other.port), /does not speak RDP/);
  await other.stop();
  await assert.rejects(askRdpServer("127.0.0.1", other.port), /is closed/);
});
