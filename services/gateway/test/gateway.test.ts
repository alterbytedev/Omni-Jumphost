import assert from "node:assert/strict";
import { randomBytes } from "node:crypto";
import { createRequire } from "node:module";
import { test } from "node:test";
import { encryptToken } from "../src/lite-relay.ts";
import { encode, InstructionReader } from "../src/protocol.ts";

test("instructions survive any cut, also between the halves of an emoji", () => {
  const text = encode("sync", "é😀,;.") + encode("", "ping", 12) + encode("nop");
  for (let size = 1; size <= text.length; size++) {
    const reader = new InstructionReader();
    const found = [];
    for (let i = 0; i < text.length; i += size) found.push(...reader.push(text.slice(i, i + size)));
    assert.deepEqual(found.map(({ opcode, args }) => [opcode, ...args]), [["sync", "é😀,;."], ["", "ping", "12"], ["nop"]]);
    assert.equal(found.map(({ raw }) => raw).join(""), text);
  }
});

test("data that is not the protocol is refused", () => {
  for (const bad of ["x.abc;", "3.abcd;", "99999999.a", "123456789"]) {
    assert.throws(() => new InstructionReader().push(bad), /Bad instruction/, bad);
  }
});

test("guacamole-lite breaks a password with é, unless it is escaped", () => {
  const Crypt = createRequire(import.meta.url)("guacamole-lite/lib/Crypt.js");
  const key = randomBytes(32);
  // The library also drops the high bit of the random iv, which cancels out for plain ASCII. So try many.
  for (let i = 0; i < 200; i++) {
    const read = (escape: boolean) => new Crypt("AES-256-CBC", key).decrypt(encryptToken(key, { password: "pé" }, escape)).password;
    assert.equal(read(true), "pé");
    assert.notEqual(read(false), "pé");
  }
});
