/**
 * The place outside the jump host where recordings are copied: S3-compatible, SFTP, SMB or WebDAV.
 * Only the app asks, under /storage, which the proxy in front does not pass on. Each request is signed,
 * and brings the whole storage with it: nothing is kept here.
 */
import { createHash, createHmac, timingSafeEqual } from "node:crypto";
import type { IncomingMessage, ServerResponse } from "node:http";
import { PassThrough, Readable } from "node:stream";
import { pipeline } from "node:stream/promises";
import ssh2, { type SFTPWrapper } from "ssh2";
import { resolveHost } from "./address.ts";
import { sshKey } from "./host-keys.ts";
import { smbFiles } from "./smb.ts";

export const STORAGE_PATH = "/storage";

/** As `RecordingStorage` of the app, see src/lib/validation/recording.ts there. */
export type Storage = {
  kind: "s3" | "sftp" | "smb" | "webdav";
  host?: string;
  port?: number;
  share?: string;
  url?: string;
  region?: string;
  bucket?: string;
  folder?: string;
  username: string;
  secret?: string;
  privateKey?: string;
  /** Of an SFTP server, from the first test. Another key is refused. */
  hostKey?: string;
};

type Op = "test" | "put" | "get" | "remove";
type Content = { stream: Readable; size: number };

/** A way to one storage. `name` is `folder/…/file`, made by the app. */
type Driver = {
  put: (name: string, content: Content) => Promise<void>;
  size: (name: string) => Promise<number>;
  get: (name: string, to: (content: Content) => Promise<void>) => Promise<void>;
  /** A file that is not there is removed. */
  remove: (name: string) => Promise<void>;
  /** The host key that was seen. */
  hostKey?: () => string | undefined;
  close?: () => void;
};

/** The message is for people. */
export class StorageError extends Error {}

const DENIED = "The storage did not accept the username or password.";
const NOT_FOUND = "The file is not on the storage.";
const NO_ANSWER = "The storage does not answer. Check the address and port, and whether a firewall blocks it.";

const parts = (path: string): string[] => path.split("/").filter(Boolean);
/** Below the folder that the super admin chose. */
const inFolder = (storage: Storage, name: string): string[] => {
  const all = [...parts(storage.folder ?? ""), ...parts(name)];
  if (all.some((part) => part === "." || part === "..")) throw new StorageError("The folder cannot hold “.” or “..”.");
  return all;
};

// --- S3 and WebDAV, over HTTP ---

