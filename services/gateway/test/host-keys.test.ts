import assert from "node:assert/strict";
import { mkdtempSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { test } from "node:test";

process.env.HOST_KEYS_FILE = join(mkdtempSync(join(tmpdir(), "keys-")), "host-keys.json");
const { readHostKey, refuseHostKey, saveHostKey, trustHostKey } = await import("../src/host-keys.ts");

const key = (text: string) => ({ type: "ssh-ed25519", key: text, fingerprint: `SHA256:${text}` });

test("a changed key is refused, kept, and accepted only after it is trusted by its fingerprint", () => {
  assert.equal(readHostKey("10.0.0.1:22"), null);
  saveHostKey("10.0.0.1:22", key("old"));
  assert.match(refuseHostKey("10.0.0.1:22", key("new")) ?? "", /changed/);
  assert.equal(readHostKey("10.0.0.1:22")?.fingerprint, "SHA256:old");
  assert.equal(readHostKey("10.0.0.1:22")?.changed?.fingerprint, "SHA256:new");

  assert.equal(trustHostKey("10.0.0.1:22", "SHA256:other"), false);
  assert.equal(trustHostKey("10.0.0.1:22", "SHA256:new"), true);
  assert.equal(refuseHostKey("10.0.0.1:22", key("new")), undefined);
  assert.equal(readHostKey("10.0.0.1:22")?.changed, undefined);
});
