import assert from "node:assert/strict";
import { test } from "node:test";
import { createAudit, type AuditEvent } from "../src/audit.ts";

const record = () => {
  const events: [AuditEvent, string][] = [];
  return { events, audit: createAudit((event, reason) => events.push([event, reason])) };
};

test("a session is told once when it starts and once when it ends, with the first reason", () => {
  const { events, audit } = record();
  audit.connected();
  audit.connected();
  audit.closed("The session ended.");
  audit.closed("the browser left");
  assert.deepEqual(events, [["connected", ""], ["ended", "The session ended."]]);
});

test("one that closes before it is connected has failed", () => {
  const { events, audit } = record();
  audit.closed("Port 22 of this host is closed.");
  audit.connected();
  assert.deepEqual(events, [["failed", "Port 22 of this host is closed."]]);
});
