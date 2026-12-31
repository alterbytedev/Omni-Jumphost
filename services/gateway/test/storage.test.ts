import assert from "node:assert/strict";
import { createHmac } from "node:crypto";
import { createServer, type IncomingMessage } from "node:http";
import type { AddressInfo } from "node:net";
import { test } from "node:test";
import { isSigned, signV4, storageApi } from "../src/storage.ts";

const SECRET = `whsec_${Buffer.alloc(32, 7).toString("base64")}`;

test("signs a request as the example of AWS does", () => {
  const empty = "e3b0c44298fc1c149afbf4c8996fb92427ae41e4649b934ca495991b7852b855";
  const signature = signV4(
    { method: "GET", path: "/test.txt", headers: { host: "examplebucket.s3.amazonaws.com", range: "bytes=0-9", "x-amz-content-sha256": empty, "x-amz-date": "20130524T000000Z" }, payloadHash: empty },
    { accessKey: "AKIAIOSFODNN7EXAMPLE", secretKey: "wJalrXUtnFEMI/K7MDENG/bPxRfiCYEXAMPLEKEY", region: "us-east-1" }
  );
  assert.equal(signature, "AWS4-HMAC-SHA256 Credential=AKIAIOSFODNN7EXAMPLE/20130524/us-east-1/s3/aws4_request,SignedHeaders=host;range;x-amz-content-sha256;x-amz-date,Signature=f0e8bdb87c964420e857bd35b5d6ed310bd44f0170aba48dd91039c6036bdb41");
});

const signed = (text: string, secret = SECRET, time = Math.floor(Date.now() / 1000)) => ({
  "webhook-id": "a",
  "webhook-timestamp": String(time),
  "webhook-signature": `v1,${createHmac("sha256", Buffer.from(secret.slice(6), "base64")).update(`a.${time}.${text}`).digest("base64")}`,
});

test("takes only a fresh signature of the app", () => {
  assert.ok(isSigned(SECRET, signed("x"), "x"));
  assert.ok(!isSigned(SECRET, signed("x"), "y"));
  assert.ok(!isSigned(SECRET, signed("x", `whsec_${Buffer.alloc(32, 1).toString("base64")}`), "x"));
  assert.ok(!isSigned(SECRET, signed("x", SECRET, 1), "x"));
});

const listen = async (handler: Parameters<typeof createServer>[1]) => {
  const server = createServer(handler);
  await new Promise<void>((done) => server.listen(0, "0.0.0.0", done));
  return { port: (server.address() as AddressInfo).port, close: () => server.close() };
};

const bytes = async (request: IncomingMessage) => Buffer.concat(await request.toArray());

test("copies to a WebDAV server, reads back, removes, and says why it cannot", async (t) => {
  const files = new Map<string, Buffer>();
  const seen: string[] = [];
  const dav = await listen(async (request, response) => {
    const { method = "", url = "" } = request;
    if (request.headers.authorization !== `Basic ${Buffer.from("ana:right").toString("base64")}`) return void response.writeHead(401).end();
    seen.push(`${method} ${url}`);
    if (method === "PUT") files.set(url, await bytes(request));
    const found = files.get(url);
    if (method === "DELETE") files.delete(url);
    if ((method === "HEAD" || method === "GET") && !found) return void response.writeHead(404).end();
    response.writeHead(method === "PUT" || method === "MKCOL" ? 201 : 200, found && { "Content-Length": found.length });
    response.end(method === "GET" ? found : undefined);
  });
  const handle = storageApi({ secret: SECRET, log: () => {} });
  const gateway = await listen((request, response) => void handle(request, response));
  t.after(() => { dav.close(); gateway.close(); });

  // The name of this computer in the network: localhost is refused as the jump host itself.
  const { networkInterfaces } = await import("node:os");
  const own = Object.values(networkInterfaces()).flat().find((one) => one?.family === "IPv4" && !one.internal)?.address;
  if (!own) return t.skip("no network here");

  const call = async (op: string, secret: string, content?: string, name = "r/t1/2026-12/a.cast") => {
    const storage = { kind: "webdav", url: `http://${own}:${dav.port}/dav`, folder: "jump host", username: "ana", secret };
    const header = Buffer.from(JSON.stringify({ op, name, storage })).toString("base64");
    const response = await fetch(`http://127.0.0.1:${gateway.port}/storage`, { method: "POST", headers: { "x-storage": header, ...signed(header) }, body: content });
    const text = await response.text();
    return { status: response.status, text };
  };

  assert.deepEqual(JSON.parse((await call("put", "right", "hello")).text), { data: { size: 5 } });
  assert.ok(seen.includes("MKCOL /dav/jump%20host/r/t1"));
  assert.deepEqual(await call("get", "right"), { status: 200, text: "hello" });
  assert.equal((await call("remove", "right")).status, 200);
  assert.equal(files.size, 0);
  assert.equal((await call("test", "right")).status, 200);
  assert.deepEqual(await call("test", "wrong"), { status: 422, text: JSON.stringify({ error: "The storage did not accept the username or password." }) });
  assert.deepEqual(await call("get", "right"), { status: 422, text: JSON.stringify({ error: "The file is not on the storage." }) });
  assert.equal((await call("put", "right", "x", "../out")).status, 422);
});

test("refuses a request without a signature", async (t) => {
  const handle = storageApi({ secret: SECRET, log: () => {} });
  const gateway = await listen((request, response) => void handle(request, response));
  t.after(() => gateway.close());
  const response = await fetch(`http://127.0.0.1:${gateway.port}/storage`, { method: "POST", headers: { "x-storage": "e30=" } });
  assert.equal(response.status, 401);
});
