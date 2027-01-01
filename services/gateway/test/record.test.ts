import assert from "node:assert/strict";
import { test } from "node:test";
import { createRecorder, type RecordedEvent } from "../src/record.ts";

const record = () => {
  const events: RecordedEvent[] = [];
  const recorder = createRecorder(async (part) => { events.push(...part.events); }, () => {});
  recorder.start();
  return { recorder, of: async (kind: string) => { await recorder.end(); return events.filter((event) => event[1] === kind).map((event) => event[2]).join(""); } };
};

test("keeps what is printed and typed, also a letter that arrives in two halves", async () => {
  const { recorder, of } = record();
  const euro = Buffer.from("€");
  recorder.output(euro.subarray(0, 1));
  recorder.output(euro.subarray(1));
  recorder.input(Buffer.from("uptime\r"));
  assert.equal(await of("o"), "€");
  assert.equal(await of("i"), "uptime\r");
});

test("leaves out what is typed after a question for a password, up to Enter", async () => {
  const { recorder, of } = record();
  recorder.output(Buffer.from("[sudo] password for ops: "));
  for (const key of "s3cret\rls\r") recorder.input(Buffer.from(key));
  const typed = await of("i");
  assert.equal(typed, "[hidden]\rls\r");
});

test("a session that never connects leaves no recording", async () => {
  let parts = 0;
  const recorder = createRecorder(async () => { parts++; }, () => {});
  recorder.size(80, 24);
  recorder.output(Buffer.alloc(64 * 1024, "x"));
  await recorder.end();
  assert.equal(parts, 0);
  recorder.start();
  await recorder.end();
  assert.equal(parts, 1);
});
