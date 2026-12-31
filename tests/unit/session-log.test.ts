import { NextRequest } from "next/server";
import { beforeEach, describe, expect, it, vi } from "vitest";

const { SECRET, db, logActivity } = vi.hoisted(() => ({
  SECRET: `whsec_${"A".repeat(43)}=`,
  db: {
    user: { findUnique: vi.fn() },
    sessionRecording: { findUnique: vi.fn(), findFirst: vi.fn(), findMany: vi.fn(), upsert: vi.fn(), updateMany: vi.fn() },
    recordingPart: { upsert: vi.fn() },
  },
  logActivity: vi.fn(),
}));

vi.mock("@/config/env", async (load) => {
  const { env } = await load<typeof import("@/config/env")>();
  return { env: { ...env, GATEWAY_SECRET: SECRET, VAULT_KEY: Buffer.alloc(32, 7).toString("base64") } };
});
vi.mock("@/lib/server/prisma", () => ({ prisma: db }));
vi.mock("@/lib/server/services/activity.service", () => ({ logActivity }));
vi.mock("@/lib/server/services/host.service", () => ({
  findHostProtocol: async () => "ssh",
  findHostName: async (tenantId: string, id: string) => (tenantId === "mine" && id === "h1" ? "Core" : undefined),
}));

import { POST } from "@/app/api/sessions/events/route";
import { listRecordings, logRefusal, readRecording, saveRecordingPart } from "@/lib/server/services/session-log.service";
import { signBody } from "@/lib/server/signature";

const me = { id: "me", email: "me@example.com" };
const event = { tenantId: "mine", userId: "me", hostId: "h1", event: "connected", notes: "INC-1234" };
const send = (changed: object = {}, secret = SECRET) => {
  const body = JSON.stringify({ ...event, ...changed });
  return POST(new NextRequest("http://app/api/sessions/events", { method: "POST", body, headers: signBody(secret, body) }));
};

beforeEach(() => {
  vi.resetAllMocks();
  db.user.findUnique.mockResolvedValue(me);
});

describe("what the gateway says about a session", () => {
  it("is written down with the person, the host and the notes", async () => {
    expect((await send()).status).toBe(200);
    expect(logActivity).toHaveBeenCalledWith({ tenant: { id: "mine" }, user: me }, "session.connected", "connected to “Core”", { notes: "INC-1234", recordingId: undefined });
  });

  it("names why a session failed, and how long one was", async () => {
    await send({ event: "failed", reason: "Port 22 of this host is closed." });
    await send({ event: "ended", seconds: 300 });
    expect(logActivity.mock.calls.map((call) => call[2])).toEqual(["could not connect to “Core”: Port 22 of this host is closed.", "ended the session with “Core” after 5 min"]);
  });

  it("is only taken from the gateway", async () => {
    expect((await send({}, `whsec_${"B".repeat(43)}=`)).status).toBe(401);
    expect((await send({ event: "deleted" })).status).toBe(400);
    expect(logActivity).not.toHaveBeenCalled();
  });
});

describe("a refused connection", () => {
  it("is written down, without the name of a host of another tenant", async () => {
    await logRefusal({ tenant: { id: "theirs" }, user: me }, "h1", "This host does not exist");
    expect(logActivity).toHaveBeenCalledWith(expect.anything(), "session.refused", "was refused a connection to an unknown host: This host does not exist", { notes: undefined });
  });
});

describe("a recording", () => {
  const part = { tenantId: "mine", userId: "me", hostId: "h1", recordingId: "00000000-0000-4000-8000-000000000000", seq: 0, events: [[5, "o", "secret on screen"] as [number, "o", string]], truncated: false };

  it("is saved encrypted, and read again by its tenant only", async () => {
    db.sessionRecording.upsert.mockResolvedValue({ tenantId: "mine" });
    await saveRecordingPart(part);
    const [{ create }] = db.recordingPart.upsert.mock.calls[0];
    expect(create.data).not.toContain("secret");

    db.sessionRecording.findFirst.mockResolvedValue({ actor: me.email, parts: [{ data: create.data }] });
    expect(await readRecording("mine", part.recordingId)).toMatchObject({ events: part.events, isUnreadable: false });
    expect(db.sessionRecording.findFirst.mock.calls[0][0].where).toEqual({ id: part.recordingId, tenantId: "mine" });
  });

  it("takes no part from another tenant, or for a host that is not there", async () => {
    db.sessionRecording.findUnique.mockResolvedValue({ tenantId: "theirs" });
    await saveRecordingPart(part);
    db.sessionRecording.findUnique.mockResolvedValue(null);
    await saveRecordingPart({ ...part, hostId: "other" });
    expect(db.recordingPart.upsert).not.toHaveBeenCalled();
    expect(db.sessionRecording.upsert).not.toHaveBeenCalled();
  });
});

describe("the list of recordings", () => {
  const rows = (count: number) => Array.from({ length: count }, (_, index) => ({ id: `r${index}` }));
  const all = { kind: "all", range: "all", q: "" } as const;

  it("is of one tenant, with the chosen kind and words", async () => {
    db.sessionRecording.findMany.mockResolvedValue(rows(2));
    await listRecordings("mine", { kind: "browser", range: "all", q: "core" });
    const [{ where }] = db.sessionRecording.findMany.mock.calls[0];
    expect(where).toMatchObject({ tenantId: "mine", protocol: { startsWith: "browser-" } });
    expect(where.OR).toHaveLength(3);
  });

  it("goes page by page, to older and back", async () => {
    db.sessionRecording.findMany.mockResolvedValue(rows(26));
    expect(await listRecordings("mine", all)).toMatchObject({ olderCursor: "r24", newerCursor: undefined });
    expect(await listRecordings("mine", all, { before: "x" })).toMatchObject({ olderCursor: "r24", newerCursor: "r0" });
    // Towards the newer ones the extra row is the first.
    expect(await listRecordings("mine", all, { after: "x" })).toMatchObject({ olderCursor: "r25", newerCursor: "r1" });
    expect(db.sessionRecording.findMany.mock.calls.at(-1)![0]).toMatchObject({ take: -26, cursor: { id: "x" }, skip: 1 });
  });
});