const encode = (part: string): string => encodeURIComponent(part).replace(/[!'()*]/g, (letter) => `%${letter.charCodeAt(0).toString(16).toUpperCase()}`);
const sha256 = (text: string): string => createHash("sha256").update(text).digest("hex");
const hmac = (key: Buffer | string, text: string): Buffer => createHmac("sha256", key).update(text).digest();

/** AWS Signature Version 4, for a request without a query. `headers` holds all headers that are signed. */
export function signV4(
  { method, path, headers, payloadHash }: { method: string; path: string; headers: Record<string, string>; payloadHash: string },
  { accessKey, secretKey, region }: { accessKey: string; secretKey: string; region: string }
): string {
  const time = headers["x-amz-date"]!;
  const day = time.slice(0, 8);
  const names = Object.keys(headers).sort();
  const signed = names.join(";");
  const request = [method, path, "", ...names.map((name) => `${name}:${headers[name]!.trim()}`), "", signed, payloadHash].join("\n");
  const scope = `${day}/${region}/s3/aws4_request`;
  const key = [region, "s3", "aws4_request"].reduce((made, part) => hmac(made, part), hmac(`AWS4${secretKey}`, day));
  const signature = hmac(key, ["AWS4-HMAC-SHA256", time, scope, sha256(request)].join("\n")).toString("hex");
  return `AWS4-HMAC-SHA256 Credential=${accessKey}/${scope},SignedHeaders=${signed},Signature=${signature}`;
}

function httpUrl(address: string): URL {
  const url = URL.parse(address);
  if (!url || (url.protocol !== "https:" && url.protocol !== "http:")) throw new StorageError("The address has to start with https:// or http://.");
  return url;
}

async function send(url: URL, init: RequestInit): Promise<Response> {
  try {
    // A redirect would take the file, and maybe the password, somewhere else.
    return await fetch(url, { ...init, redirect: "manual" });
  } catch (error) {
    const code = (error as { cause?: { code?: string } }).cause?.code ?? "";
    throw new StorageError(/CERT|SELF_SIGNED|ALTNAME/.test(code) ? "The certificate of the storage is not trusted." : NO_ANSWER);
  }
}

async function refusal(response: Response): Promise<StorageError> {
  const code = /<Code>(\w+)<\/Code>/.exec(await response.text().catch(() => ""))?.[1];
  if (code === "NoSuchBucket") return new StorageError("This bucket does not exist.");
  if (code === "SignatureDoesNotMatch" || code === "InvalidAccessKeyId") return new StorageError(DENIED);
  if (code === "AuthorizationHeaderMalformed") return new StorageError("The region does not fit this bucket.");
  const { status } = response;
  if (status === 401) return new StorageError(DENIED);
  if (status === 403) return new StorageError("The storage does not allow this account to do that.");
  if (status === 404) return new StorageError(NOT_FOUND);
  if (status === 507) return new StorageError("The storage is full.");
  if (status >= 300 && status < 400) return new StorageError("The storage sends this address elsewhere. Use the address it names.");
  return new StorageError(`The storage answered ${status}${code ? ` ${code}` : ""}.`);
}

const body = (content: Content): RequestInit =>
  ({ body: Readable.toWeb(content.stream) as ReadableStream, duplex: "half" }) as RequestInit;

/** `request` makes one signed request for a name. */
function overHttp(request: (method: string, name: string, content?: Content) => Promise<Response>, before?: (name: string) => Promise<void>): Driver {
  async function ok(response: Response, allowed: number[] = []): Promise<Response> {
    if (!response.ok && !allowed.includes(response.status)) throw await refusal(response);
    return response;
  }
  return {
    put: async (name, content) => {
      await before?.(name);
      await (await ok(await request("PUT", name, content))).body?.cancel();
    },
    size: async (name) => Number((await ok(await request("HEAD", name))).headers.get("content-length") ?? Number.NaN),
    get: async (name, to) => {
      const response = await ok(await request("GET", name));
      if (!response.body) throw new StorageError(NOT_FOUND);
      await to({ stream: Readable.fromWeb(response.body as Parameters<typeof Readable.fromWeb>[0]), size: Number(response.headers.get("content-length") ?? Number.NaN) });
    },
    remove: async (name) => {
      await (await ok(await request("DELETE", name), [404])).body?.cancel();
    },
  };
}

async function s3(storage: Storage): Promise<Driver> {
  const region = storage.region || "us-east-1";
  const endpoint = httpUrl(storage.url || `https://s3.${region}.amazonaws.com`);
  await resolveHost(endpoint.hostname);
  if (!storage.bucket) throw new StorageError("Enter the bucket.");
  return overHttp((method, name, content) => {
    // With the bucket in the path, which AWS and the others all take.
    const path = `${endpoint.pathname.replace(/\/$/, "")}/${[storage.bucket!, ...inFolder(storage, name)].map(encode).join("/")}`;
    const headers = { host: endpoint.host, "x-amz-content-sha256": "UNSIGNED-PAYLOAD", "x-amz-date": new Date().toISOString().replace(/[-:]|\.\d{3}/g, "") };
    const authorization = signV4({ method, path, headers, payloadHash: headers["x-amz-content-sha256"] }, { accessKey: storage.username, secretKey: storage.secret ?? "", region });
    const { host: _set, ...sent } = headers;
    return send(new URL(path, endpoint), {
      method,
      headers: { ...sent, authorization, ...(content && { "content-length": String(content.size) }) },
      ...(content && body(content)),
    });
  });
}

async function webdav(storage: Storage): Promise<Driver> {
  const base = httpUrl(storage.url ?? "");
  await resolveHost(base.hostname);
  const authorization = `Basic ${Buffer.from(`${storage.username}:${storage.secret ?? ""}`).toString("base64")}`;
  const at = (path: string[]): URL => new URL(`${base.pathname.replace(/\/$/, "")}/${path.map(encode).join("/")}`, base);
  const request = (method: string, name: string, content?: Content) =>
    send(at(inFolder(storage, name)), { method, headers: { authorization, ...(content && { "content-length": String(content.size) }) }, ...(content && body(content)) });
  return overHttp(request, async (name) => {
    const folders = inFolder(storage, name).slice(0, -1);
    for (let depth = 1; depth <= folders.length; depth++) {
      const response = await send(at(folders.slice(0, depth)), { method: "MKCOL", headers: { authorization } });
      // 405: it is there already.
      if (!response.ok && response.status !== 405) throw await refusal(response);
    }
  });
}

// --- SFTP ---

async function sftp(storage: Storage): Promise<Driver> {
  if (!storage.host) throw new StorageError("Enter the server.");
  const address = await resolveHost(storage.host);
  const client = new ssh2.Client();
  let seen: string | undefined;
  let isChanged = false;
  const session = await new Promise<SFTPWrapper>((done, fail) => {
    client.on("error", (error: Error & { level?: string }) => {
      if (isChanged) return fail(new StorageError("The host key of the server changed, so the connection is refused. If you expect that, choose Off, save, and set it up again."));
      if (error.level === "client-authentication") return fail(new StorageError("The server did not accept the username, password or private key."));
      fail(new StorageError(/private key|passphrase/i.test(error.message) ? "The private key cannot be read. Use one without a passphrase." : NO_ANSWER));
    });
    client.on("keyboard-interactive", (_name, _text, _language, prompts, answer) => answer(prompts.length === 1 && !prompts[0]?.echo ? [storage.secret ?? ""] : prompts.map(() => "")));
    client.on("ready", () => client.sftp((error, opened) => (error ? fail(new StorageError("The server does not offer SFTP.")) : done(opened))));
    try {
      client.connect({
        host: address, port: storage.port ?? 22, username: storage.username, readyTimeout: 15_000,
        ...(storage.privateKey ? { privateKey: storage.privateKey } : { password: storage.secret, tryKeyboard: true }),
        hostVerifier: (key: Buffer) => {
          seen = sshKey(key).fingerprint;
          isChanged = Boolean(storage.hostKey) && storage.hostKey !== seen;
          return !isChanged;
        },
      });
    } catch {
      // ssh2 reads the key at once.
      fail(new StorageError("The private key cannot be read. Use one without a passphrase."));
    }
  }).catch((error) => {
    client.end();
    throw error;
  });

  // A folder that starts with / is used as it is, any other one is below the home of the account.
  const root = storage.folder?.startsWith("/") ? "/" : "";
  const path = (name: string) => root + inFolder(storage, name).join("/");
  const explain = (error: Error & { code?: unknown }): StorageError =>
    new StorageError(error.code === 2 ? NOT_FOUND : error.code === 3 ? "The server does not let this account write there." : `The server refused it (${error.message}).`);
  const size = (name: string) => new Promise<number>((done, fail) => session.stat(path(name), (error, stats) => (error ? fail(explain(error)) : done(stats.size))));

  return {
    put: async (name, content) => {
      const all = inFolder(storage, name);
      for (let depth = 1; depth < all.length; depth++) {
        // Fails when it is there already. A real problem shows when the file is written.
        await new Promise<void>((done) => session.mkdir(root + all.slice(0, depth).join("/"), () => done()));
      }
      await pipeline(content.stream, session.createWriteStream(path(name))).catch((error) => { throw explain(error); });
    },
    size,
    get: async (name, to) => {
      const length = await size(name);
      await to({ stream: session.createReadStream(path(name)), size: length });
    },
    remove: (name) => new Promise<void>((done, fail) => session.unlink(path(name), (error) => (error && (error as { code?: unknown }).code !== 2 ? fail(explain(error)) : done()))),
    hostKey: () => seen,
    close: () => client.end(),
  };
}

// --- SMB, with the client of the shared folders of Windows ---

async function smb(storage: Storage): Promise<Driver> {
  if (!storage.host || !storage.share) throw new StorageError("Enter the server and the share.");
  const files = smbFiles({ address: await resolveHost(storage.host), username: storage.username, password: storage.secret ?? "" });
  const share = storage.share;
  const path = (name: string) => [share, ...inFolder(storage, name)].join("/");
  return {
    put: async (name, content) => {
      const all = inFolder(storage, name);
      const file = all.pop()!;
      await files.send(share, [
        ...all.map((folder) => ({ kind: "folder" as const, name: folder })),
        { kind: "file", name: file, size: content.size, open: async () => content.stream },
      ]);
    },
    size: (name) => files.size(path(name)),
    get: (name, to) => files.fetch(path(name), "file", {
      folder: async () => { throw new StorageError(NOT_FOUND); },
      file: async (_to, size, chunks) => to({ stream: Readable.from(chunks), size }),
    }),
    remove: (name) => files.remove(path(name)),
  };
}

const DRIVERS = { s3, sftp, smb, webdav };

export async function openStorage(storage: Storage): Promise<Driver> {
  const open = DRIVERS[storage.kind];
  if (!open) throw new StorageError("This kind of storage is not known.");
  return open(storage);
}

/** Writes, checks and removes a small file, so a wrong setting shows before a recording needs it. */
export async function testStorage(driver: Driver): Promise<void> {
  const name = ".jumphost-test";
  const text = Buffer.from("This file can be removed.\n");
  await driver.put(name, { stream: Readable.from([text]), size: text.length });
  if ((await driver.size(name)) !== text.length) throw new StorageError("The storage did not keep the file whole.");
  await driver.remove(name);
}

/** Signed as in src/lib/server/signature.ts of the app. */
export function isSigned(secret: string, headers: IncomingMessage["headers"], text: string): boolean {
  const [id, time, signature] = ["webhook-id", "webhook-timestamp", "webhook-signature"].map((name) => String(headers[name] ?? ""));
  if (!id || !(Math.abs(Date.now() / 1000 - Number(time || Number.NaN)) <= 5 * 60)) return false;
  const key = Buffer.from(secret.slice("whsec_".length), "base64");
  const expected = Buffer.from(`v1,${createHmac("sha256", key).update(`${id}.${time}.${text}`).digest("base64")}`);
  const given = Buffer.from(signature!);
  return given.length === expected.length && timingSafeEqual(given, expected);
}

export function storageApi({ secret, log }: { secret: string; log: (text: string) => void }) {
  function json(response: ServerResponse, status: number, value: unknown): void {
    response.writeHead(status, { "Content-Type": "application/json", "Cache-Control": "no-store" }).end(JSON.stringify(value));
  }

  /** `x-storage` says what to do and where, and is what the signature covers. */
  return async function handle(request: IncomingMessage, response: ServerResponse): Promise<void> {
    const header = String(request.headers["x-storage"] ?? "");
    if (request.method !== "POST" || !isSigned(secret, request.headers, header)) {
      request.resume();
      return void response.writeHead(401).end();
    }
    let driver: Driver | undefined;
    let op = "";
    try {
      const asked = JSON.parse(Buffer.from(header, "base64").toString()) as { op: Op; name: string; storage: Storage };
      op = `${asked.op} ${asked.storage.kind}`;
      driver = await openStorage(asked.storage);
      if (asked.op === "get") {
        await driver.get(asked.name, async ({ stream, size }) => {
          response.writeHead(200, { "Content-Type": "application/octet-stream", "Cache-Control": "no-store", ...(Number.isFinite(size) && { "Content-Length": size }) });
          await pipeline(stream, response);
        });
        return;
      }
      let size: number | undefined;
      if (asked.op === "put") {
        // A stream of its own, so a failure while writing leaves the connection for the answer.
        const content = request.pipe(new PassThrough());
        await driver.put(asked.name, { stream: content, size: Number(request.headers["content-length"]) });
        size = await driver.size(asked.name);
      } else if (asked.op === "test") await testStorage(driver);
      else if (asked.op === "remove") await driver.remove(asked.name);
      else throw new StorageError("Unknown request.");
      request.resume();
      json(response, 200, { data: { size, hostKey: driver.hostKey?.() } });
    } catch (error) {
      // Never the header: the password is in it.
      log(`storage ${op}: ${(error as Error).message}`);
      request.resume();
      // Errors of SMB and of a refused address are sentences for people too.
      const known = error instanceof StorageError || ["ScpError", "AddressError"].includes((error as Error).constructor.name);
      if (response.headersSent) response.destroy();
      else json(response, known ? 422 : 500, { error: known ? (error as Error).message : "The storage could not be used." });
    } finally {
      driver?.close?.();
    }
  };
}
