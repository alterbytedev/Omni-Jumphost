import assert from "node:assert/strict";
import { test } from "node:test";
import { resolveHost } from "../src/address.ts";

const own = async () => ["172.18.0.2"];

test("gives the IP address of a host", async () => {
  assert.equal(await resolveHost("10.1.2.3", own), "10.1.2.3");
  assert.equal(await resolveHost("192.168.1.1", own), "192.168.1.1");
});

test("refuses what leads back into the jump host", async () => {
  for (const host of ["127.0.0.1", "localhost", "0.0.0.0", "169.254.169.254", "::1", "fe80::1", "::ffff:127.0.0.1", "172.18.0.2"]) {
    await assert.rejects(resolveHost(host, own), /leads to the jump host/, host);
  }
});

test("says when a name is not known", async () => {
  await assert.rejects(resolveHost("no-such-host.invalid", own), /not found in DNS/);
});
