import "server-only";

import { request, type IncomingMessage } from "node:http";
import type { Readable } from "node:stream";
import { env } from "@/config/env";
import { prisma } from "@/lib/server/prisma";
import { decryptSecret, encryptSecret } from "@/lib/server/secret-box";
import { signBody } from "@/lib/server/signature";
import { RuleError } from "@/lib/server/rules";
import type { RecordingStorage, StorageInput, StorageView } from "@/lib/validation/recording";

/**
 * The storage outside the jump host for recordings, one for the whole site. A super admin sets it. The app has no
 * way out of its network, so the gateway talks to it: the app sends each file there, with the settings.
 */
const KEY = "RECORDING_STORAGE";

/** Whether the gateway can be asked. */
export const canStore = (): boolean => Boolean(env.GATEWAY_URL && env.GATEWAY_SECRET);

/** Null when none is set, or it was saved with another BETTER_AUTH_SECRET. */
export async function readStorage(): Promise<RecordingStorage | null> {
  const row = await prisma.appSetting.findUnique({ where: { key: KEY } });
  const open = row && decryptSecret(KEY, row.value);
  return open ? (JSON.parse(open) as RecordingStorage) : null;
}

export async function viewStorage(): Promise<StorageView | null> {
  const storage = await readStorage();
  if (!storage) return null;
  // By name, so a new field of the storage does not reach the page by itself.
  const { kind, host, port, share, url, region, bucket, folder, username, deleteLocal, secret, privateKey } = storage;
  return { kind, host, port, share, url, region, bucket, folder, username, deleteLocal, hasSecret: Boolean(secret), hasKey: Boolean(privateKey) };
}

type Op = "test" | "put" | "get" | "remove";
type Options = { name?: string; body?: Readable; size?: number };

/** One signed request to the gateway. A refusal is a `RuleError` with the sentence of the gateway. */
export function askStorage(op: Op, storage: RecordingStorage, { name = "", body, size = 0 }: Options = {}): Promise<IncomingMessage> {
  const header = Buffer.from(JSON.stringify({ op, name, storage })).toString("base64");
  return new Promise((done, fail) => {
    if (!canStore()) return fail(new RuleError("The gateway is not set up: GATEWAY_URL and GATEWAY_SECRET are needed."));
    const sent = request(
      `${env.GATEWAY_URL}/storage`,
      { method: "POST", headers: { ...signBody(env.GATEWAY_SECRET!, header), "x-storage": header, "content-length": size } },
      (response) => {
        if (response.statusCode === 200) return done(response);
        const chunks: Buffer[] = [];
        response.on("data", (chunk: Buffer) => chunks.push(chunk));
        response.on("end", () => {
          let reason: string | undefined;
          try {
            reason = (JSON.parse(Buffer.concat(chunks).toString()) as { error?: string }).error;
          } catch {
            // Not an answer of the gateway itself.
          }
          fail(new RuleError(reason ?? `The gateway answered ${response.statusCode}.`));
        });
      }
    );
    // Nothing moved for five minutes.
    sent.setTimeout(5 * 60 * 1000, () => sent.destroy(new RuleError("The storage takes too long to answer.")));
    sent.on("error", (error) => fail(error instanceof RuleError ? error : new RuleError("The gateway does not answer.")));
    if (!body) return void sent.end();
    body.on("error", (error) => sent.destroy(error));
    body.pipe(sent);
  });
}

/** For `test`, `put` and `remove`: what the gateway saw. */
export async function storageAnswer(response: IncomingMessage): Promise<{ size?: number; hostKey?: string }> {
  const chunks: Buffer[] = [];
  for await (const chunk of response) chunks.push(chunk as Buffer);
  return (JSON.parse(Buffer.concat(chunks).toString()) as { data: { size?: number; hostKey?: string } }).data;
}

export async function testStorage(storage: RecordingStorage): Promise<{ hostKey?: string }> {
  return storageAnswer(await askStorage("test", storage));
}

/** The same server and account, so a saved password may go there. */
const isSamePlace = (a: RecordingStorage, b: RecordingStorage): boolean =>
  (["kind", "host", "port", "share", "url", "region", "bucket", "username"] as const).every((name) => a[name] === b[name]);

/** What the form asks for, with the saved secrets where they were left empty. */
function toStorage(input: StorageInput & { kind: RecordingStorage["kind"] }, saved: RecordingStorage | null): RecordingStorage {
  // The password of the person is not part of the storage.
  const { kind, host, port, share, url, region, bucket, folder, username, secret, privateKey, deleteLocal } = input;
  const next: RecordingStorage = { kind, host, port, share, url, region, bucket, folder, username, secret, privateKey, deleteLocal, since: saved?.since ?? new Date().toISOString() };
  if (saved && isSamePlace(saved, next)) {
    // A new password or key replaces both.
    if (!next.secret && !next.privateKey) Object.assign(next, { secret: saved.secret, privateKey: saved.privateKey });
    next.hostKey = saved.hostKey;
  }
  if (!next.secret && !next.privateKey) throw new RuleError("Enter the password or secret key.");
  return next;
}

/** Tests first: a storage that does not work is not saved. "none" removes it. */
export async function saveStorage(input: StorageInput): Promise<void> {
  if (input.kind === "none") {
    await prisma.appSetting.deleteMany({ where: { key: KEY } });
    return;
  }
  const storage = toStorage({ ...input, kind: input.kind }, await readStorage());
  const { hostKey } = await testStorage(storage);
  const value = encryptSecret(KEY, JSON.stringify({ ...storage, hostKey: hostKey ?? storage.hostKey }));
  await prisma.appSetting.upsert({ where: { key: KEY }, create: { key: KEY, value }, update: { value } });
}
