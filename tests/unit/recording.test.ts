import { mkdtemp, readdir, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { NextRequest } from "next/server";
import { afterAll, beforeEach, describe, expect, it, vi } from "vitest";

const { SECRET, DIR, db, logActivity, permitted } = vi.hoisted(() => ({
  SECRET: `whsec_${"A".repeat(43)}=`,
  DIR: { path: "" },
  db: {
    user: { findUnique: vi.fn() },
    appSetting: { findMany: vi.fn(), upsert: vi.fn() },
    sessionRecording: { findFirst: vi.fn(), upsert: vi.fn(), updateMany: vi.fn() },
  },
  logActivity: vi.fn(),
  permitted: vi.fn(),
}));

vi.mock("@/config/env", async (load) => {
  const { env } = await load<typeof import("@/config/env")>();
  return {
    env: {
      ...env,
      GATEWAY_SECRET: SECRET,
      get RECORDINGS_DIR() {
        return DIR.path;
      },
    },
  };
});
vi.mock("@/lib/server/prisma", () => ({ prisma: db }));
vi.mock("@/lib/server/services/activity.service", () => ({ logActivity }));
vi.mock("@/lib/server/services/host.service", () => ({ findHostName: async () => "Windows", findHostProtocol: async () => "rdp" }));
// The real one is tested with the routes: here only that the route asks for the permission.
vi.mock("@/lib/server/api-helpers", async (load) => ({
  ...(await load<typeof import("@/lib/server/api-helpers")>()),
  withPermissionAndRateLimit: (permissions: string[], handler: (request: unknown, user: unknown, context: unknown) => unknown) => (request: unknown, context: unknown) => {
    permitted(permissions);
    return handler(request, {}, context);
  },
}));
vi.mock("@/lib/server/tenant", () => ({ getActiveTenant: async () => ({ id: "mine" }) }));

import { GET } from "@/app/api/activity/recordings/[id]/route";
import { POST } from "@/app/api/sessions/events/route";
import { isRecorded, markRecorded, saveRecordingSetting } from "@/lib/server/services/recording-settings.service";
import { removeScreenRecordings } from "@/lib/server/services/screen-recordings";
import { signBody } from "@/lib/server/signature";

const ID = "11111111-2222-4333-8444-555555555555";
const event = { tenantId: "mine", userId: "me", hostId: "h1", recordingId: ID, screen: true };
const send = (event_: string) => {
  const body = JSON.stringify({ ...event, event: event_ });
  return POST(new NextRequest("http://app/api/sessions/events", { method: "POST", body, headers: signBody(SECRET, body) }));
};
const watch = (id = ID) => GET(new NextRequest(`http://app/api/activity/recordings/${id}`), { params: Promise.resolve({ id }) });

beforeEach(async () => {
  vi.resetAllMocks();
  db.user.findUnique.mockResolvedValue({ id: "me", email: "me@example.com" });
  db.appSetting.findMany.mockResolvedValue([]);
  DIR.path = await mkdtemp(join(tmpdir(), "recordings-"));
});
afterAll(() => rm(DIR.path, { recursive: true, force: true }));

describe("what is recorded", () => {
  it("is terminals only in a new install", async () => {
    expect(await Promise.all((["ssh", "telnet", "rdp", "browser-public", "browser-private"] as const).map(isRecorded))).toEqual([true, true, false, false, false]);
  });

  it("follows what the super admin saved", async () => {
    db.appSetting.findMany.mockResolvedValue([{ key: "RECORD_TERMINAL", value: "off" }, { key: "RECORD_RDP", value: "on" }]);
    expect(await markRecorded([{ type: "ssh" }, { type: "rdp" }])).toEqual([{ type: "ssh", isRecorded: false }, { type: "rdp", isRecorded: true }]);
    await saveRecordingSetting("browser", true);
    expect(db.appSetting.upsert.mock.calls[0][0].create).toEqual({ key: "RECORD_BROWSER", value: "on" });
  });
});

describe("a screen recording", () => {
  it("gets its row when the session starts, and its link in the log", async () => {
    await send("connected");
    expect(db.sessionRecording.upsert.mock.calls[0][0].create).toMatchObject({ id: ID, tenantId: "mine", actor: "me@example.com", hostName: "Windows", screen: true });
    expect(logActivity.mock.calls[0][3]).toMatchObject({ recordingId: ID });
  });

  it("of a session that never started is removed, and not linked", async () => {
    await writeFile(join(DIR.path, ID), "x");
    await send("failed");
    expect(await readdir(DIR.path)).toEqual([]);
    expect(logActivity.mock.calls[0][3]).toMatchObject({ recordingId: undefined });
  });

  it("is not linked either when a terminal never started", async () => {
    const body = JSON.stringify({ ...event, screen: undefined, event: "failed" });
    await POST(new NextRequest("http://app/api/sessions/events", { method: "POST", body, headers: signBody(SECRET, body) }));
    expect(logActivity.mock.calls[0][3]).toMatchObject({ recordingId: undefined });
  });

  it("is streamed to who may read the log, only of the own tenant", async () => {
    await writeFile(join(DIR.path, ID), "4.sync,1.0;");
    db.sessionRecording.findFirst.mockResolvedValue({ id: ID });
    const response = await watch();
    expect(await response.text()).toBe("4.sync,1.0;");
    expect(permitted).toHaveBeenCalledWith(["tenant:activity"]);
    expect(db.sessionRecording.findFirst.mock.calls[0][0].where).toEqual({ id: ID, tenantId: "mine", screen: true });

    db.sessionRecording.findFirst.mockResolvedValue(null);
    expect((await watch()).status).toBe(404);
  });

  it("without a file is not found, and a name that is no id opens nothing", async () => {
    db.sessionRecording.findFirst.mockResolvedValue({ id: ID });
    expect((await watch()).status).toBe(404);
    await writeFile(join(DIR.path, "keep"), "x");
    expect((await watch("keep")).status).toBe(404);
    await removeScreenRecordings(["keep", ID]);
    expect(await readdir(DIR.path)).toEqual(["keep"]);
  });
});
