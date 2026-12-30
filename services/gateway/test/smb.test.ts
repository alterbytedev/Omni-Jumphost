import assert from "node:assert/strict";
import { test } from "node:test";
import { parseListing, parsePath } from "../src/smb.ts";

test("reads a Windows path, and refuses what a command of smbclient would run", () => {
  assert.deepEqual(parsePath("C:\\Users\\a b é"), ["C$", "Users", "a b é"]);
  assert.deepEqual(parsePath("/C$/x/"), ["C$", "x"]);
  assert.deepEqual(parsePath("/"), []);
  for (const path of ["/C$/a;!sh", '/C$/a"b', "/C$/..", "/C$/a\nb", "/C$/*"]) assert.throws(() => parsePath(path), /cannot be used/, path);
});

test("reads a listing of smbclient", () => {
  const entries = parseListing([
    "  .                                   D        0  Wed Dec 30 10:29:22 2026",
    "  Program Files                      DR        0  Wed Dec  2 10:29:22 2026",
    "  a name  with two spaces.txt         A     2048  Wed Dec 30 10:29:22 2026",
    "  pagefile.sys                      AHS 1234567890  Wed Dec 30 10:29:22 2026",
    "",
    "\t\t510130800 blocks of size 1024. 319583100 blocks available",
  ].join("\n"));
  assert.deepEqual(entries.map(({ name, size, isFolder }) => [name, size, isFolder]), [
    ["Program Files", 0, true], ["a name  with two spaces.txt", 2048, false], ["pagefile.sys", 1234567890, false],
  ]);
  assert.equal(new Date(entries[0]!.time).toISOString(), "2026-12-02T10:29:22.000Z");
});
