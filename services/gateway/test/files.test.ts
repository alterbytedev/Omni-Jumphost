import assert from "node:assert/strict";
import { mkdtempSync, readdirSync, rmSync, symlinkSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { Readable } from "node:stream";
import { after, test } from "node:test";
import { fileStore, TEMPORARY_MS } from "../src/files.ts";

const root = mkdtempSync(join(tmpdir(), "files-"));
after(() => rmSync(root, { recursive: true }));

const store = fileStore(root, { file: 10, place: 15 });
const me = { tenantId: "t1", userId: "me" };
const other = { tenantId: "t1", userId: "other" };
const add = (name: string, text: string, place: "temporary" | "persistent" = "temporary", owner = me) =>
  store.add(owner, place, name, Readable.from([Buffer.from(text)]), Buffer.byteLength(text));
const names = async (place: "temporary" | "persistent" = "temporary", owner = me) => (await store.list(owner, place)).map((file) => file.name);
const text = async (name: string) => {
  const { stream } = await store.open(me, "temporary", name);
  return Buffer.concat(await stream.toArray()).toString();
};

test("adds, reads, replaces, keeps and removes a file of one person", async () => {
  await add("a é.txt", "one");
  await add("a é.txt", "two");
  assert.equal(await text("a é.txt"), "two");
  assert.deepEqual(await names(), ["a é.txt"]);
  assert.deepEqual(await names("temporary", other), []);
  await assert.rejects(store.open(other, "temporary", "a é.txt"), /not there/);
  await store.keep(me, "a é.txt");
  assert.deepEqual([await names(), await names("persistent")], [[], ["a é.txt"]]);
  await store.remove(me, "persistent", "a é.txt");
  assert.deepEqual(await names("persistent"), []);
});

test("refuses a name or an owner that leads elsewhere", async () => {
  for (const name of ["", ".", "..", "../x", "a/../b", "a//b", "a\\b", "a\nb", ".jh-x", "é".repeat(128)]) await assert.rejects(add(name, "x"), /cannot be used/, name);
  await assert.rejects(store.list({ tenantId: "..", userId: "me" }, "temporary"), /cannot be opened/);
  symlinkSync("/etc/passwd", join(root, "t1", "me", "Temporary", "link"));
  assert.deepEqual(await names(), []);
  await assert.rejects(store.open(me, "temporary", "link"), /not there/);
  rmSync(join(root, "t1", "me", "Temporary", "link"));
});

test("holds the limits, also for two uploads at once", async () => {
  await assert.rejects(add("big", "x".repeat(11)), /at most/);
  const both = await Promise.allSettled([add("one", "x".repeat(8), "persistent"), add("two", "x".repeat(8), "persistent")]);
  assert.deepEqual(both.map((done) => done.status).sort(), ["fulfilled", "rejected"]);
  await add("small", "x".repeat(8));
  await assert.rejects(store.keep(me, "small"), /persistent files are full/);
  await store.remove(me, "temporary", "small");
});

test("leaves nothing of a file that did not arrive whole", async () => {
  for (const size of [2, 5]) await assert.rejects(store.add(me, "temporary", "half", Readable.from([Buffer.from("abc")]), size), /file/);
  assert.deepEqual(readdirSync(join(root, "t1", "me", "Temporary")), []);
});

test("removes temporary files after a day, never persistent ones", async () => {
  await add("old", "x");
  await add("forever", "x", "persistent", other);
  writeFileSync(join(root, "t1", "me", "Persistent", ".jh-left"), "x");
  await store.clean(Date.now() + TEMPORARY_MS - 60_000);
  assert.deepEqual(await names(), ["old"]);
  await store.clean(Date.now() + TEMPORARY_MS + 60_000);
  assert.deepEqual(await names(), []);
  assert.deepEqual(await names("persistent", other), ["forever"]);
  assert.ok(!readdirSync(join(root, "t1", "me", "Persistent")).includes(".jh-left"));
});

test("holds folders: makes, lists, keeps and removes them, and no link leads out", async () => {
  await add("logs/2026/x", "1");
  assert.deepEqual((await store.list(me, "temporary")).map(({ name, isFolder }) => [name, isFolder]).filter(([name]) => name === "logs"), [["logs", true]]);
  assert.deepEqual((await store.list(me, "temporary", "logs/2026")).map(({ name }) => name), ["x"]);
  assert.deepEqual((await store.tree(me, "temporary", "logs")).map(({ path }) => path), ["logs", "logs/2026", "logs/2026/x"]);
  symlinkSync("/etc", join(root, "t1", "me", "Temporary", "out"));
  for (const path of ["out", "out/passwd", "../Persistent"]) await assert.rejects(store.tree(me, "temporary", path), /not there|cannot be used/, path);
  await assert.rejects(add("out/new", "x"), /not a folder/);
  await assert.rejects(store.remove(me, "temporary", ""), /Choose/);
  await store.keep(me, "logs");
  assert.deepEqual((await store.list(me, "persistent", "logs/2026")).map(({ name }) => name), ["x"]);
  await store.remove(me, "persistent", "logs");
  rmSync(join(root, "t1", "me", "Temporary", "out"));
});

test("removes a temporary folder after a day, with what is in it", async () => {
  await add("deep/in/x", "1");
  await store.clean(Date.now() + TEMPORARY_MS + 60_000);
  assert.deepEqual(readdirSync(join(root, "t1", "me", "Temporary")), []);
});
