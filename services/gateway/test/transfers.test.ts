import assert from "node:assert/strict";
import { test } from "node:test";
import { watchTransfers } from "../src/transfers.ts";

const data = (bytes: number) => Buffer.alloc(bytes).toString("base64");
const watched = () => {
  const lines: string[] = [];
  return { lines, transfers: watchTransfers((line) => lines.push(line)) };
};

test("names both directions and all three ways of a file", () => {
  const { lines, transfers } = watched();
  // The same stream number in both directions is two streams.
  transfers.fromBrowser("file", ["1", "text/plain", "up é.txt"]);
  transfers.fromGuacd("file", ["1", "application/octet-stream", "from Download.bin"]);
  transfers.fromBrowser("blob", ["1", data(5)]);
  transfers.fromGuacd("blob", ["1", data(4096)]);
  transfers.fromGuacd("blob", ["1", data(1)]);
  transfers.fromBrowser("end", ["1"]);
  transfers.fromGuacd("end", ["1"]);
  transfers.fromBrowser("put", ["0", "2", "text/plain", "\\folder\\put.txt"]);
  transfers.fromBrowser("blob", ["2", data(2)]);
  transfers.fromBrowser("end", ["2"]);
  transfers.fromGuacd("body", ["0", "3", "application/octet-stream", "\\got.txt"]);
  transfers.fromGuacd("blob", ["3", data(7)]);
  transfers.fromGuacd("end", ["3"]);
  assert.deepEqual(lines, [
    'file upload "up é.txt": 5 bytes',
    'file download "from Download.bin": 4097 bytes',
    'file upload "\\\\folder\\\\put.txt": 2 bytes',
    'file download "\\\\got.txt": 7 bytes',
  ]);
});

test("says when a file did not arrive whole", () => {
  const { lines, transfers } = watched();
  transfers.fromBrowser("file", ["1", "text/plain", "refused"]);
  transfers.fromGuacd("ack", ["1", "FAIL (BAD WRITE)", "771"]);
  transfers.fromGuacd("file", ["1", "application/octet-stream", "stopped"]);
  transfers.fromBrowser("ack", ["1", "no", "256"]);
  transfers.fromBrowser("file", ["2", "text/plain", "cut\noff"]);
  transfers.fromBrowser("blob", ["2", data(3)]);
  transfers.close();
  assert.deepEqual(lines, [
    'file upload "refused": 0 bytes, stopped with status 771',
    'file download "stopped": 0 bytes, stopped with status 256',
    'file upload "cut\\noff": 3 bytes, not finished',
  ]);
});

test("leaves out pictures and folder listings", () => {
  const { lines, transfers } = watched();
  transfers.fromGuacd("img", ["1", "14", "0", "image/png", "0", "0"]);
  transfers.fromGuacd("blob", ["1", data(9)]);
  transfers.fromGuacd("end", ["1"]);
  transfers.fromGuacd("body", ["0", "2", "application/vnd.glyptodon.guacamole.stream-index+json", "/"]);
  transfers.fromGuacd("end", ["2"]);
  transfers.close();
  assert.deepEqual(lines, []);
});
