import { beforeEach, describe, expect, it, vi } from "vitest";

const recordings = vi.hoisted(() => ({ count: vi.fn(), findMany: vi.fn(), deleteMany: vi.fn() }));
const activity = vi.hoisted(() => ({ deleteMany: vi.fn(), updateMany: vi.fn() }));
const queryRaw = vi.hoisted(() => vi.fn());
const logActivity = vi.hoisted(() => vi.fn());
const files = vi.hoisted(() => ({ removeScreenRecordings: vi.fn(), screenSize: vi.fn() }));
const removeCopied = vi.hoisted(() => vi.fn());
vi.mock("server-only", () => ({}));
vi.mock("@/lib/server/prisma", () => ({ prisma: { sessionRecording: recordings, activityLog: activity, $queryRaw: queryRaw } }));
vi.mock("@/lib/server/services/activity.service", () => ({ logActivity, matching: (tenantId: string, filter: object) => ({ tenantId, ...filter }) }));
vi.mock("@/lib/server/services/screen-recordings", () => files);
vi.mock("@/lib/server/services/recording-copy.service", () => ({ removeCopied }));
vi.mock("@/lib/server/services/recording-storage.service", () => ({ readStorage: async () => null }));
vi.mock("@/lib/server/services/session-log.service", () => ({ recordingWhere: (tenantId: string, params: { q: string }) => ({ tenantId, hostName: params.q }) }));

import { deleteActivity, deleteRecordings, readRecordingSizes, readRecordingTotal } from "@/lib/server/services/cleanup.service";

const ctx = { tenant: { id: "t1" }, user: { id: "u1", name: "Ana", email: "ana@example.com" } } as never;

beforeEach(() => {
  vi.resetAllMocks();
  recordings.count.mockResolvedValue(0);
  recordings.deleteMany.mockImplementation(async ({ where }) => ({ count: where.id.in.length }));
  removeCopied.mockResolvedValue(0);
});

describe("sizes", () => {
  it("are the parts of a terminal and the file of a screen, within the tenant", async () => {
    queryRaw.mockResolvedValue([{ id: "a", bytes: BigInt(2000) }]);
    recordings.findMany.mockResolvedValue([{ id: "b" }]);
    files.screenSize.mockResolvedValue(5000);
    expect(await readRecordingSizes("t1", ["a", "b"])).toEqual({ a: 2000, b: 5000 });
    expect(recordings.findMany.mock.calls[0]![0].where).toMatchObject({ tenantId: "t1" });

    recordings.count.mockResolvedValue(2);
    expect(await readRecordingTotal("t1")).toEqual({ count: 2, bytes: 7000 });
  });
});

describe("deleting recordings", () => {
  it("removes rows and files of the tenant, and writes who did it", async () => {
    recordings.findMany.mockResolvedValueOnce([{ id: "a", screen: false, copiedAt: null }, { id: "b", screen: true, copiedAt: null }]).mockResolvedValue([]);

    expect(await deleteRecordings(ctx, { ids: ["a", "b", "of-another-tenant"] })).toEqual({ deleted: 2, kept: 0 });

    expect(recordings.findMany.mock.calls[0]![0].where.AND[0].AND).toEqual([{ tenantId: "t1", id: { in: ["a", "b", "of-another-tenant"] } }, { tenantId: "t1" }]);
    expect(files.removeScreenRecordings).toHaveBeenCalledWith(["b"]);
    expect(recordings.deleteMany).toHaveBeenCalledWith({ where: { tenantId: "t1", id: { in: ["a", "b"] } } });
    expect(logActivity).toHaveBeenCalledWith(ctx, "recordings.deleted", "deleted 2 recordings (ticked)");
  });

  it("keeps the ones that may still run, and says how many", async () => {
    recordings.count.mockResolvedValue(1);
    recordings.findMany.mockResolvedValue([]);
    expect(await deleteRecordings(ctx, { all: true })).toEqual({ deleted: 0, kept: 1 });
    expect(recordings.findMany.mock.calls[0]![0].where.AND[1].NOT).toMatchObject({ endedAt: null });
    expect(logActivity).not.toHaveBeenCalled();
  });

  it("leaves a copied one to the removal of its copy", async () => {
    const row = { id: "c", screen: true, copiedAt: new Date(), copyName: "c.cast" };
    recordings.findMany.mockResolvedValueOnce([row]).mockResolvedValue([]);
    recordings.deleteMany.mockResolvedValue({ count: 0 });
    removeCopied.mockResolvedValue(1);
    expect(await deleteRecordings(ctx, { matching: { q: "router" } })).toEqual({ deleted: 1, kept: 0 });
    expect(removeCopied).toHaveBeenCalledWith("t1", null, [row]);
    expect(files.removeScreenRecordings).toHaveBeenCalledWith([]);
  });
});

describe("deleting lines of the activity log", () => {
  it("stays within the tenant and keeps the lines that say who deleted", async () => {
    activity.deleteMany.mockResolvedValue({ count: 1 });
    expect(await deleteActivity(ctx, { ids: ["x"] }, "UTC")).toBe(1);
    expect(activity.deleteMany.mock.calls[0]![0].where.AND).toEqual([
      { tenantId: "t1", id: { in: ["x"] } },
      { tenantId: "t1" },
      { action: { notIn: ["activity.deleted", "recordings.deleted"] } },
    ]);
    expect(logActivity).toHaveBeenCalledWith(ctx, "activity.deleted", "deleted 1 line of the activity log (ticked)");
  });

  it("writes nothing when nothing was there", async () => {
    activity.deleteMany.mockResolvedValue({ count: 0 });
    expect(await deleteActivity(ctx, { all: true }, "UTC")).toBe(0);
    expect(logActivity).not.toHaveBeenCalled();
  });
});
