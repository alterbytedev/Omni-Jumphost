import assert from "node:assert/strict";
import { once } from "node:events";
import { mkdtempSync, readFileSync, rmSync } from "node:fs";
import type { AddressInfo } from "node:net";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { after, test } from "node:test";
import ssh2, { type Algorithms, type AuthContext } from "ssh2";
import { WebSocket, WebSocketServer } from "ws";

const folder = mkdtempSync(join(tmpdir(), "gateway-"));
process.env.HOST_KEYS_FILE = join(folder, "keys.json");
const { startSsh } = await import("../src/ssh.ts");
after(() => rmSync(folder, { recursive: true }));

const PASSWORD = "pässword €";
const newKey = (): string => ssh2.utils.generateKeyPairSync("ed25519").private;
const rsaKey = ssh2.utils.generateKeyPairSync("rsa", { bits: 2048 }).private;

type Host = { key?: string; algorithms?: Algorithms; port?: number; signIn?: (context: AuthContext) => void };

const withPassword = (context: AuthContext): void => {
  if (context.method === "password" && context.password === PASSWORD) context.accept();
  else context.reject(["password"]);
};

/** An SSH server that prints the size of the terminal, and then repeats what is typed. */
async function startHost({ key = newKey(), algorithms, port = 0, signIn = withPassword }: Host) {
  const server = new ssh2.Server({ hostKeys: [key], ...(algorithms && { algorithms }) }, (client) => {
    client.on("error", () => {});
    client.on("authentication", signIn);
    client.on("session", (accept) => {
      const session = accept();
      session.on("pty", (yes) => yes?.());
      session.on("window-change", (yes, _no, { cols, rows }) => { yes?.(); channel?.write(`[${cols}x${rows}]`); });
      let channel: ssh2.ServerChannel | undefined;
      session.on("shell", (yes) => { channel = yes(); channel.write("$ "); channel.pipe(channel); });
    });
  });
  server.listen(port, "127.0.0.1");
  await once(server, "listening");
  return { port: (server.address() as AddressInfo).port, stop: () => new Promise<void>((done) => server.close(() => done())) };
}

/** Opens one session through the gateway, and collects what the browser and the log get. */
async function open(port: number, { password = PASSWORD, oldAlgorithms = false, privateKey = "", passphrase = "" } = {}) {
  const logs: string[] = [];
  const messages: { type: string; reason?: string; old?: string[] }[] = [];
  let screen = "";
  const steps: string[] = [];
  const sockets = new WebSocketServer({ port: 0, host: "127.0.0.1" });
  sockets.on("connection", (ws) => startSsh(ws, { id: "T", type: "ssh", host: "127.0.0.1", port, username: "demo", password, privateKey, passphrase, oldAlgorithms }, "127.0.0.1", (text) => logs.push(text)));
  await once(sockets, "listening");
  const ws = new WebSocket(`ws://127.0.0.1:${(sockets.address() as AddressInfo).port}`);
  ws.on("message", (data: Buffer, isBinary) => {
    if (isBinary) screen += data.toString();
    else {
      const message = JSON.parse(data.toString()) as (typeof messages)[number] & { done?: string };
      if (message.type === "step") steps.push(message.done!);
      else messages.push(message);
    }
  });
  const until = async (ready: () => boolean): Promise<void> => {
    const end = Date.now() + 5000;
    while (!ready()) {
      if (Date.now() > end) assert.fail(`Too slow. Screen: ${screen}. Messages: ${JSON.stringify(messages)}. Log: ${logs.join("; ")}`);
      await new Promise((done) => setTimeout(done, 5));
    }
  };
  await until(() => messages.length > 0);
  return {
    first: messages[0]!, steps, logs, ws, until, screen: () => screen,
    stop: async () => { if (ws.readyState !== ws.CLOSED) { ws.close(); await once(ws, "close"); } sockets.close(); },
  };
}

/** The first message to the browser for this host. */
async function firstMessage(host: Host, options?: Parameters<typeof open>[1]) {
  const { port, stop } = await startHost(host);
  const session = await open(port, options);
  await session.stop();
  await stop();
  return { ...session.first, logs: session.logs.join("\n") };
}

test("keys, the screen and the size go through, and the password is not in the log", async () => {
  const { port, stop } = await startHost({});
  const session = await open(port);
  assert.equal(session.first.type, "ready");
  assert.deepEqual(session.steps, ["name", "port", "identity"]);
  session.ws.send(JSON.stringify({ type: "resize", cols: 132, rows: 43 }));
  session.ws.send(Buffer.from("héllo"));
  await session.until(() => session.screen().includes("[132x43]") && session.screen().includes("héllo"));
  await session.stop();
  await stop();
  assert.ok(!session.logs.join("\n").includes(PASSWORD));
});

test("a host that asks for the password as a question gets it once, and other questions do not", async () => {
  const ask = (prompt: string, echo: boolean) => (context: AuthContext) => {
    if (context.method !== "keyboard-interactive") return context.reject(["keyboard-interactive"]);
    context.prompt([{ prompt, echo }], (answers) => (answers[0] === PASSWORD ? context.accept() : context.reject(["keyboard-interactive"])));
  };
  assert.equal((await firstMessage({ signIn: ask("Password: ", false) })).type, "ready");
  assert.match((await firstMessage({ signIn: ask("Your name: ", true) })).reason!, /did not accept the username or password/);
});

