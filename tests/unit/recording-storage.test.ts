import { beforeEach, describe, expect, it, vi } from "vitest";
import { PassThrough, Readable } from "node:stream";

const { db, sent, screen, answer } = vi.hoisted(() => ({
  db: {
    appSetting: { findUnique: vi.fn(), upsert: vi.fn(), deleteMany: vi.fn() },
    sessionRecording: { findMany: vi.fn(), findFirst: vi.fn(), updateMany: vi.fn(), deleteMany: vi.fn() },
  },
  sent: [] as { op: string; name: string; storage: Record<string, unknown>; body: string }[],
  screen: { openScreenRecording: vi.fn(), removeScreenRecordings: vi.fn() },
  answer: { status: 200, value: {} as unknown },
}));

vi.mock("@/config/env", () => ({ env: { BETTER_AUTH_SECRET: "x".repeat(32), GATEWAY_URL: "http://gateway:3000", GATEWAY_SECRET: `whsec_${"A".repeat(43)}=` } }));
vi.mock("@/lib/server/prisma", () => ({ prisma: db }));
vi.mock("@/lib/server/report-error", () => ({ reportError: vi.fn() }));
vi.mock("@/lib/server/services/screen-recordings", () => screen);
vi.mock("@/lib/server/services/activity.service", () => ({ readLogRetention: async () => 30 }));
vi.mock("@/lib/server/services/session-log.service", () => ({
  readRecording: async () => ({ events: [[0, "r", "100x30"], [1500, "o", "hi"]], isUnreadable: false }),
}));
// The gateway: keeps what arrives, and answers as told.
vi.mock("node:http", () => ({
  request: (_url: string, { headers }: { headers: Record<string, string> }, onResponse: (response: unknown) => void) => {
    const chunks: Buffer[] = [];
    const body = new PassThrough();
    body.on("data", (chunk: Buffer) => chunks.push(chunk));
    body.on("finish", () => {
      const asked = JSON.parse(Buffer.from(headers["x-storage"], "base64").toString());
      sent.push({ ...asked, body: Buffer.concat(chunks).toString() });
      const text = JSON.stringify(answer.status === 200 ? { data: answer.value } : { error: answer.value });
      onResponse(Object.assign(Readable.from([Buffer.from(text)]), { statusCode: answer.status, headers: {} }));
    });
    return Object.assign(body, { setTimeout: vi.fn() });
  },
}));

import { encryptSecret, decryptSecret } from "@/lib/server/secret-box";
import { copyRecordings, toCast } from "@/lib/server/services/recording-copy.service";
import { saveStorage, viewStorage } from "@/lib/server/services/recording-storage.service";
import { storageSchema, type RecordingStorage } from "@/lib/validation/recording";

const STORAGE: RecordingStorage = { kind: "sftp", host: "nas", port: 22, username: "ana", secret: "s3cret", hostKey: "SHA256:a", deleteLocal: true, since: "2026-12-01T00:00:00.000Z" };
const set = (storage: RecordingStorage | null = STORAGE) =>
  db.appSetting.findUnique.mockResolvedValue(storage && { value: encryptSecret("RECORDING_STORAGE", JSON.stringify(storage)) });
const saved = () => JSON.parse(decryptSecret("RECORDING_STORAGE", db.appSetting.upsert.mock.calls[0][0].create.value)!) as RecordingStorage;
const form = { kind: "sftp" as const, host: "nas", port: 22, username: "ana", deleteLocal: false, password: "mine" };
const screenRow = { id: "r1", tenantId: "t1", startedAt: new Date("2026-12-20T10:00:00Z"), endedAt: new Date("2026-12-20T11:00:00Z"), screen: true };
const file = () => ({ stream: new Blob(["film"]).stream(), size: 4 });
/** The first search of a run is for what to copy, the next one for tenants with copies. */
const pending = (...rows: unknown[]) => db.sessionRecording.findMany.mockResolvedValueOnce(rows).mockResolvedValue([]);

beforeEach(() => {
  vi.resetAllMocks();
  sent.length = 0;
  answer.status = 200;
  answer.value = { size: 4 };
  set();
});

