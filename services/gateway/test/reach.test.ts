import assert from "node:assert/strict";
import { test } from "node:test";
import { reacher } from "../src/reach.ts";

const target = (id: string, port: number) => ({ id, host: "10.0.0.1", port });

test("an answer holds for two minutes, for everyone", async () => {
  let time = 0;
  const checked: number[] = [];
  const reach = reacher(async (_host, port) => (checked.push(port), port === 22), () => time);
  assert.deepEqual(await reach([target("a", 22), target("b", 23), target("c", 22)]), { up: { a: true, b: false, c: true }, pending: 0 });
  time = 119_000;
  await reach([target("a", 22)]);
  assert.deepEqual(checked, [22, 23]);
  time = 121_000;
  assert.deepEqual((await reach([target("a", 22)])).up, { a: true });
  assert.deepEqual(checked, [22, 23, 22]);
});

test("only a few checks run at a time, and what is not done yet comes later", async () => {
  const open: (() => void)[] = [];
  const reach = reacher(() => new Promise((done) => open.push(() => done(true))));
  const targets = Array.from({ length: 20 }, (_, i) => target(String(i), i + 1));
  assert.equal((await reach(targets, 10)).pending, 20);
  assert.equal(open.length, 8);
  while (open.length) {
    open.shift()!();
    await new Promise((done) => setImmediate(done));
  }
  assert.equal((await reach(targets, 10)).pending, 0);
});
