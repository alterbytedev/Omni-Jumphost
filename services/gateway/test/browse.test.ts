import assert from "node:assert/strict";
import { test } from "node:test";
import type { Client } from "ssh2";
import { listFolder } from "../src/browse.ts";
import { NoChannelError } from "../src/scp.ts";

const attrs = (mode: number) => ({ mode, size: 1, mtime: 2 });
/** A client whose SFTP knows one folder, or refuses with `error`. */
const host = (error?: string) => ({
  sftp: (done: (error: Error | undefined, sftp: unknown) => void) => done(error ? new Error(error) : undefined, {
    realpath: (_path: string, back: (error: null, path: string) => void) => back(null, "/home/demo"),
    readdir: (_path: string, back: (error: null, list: unknown[]) => void) => back(null, [
      { filename: "b.txt", attrs: attrs(0o100644) }, { filename: "..", attrs: attrs(0o040755) },
      { filename: "link", attrs: attrs(0o120777) }, { filename: "z", attrs: attrs(0o040755) },
    ]),
    stat: (_path: string, back: (error: null, found: unknown) => void) => back(null, attrs(0o040755)),
    end: () => {},
  }),
}) as unknown as Client;

test("lists folders first, also a link to one", async () => {
  const { path, entries } = await listFolder(host(), "");
  assert.equal(path, "/home/demo");
  assert.deepEqual(entries.map(({ name, isFolder }) => [name, isFolder]), [["link", true], ["z", true], ["b.txt", false]]);
});

test("says when a host cannot list, and tries another connection when it gives no channel", async () => {
  await assert.rejects(listFolder(host("Unable to start subsystem: sftp"), ""), /cannot list its folders/);
  await assert.rejects(listFolder(host("(SSH) Channel open failure: "), ""), NoChannelError);
});
