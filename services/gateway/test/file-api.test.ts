import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { once } from "node:events";
import { mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { createServer } from "node:http";
import type { AddressInfo } from "node:net";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { after, test } from "node:test";
import { fileApi } from "../src/file-api.ts";
import { fileStore } from "../src/files.ts";
import { ScpError } from "../src/scp.ts";
import type { Grant } from "../src/session.ts";

const ORIGIN = "https://jump.example.com";
const root = mkdtempSync(join(tmpdir(), "file-api-"));
const logs: string[] = [];
const owner = (userId: string) => ({ tenantId: "t1", userId });
const grants: Record<string, Grant> = {
  me: { owner: owner("me") },
  other: { owner: owner("other") },
  session: { owner: owner("me"), screen: { width: 1, height: 1 }, target: { id: "T", type: "ssh", host: "h", port: 22, username: "u", password: "secret", oldAlgorithms: false } },
};
const fail = async () => { throw new ScpError("No space left"); };
const sessions = new Map([["s1", { owner: owner("me"), host: "h:22", list: fail, fetch: fail, send: fail }]]);
const server = createServer(fileApi({ store: fileStore(root, { file: 100, place: 150 }), redeem: async (ticket) => grants[ticket], origins: new Set([ORIGIN]), sessions, log: (text) => logs.push(text) }));
server.listen(0, "127.0.0.1");
await once(server, "listening");
after(() => { server.close(); rmSync(root, { recursive: true }); });

async function send(method: string, query: string, { ticket = "me", origin = ORIGIN as string | null, body }: { ticket?: string; origin?: string | null; body?: string } = {}) {
  const url = `http://127.0.0.1:${(server.address() as AddressInfo).port}/gateway/files?${query}&ticket=${ticket}`;
  const response = await fetch(url, { method, headers: origin ? { Origin: origin } : {}, ...(body !== undefined && { body }) });
  const text = await response.text();
  const isJson = response.headers.get("content-type") === "application/json";
  return { status: response.status, headers: response.headers, text, ...(isJson ? (JSON.parse(text) as { data?: { files?: { name: string }[] }; error?: string }) : {}) };
}
const names = async (place: string, ticket = "me") => (await send("GET", `place=${place}`, { ticket })).data?.files?.map((file) => file.name);

test("adds, lists, saves, keeps and removes", async () => {
  assert.equal((await send("PUT", "place=temporary&name=a%20%C3%A9.txt", { body: "hello" })).status, 200);
  assert.deepEqual(await names("temporary"), ["a é.txt"]);
  const saved = await send("GET", "place=temporary&name=a%20%C3%A9.txt&download", { origin: null });
  assert.equal(saved.text, "hello");
  assert.equal(saved.headers.get("content-disposition"), "attachment; filename*=UTF-8''a%20%C3%A9.txt");
  assert.equal((await send("POST", "place=temporary&name=a%20%C3%A9.txt&keep")).status, 200);
  assert.deepEqual(await names("persistent"), ["a é.txt"]);
  assert.equal((await send("DELETE", "place=persistent&name=a%20%C3%A9.txt")).status, 200);
  assert.deepEqual(await names("persistent"), []);
  assert.ok(logs.some((line) => line.includes('"a é.txt": 5 bytes, temporary files of user me')));
});

test("shows a person only the own files", async () => {
  await send("PUT", "place=persistent&name=mine", { body: "x" });
  assert.deepEqual(await names("persistent", "other"), []);
  assert.equal((await send("GET", "place=persistent&name=mine", { ticket: "other" })).status, 404);
});

test("refuses other pages, other tickets, other names and too much", async () => {
  assert.equal((await send("PUT", "place=temporary&name=x", { origin: "https://evil.example.com", body: "x" })).status, 403);
  assert.equal((await send("DELETE", "place=persistent&name=mine", { origin: null })).status, 403);
  for (const ticket of ["session", "none"]) assert.equal((await send("GET", "place=temporary", { ticket })).status, 403);
  assert.equal((await send("PUT", "place=temporary&name=..%2Fx", { body: "x" })).status, 400);
  assert.equal((await send("GET", "place=..")).status, 404);
  const large = await send("PUT", "place=temporary&name=large", { body: "x".repeat(101) });
  assert.equal(large.status, 413);
  assert.match(large.error ?? "", /at most/);
  assert.ok(!logs.join("\n").includes("secret") && !logs.join("\n").includes("ticket="));
});

test("copies only over an own open session, and gives the reason of the host", async () => {
  await send("PUT", "place=temporary&name=f", { body: "x" });
  const copy = "session=s1&send&place=temporary&name=f&path=";
  assert.equal((await send("POST", copy, { ticket: "other" })).status, 404);
  assert.equal((await send("POST", "session=none&fetch&place=temporary&path=x")).status, 404);
  assert.equal((await send("GET", "session=s1&path=", { ticket: "other" })).status, 404);
  const failed = await send("POST", copy);
  assert.deepEqual([failed.status, failed.error], [422, "No space left"]);
  assert.equal((await send("POST", "session=s1&fetch&place=temporary&path=..")).status, 400);
});

test("saves a folder to the computer as a zip that opens", async () => {
  await send("PUT", "place=temporary&name=site%2Fcss%2Fa.css", { body: "body{}" });
  await send("PUT", "place=temporary&name=site%2Findex.html", { body: "<p>" });
  assert.deepEqual((await send("GET", "place=temporary&dir=site")).data?.files?.map((file) => file.name), ["css", "index.html"]);
  const url = `http://127.0.0.1:${(server.address() as AddressInfo).port}/gateway/files?place=temporary&name=site&download&ticket=me`;
  const response = await fetch(url);
  assert.equal(response.headers.get("content-disposition"), "attachment; filename*=UTF-8''site.zip");
  const zip = join(root, "site.zip");
  writeFileSync(zip, Buffer.from(await response.arrayBuffer()));
  const unzip = (...words: string[]) => execFileSync("python3", ["-I", "-c", "import sys,zipfile; z=zipfile.ZipFile(sys.argv[1]); assert z.testzip() is None; print('|'.join(z.namelist()+[z.read('site/css/a.css').decode()]))", ...words], { encoding: "utf8" }).trim();
  assert.equal(unzip(zip), "site/index.html|site/css/a.css|body{}");
});