test("a wrong password is tried once and named", async () => {
  let tries = 0;
  const signIn = (context: AuthContext): void => {
    if (context.method !== "none") tries++;
    context.reject(["password", "keyboard-interactive"]);
  };
  assert.match((await firstMessage({ signIn }, { password: "wrong" })).reason!, /did not accept the username or password/);
  assert.equal(tries, 1);
  assert.match((await firstMessage({ signIn: (context) => context.reject(["publickey"]) })).reason!, /does not accept a password, only: publickey/);
});

test("the part of the handshake that does not fit is named, with what the host has", async () => {
  const kex = { algorithms: { kex: ["diffie-hellman-group14-sha1"] } } satisfies Host;
  assert.match((await firstMessage(kex)).reason!, /^No common key exchange\. The host only has: diffie-hellman-group14-sha1\. .*An admin can allow old algorithms/);
  assert.match((await firstMessage({ key: rsaKey, algorithms: { serverHostKey: ["ssh-rsa"] } })).reason!, /^No common host key type\. The host only has: ssh-rsa\./);
  assert.match((await firstMessage({ algorithms: { cipher: ["aes128-cbc"] } })).reason!, /^No common cipher\. The host only has: aes128-cbc\./);
  const mac = { algorithms: { cipher: ["aes128-ctr"], hmac: ["hmac-sha2-256-96" as "hmac-sha2-256"] } } satisfies Host;
  assert.match((await firstMessage(mac, { oldAlgorithms: true })).reason!, /^No common MAC\. The host only has: hmac-sha2-256-96\.$/);
});

test("old algorithms work when they are allowed, and the browser is told which ones", async () => {
  const host = { key: rsaKey, algorithms: { kex: ["diffie-hellman-group1-sha1"], serverHostKey: ["ssh-rsa"], cipher: ["3des-cbc"], hmac: ["hmac-md5"] } } satisfies Host;
  const { type, old } = await firstMessage(host, { oldAlgorithms: true });
  assert.equal(type, "ready");
  assert.deepEqual(old, ["diffie-hellman-group1-sha1", "ssh-rsa", "3des-cbc", "hmac-md5"]);
  // Allowed is not the same as used.
  assert.deepEqual((await firstMessage({}, { oldAlgorithms: true })).old, []);
});

test("a changed host key is refused before the password is sent, and stays refused", async () => {
  const first = await startHost({});
  const session = await open(first.port);
  assert.match(session.logs.join("\n"), /new host key ssh-ed25519 SHA256:/);
  await session.stop();
  await first.stop();
  // The refused key is noted beside the saved one, which stays.
  const trusted = () => Object.values(JSON.parse(readFileSync(process.env.HOST_KEYS_FILE!, "utf8")) as Record<string, { key: string }>).map(({ key }) => key);
  const saved = trusted();

  let asked = false;
  const signIn = (context: AuthContext): void => { asked = true; context.accept(); };
  for (let i = 0; i < 2; i++) {
    const { reason } = await firstMessage({ port: first.port, signIn });
    assert.match(reason!, /The host key changed, so the connection is refused\. Saved: ssh-ed25519 SHA256:\S+\. Now: ssh-ed25519 SHA256:/);
  }
  assert.equal(asked, false);
  assert.deepEqual(trusted(), saved);
});

test("a closed port is named", async () => {
  const { port, stop } = await startHost({});
  await stop();
  const session = await open(port);
  assert.equal(session.first.reason, `Port ${port} of this host is closed.`);
  await session.stop();
});

test("a message that is no JSON ends the session", async () => {
  const { port, stop } = await startHost({});
  const session = await open(port);
  session.ws.send("{oops");
  await once(session.ws, "close");
  assert.match(session.logs.at(-1)!, /not a message/);
  await session.stop();
  await stop();
});

test("a private key signs in, also one with a passphrase, and a refused one is not followed by the password", async () => {
  const plain = ssh2.utils.generateKeyPairSync("ed25519");
  const locked = ssh2.utils.generateKeyPairSync("ed25519", { passphrase: "open sesame", cipher: "aes256-cbc", rounds: 4 });
  const allow = (...keys: { public: string }[]) => (tried: string[]) => (context: AuthContext) => {
    if (context.method !== "none") tried.push(context.method);
    const known = keys.map((key) => ssh2.utils.parseKey(key.public) as ssh2.ParsedKey);
    if (context.method === "publickey" && known.some((key) => context.key.data.equals(key.getPublicSSH()))) context.accept();
    else context.reject(["publickey", "password"]);
  };
  const tried: string[] = [];
  const signIn = allow(plain, locked)(tried);
  assert.equal((await firstMessage({ signIn }, { privateKey: plain.private })).type, "ready");
  assert.equal((await firstMessage({ signIn }, { privateKey: locked.private, passphrase: "open sesame" })).type, "ready");
  assert.match((await firstMessage({ signIn }, { privateKey: locked.private, passphrase: "wrong" })).reason!, /private key cannot be read/);

  tried.length = 0;
  const refused = await firstMessage({ signIn: allow()(tried) }, { privateKey: plain.private });
  assert.match(refused.reason!, /did not accept the username or private key/);
  assert.ok(!tried.includes("password"));
  assert.ok(!refused.logs.includes("PRIVATE KEY"));
});
