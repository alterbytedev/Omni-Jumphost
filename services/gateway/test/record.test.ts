import assert from "node:assert/strict";
import { test } from "node:test";
import { createRecorder, type RecordedEvent } from "../src/record.ts";

const record = () => {
  const events: RecordedEvent[] = [];
  const recorder = createRecorder(async (part) => { events.push(...part.events); }, () => {});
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
