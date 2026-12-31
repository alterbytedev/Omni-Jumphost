import assert from "node:assert/strict";
import { test } from "node:test";
import { endExpired, endRunning, IDLE_REASON, listRunning, TOO_LONG_REASON, track } from "../src/live.ts";
import type { Session } from "../src/session.ts";

const session = (tenantId: string, limits?: Session["limits"]): Session => ({
  owner: { tenantId, userId: "u" }, screen: { width: 800, height: 600 }, limits,
  target: { id: "h", type: "ssh", host: "10.0.0.1", port: 22, username: "ops", password: "secret", oldAlgorithms: false },
});
const MINUTE = 60_000;

test("a tenant sees and ends only its own, and never a login", () => {
  const reasons: string[] = [];
  const tracked = track(session("a"), (reason) => reasons.push(reason));
  const [one] = listRunning("a");
  assert.equal(listRunning("b").length, 0);
  assert.doesNotMatch(JSON.stringify(one), /secret|ops|10\.0\.0\.1/);
  assert.equal(endRunning("b", one!.id, "no"), false);
  assert.equal(endRunning("a", one!.id, "bye"), true);
  assert.equal(endRunning("a", one!.id, "bye"), false);
  assert.deepEqual(reasons, ["bye"]);
  tracked.gone();
});

test("the limits end an idle or a long session, not an always-on one", () => {
  const reasons: string[] = [];
  const limits = { idleMinutes: 10, maxMinutes: 60 };
  const idle = track(session("a", limits), (reason) => reasons.push(reason));
  endExpired(Date.now() + 9 * MINUTE);
  assert.equal(reasons.length, 0);
  endExpired(Date.now() + 11 * MINUTE);
  assert.deepEqual(reasons, [IDLE_REASON]);
  track(session("a", limits), (reason) => reasons.push(reason));
  endExpired(Date.now() + 61 * MINUTE);
  assert.deepEqual(reasons, [IDLE_REASON, TOO_LONG_REASON]);
  const kept = track(session("a", limits), (reason) => reasons.push(reason), () => true);
  const unlimited = track(session("a", { idleMinutes: 0, maxMinutes: 0 }), (reason) => reasons.push(reason));
  endExpired(Date.now() + 600 * MINUTE);
  assert.equal(reasons.length, 2);
  kept.gone();
  unlimited.gone();
  idle.gone();
});