describe("the storage of recordings", () => {
  it("needs what its kind needs, and no commands in a folder", () => {
    expect(storageSchema.safeParse({ kind: "smb", deleteLocal: false, password: "p" }).error?.issues.map(({ path }) => path[0])).toEqual(["host", "share", "username"]);
    expect(storageSchema.safeParse({ ...form, folder: "a/../b" }).success).toBe(false);
    expect(storageSchema.safeParse({ kind: "none", deleteLocal: false, password: "p" }).success).toBe(true);
  });

  it("never gives the password to the page", async () => {
    const view = await viewStorage();
    expect(view).toMatchObject({ kind: "sftp", host: "nas", hasSecret: true });
    expect(JSON.stringify(view)).not.toContain("s3cret");
  });

  it("keeps the saved password only for the same server and account", async () => {
    await saveStorage(form);
    expect(saved()).toMatchObject({ secret: "s3cret", hostKey: "SHA256:a", since: STORAGE.since });
    expect(saved()).not.toHaveProperty("password");
    await expect(saveStorage({ ...form, host: "elsewhere" })).rejects.toThrow("Enter the password");
  });

  it("is not saved when the test fails, with the reason", async () => {
    answer.status = 422;
    answer.value = "The server did not accept the username, password or private key.";
    await expect(saveStorage({ ...form, secret: "wrong" })).rejects.toThrow("did not accept");
    expect(db.appSetting.upsert).not.toHaveBeenCalled();
  });

  it("is removed with the kind Off", async () => {
    await saveStorage({ kind: "none", deleteLocal: false, password: "mine" });
    expect(db.appSetting.deleteMany).toHaveBeenCalledWith({ where: { key: "RECORDING_STORAGE" } });
    expect(sent).toEqual([]);
  });
});

describe("copying recordings", () => {
  it("sends a screen, marks it, and then deletes the local file", async () => {
    pending(screenRow);
    screen.openScreenRecording.mockResolvedValue(file());
    await copyRecordings();
    expect(sent).toMatchObject([{ op: "put", name: "recordings/t1/2026-12/r1.guac", body: "film" }]);
    expect(db.sessionRecording.updateMany.mock.calls[0][0]).toMatchObject({ where: { id: "r1", tenantId: "t1" }, data: { copyName: "recordings/t1/2026-12/r1.guac", copyError: null } });
    expect(screen.removeScreenRecordings).toHaveBeenCalledWith(["r1"]);
  });

  it("keeps the local file when the copy is not whole, and says why", async () => {
    pending(screenRow);
    screen.openScreenRecording.mockResolvedValue(file());
    answer.value = { size: 3 };
    await copyRecordings();
    expect(screen.removeScreenRecordings).not.toHaveBeenCalled();
    expect(db.sessionRecording.updateMany.mock.calls[0][0].data.copyError).toContain("another size");
  });

  it("notes a storage that is off, to try again later", async () => {
    pending(screenRow);
    screen.openScreenRecording.mockResolvedValue(file());
    answer.status = 422;
    answer.value = "The storage does not answer.";
    await copyRecordings();
    const { data } = db.sessionRecording.updateMany.mock.calls[0][0];
    expect(data).toEqual({ copyTriedAt: expect.any(Date), copyError: "The storage does not answer." });
    expect(screen.removeScreenRecordings).not.toHaveBeenCalled();
  });

  it("sends a terminal as an asciinema file", async () => {
    pending({ ...screenRow, screen: false });
    const text = toCast([[0, "r", "100x30"], [1500, "o", "hi"]], screenRow.startedAt);
    answer.value = { size: Buffer.byteLength(text) };
    await copyRecordings();
    expect(sent[0]).toMatchObject({ name: "recordings/t1/2026-12/r1.cast", body: text });
    expect(text.split("\n").slice(0, 3)).toEqual([`{"version":2,"width":100,"height":30,"timestamp":${screenRow.startedAt.getTime() / 1000}}`, '[0,"r","100x30"]', '[1.5,"o","hi"]']);
  });

  it("does nothing without a storage", async () => {
    set(null);
    db.sessionRecording.findMany.mockResolvedValue([]);
    await copyRecordings();
    expect(sent).toEqual([]);
  });

  it("removes a copy that is older than the log is kept, and then its row", async () => {
    db.sessionRecording.findMany.mockResolvedValueOnce([]).mockResolvedValueOnce([{ tenantId: "t1" }]).mockResolvedValueOnce([{ id: "old", copyName: "recordings/t1/x.guac" }]);
    await copyRecordings();
    expect(sent).toMatchObject([{ op: "remove", name: "recordings/t1/x.guac" }]);
    expect(db.sessionRecording.deleteMany).toHaveBeenCalledWith({ where: { id: "old", tenantId: "t1" } });
  });
});
