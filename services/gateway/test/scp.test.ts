import assert from "node:assert/strict";
import { once } from "node:events";
import type { AddressInfo } from "node:net";
import { Readable } from "node:stream";
import { after, test } from "node:test";
import ssh2 from "ssh2";
import { checkName } from "../src/files.ts";
import { fetch, NoChannelError, send, shellPath } from "../src/scp.ts";

/** An SSH server with just enough of the SCP of a host, which keeps the files in memory. */
const files = new Map<string, Buffer>([["/etc/config", Buffer.from("hostname sw1\n")]]);
const commands: string[] = [];
const server = new ssh2.Server({ hostKeys: [ssh2.utils.generateKeyPairSync("ed25519").private] }, (client) => {
  client.on("error", () => {});
  client.on("authentication", (context) => context.accept());
  client.on("session", (accept) => accept().on("exec", (yes, no, { command }) => {
    commands.push(command);
    if (command.includes("closed")) return no?.();
    const channel = yes();
    const [, way, path = ""] = /^scp (?:-r )?-(t|f) (.*)$/.exec(command) ?? [];
    const end = () => { channel.exit(0); channel.end(); };
    if (path.includes("nothing")) { channel.stderr.write("sh: scp: not found\n"); return end(); }
    let got = Buffer.alloc(0);
    const tree = path === "/tree" ? ["D0755 0 other", "D0755 0 sub", "C0644 1 a", "x\0", "E", "C0644 1 b", "y\0", "E"]
      : path === "/evil" ? ["D0755 0 x", "C0644 1 ..", "z\0", "E"] : undefined;
    if (way === "f" && tree) {
      let next = -1;
      channel.on("data", () => {
        // The first answer starts it, and each line or content after it waits for its own.
        if (++next >= tree.length) return end();
        const part = tree[next]!;
        channel.write(part.endsWith("\0") ? part : `${part}\n`);
      });
    } else if (way === "f") {
      const content = files.get(path);
      let step = 0;
      channel.on("data", () => {
        step++;
        if (!content) { channel.write(`\u0001scp: ${path}: No such file\n`); end(); }
        else if (step === 1) channel.write(`C0644 ${content.length} other-name\n`);
        else if (step === 2) { channel.write(content); channel.write("\0"); }
        else end();
      });
    } else {
      let size: number | undefined;
      channel.write("\0");
      channel.on("data", (data: Buffer) => {
        got = Buffer.concat([got, data]);
        if (size === undefined) {
          const line = got.indexOf(10);
          if (line === -1) return;
          if (path === "/full") { channel.write("\u0001scp: No space left\n"); return end(); }
          size = Number(got.toString("utf8", 0, line).split(" ")[1]);
          got = got.subarray(line + 1);
          channel.write("\0");
        }
        if (got.length > size) { files.set(path, got.subarray(0, size)); channel.write("\0"); end(); }
      });
    }
  }));
});
server.listen(0, "127.0.0.1");
await once(server, "listening");

const client = new ssh2.Client();
client.connect({ host: "127.0.0.1", port: (server.address() as AddressInfo).port, username: "u", password: "p" });
await once(client, "ready");
after(() => { client.end(); server.close(); });

const read = async (path: string) => {
  const parts: Buffer[] = [];
  await fetch(client, path, "top", checkName, {
    folder: async () => {},
    file: async (_to, size, content) => {
      for await (const part of content) parts.push(part);
      assert.equal(Buffer.concat(parts).length, size);
    },
  });
  return Buffer.concat(parts);
};
const file = (name: string, content: Buffer) => ({ kind: "file" as const, name, size: content.length, open: async () => Readable.from([content]) });

test("sends a large file and fetches it again", async () => {
  const content = Buffer.alloc(3 * 1024 * 1024, "abc");
  await send(client, "/tmp/big", [file("big.bin", content)]);
  assert.ok((await read("/tmp/big")).equals(content));
  assert.equal((await read("/etc/config")).toString(), "hostname sw1\n");
});

test("gives the reason of the host", async () => {
  await assert.rejects(send(client, "/full", [file("x", Buffer.from("x"))]), /No space left/);
  await assert.rejects(read("/none"), /No such file/);
  await assert.rejects(read("/nothing"), /scp: not found/);
  await assert.rejects(read("/closed"), NoChannelError);
});

test("takes a folder of the host apart, and no name that leads elsewhere", async () => {
  const got: string[] = [];
  const sink = {
    folder: async (to: string) => void got.push(`${to}/`),
    file: async (to: string, _size: number, content: AsyncIterable<Buffer>) => { for await (const _ of content); got.push(to); },
  };
  await fetch(client, "/tree", "tree", checkName, sink);
  assert.deepEqual(got, ["tree/", "tree/sub/", "tree/sub/a", "tree/b"]);
  await assert.rejects(fetch(client, "/evil", "evil", checkName, sink), /cannot be used/);
});

test("quotes only what a shell would read", () => {
  assert.equal(shellPath("flash:/image.bin"), "flash:/image.bin");
  assert.equal(shellPath(""), ".");
  assert.equal(shellPath("-r"), "./-r");
  assert.equal(shellPath("/tmp/a b'$(id);*"), `'/tmp/a b'\\''$(id);*'`);
  assert.throws(() => shellPath("a\nb"), /cannot be used/);
});
