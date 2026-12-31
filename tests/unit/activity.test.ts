import { beforeEach, describe, expect, it, vi } from "vitest";

const { db, reportError } = vi.hoisted(() => ({
  db: {
    activityLog: { create: vi.fn(), deleteMany: vi.fn(), findMany: vi.fn(), count: vi.fn() },
    sessionRecording: { findMany: vi.fn(), deleteMany: vi.fn() },
    tenant: { findUnique: vi.fn(), update: vi.fn() },
    $queryRaw: vi.fn(),
  },
  reportError: vi.fn(),
}));
vi.mock("@/lib/server/prisma", () => ({ prisma: db }));
vi.mock("@/lib/server/report-error", () => ({ reportError }));

import { ACTIVITY_PAGE_SIZE, listActivity, logActivity, setLogRetention } from "@/lib/server/services/activity.service";
import { activityParamsSchema, toActivityFilter } from "@/lib/validation/activity";

const user = { id: "u1", email: "ana@example.com" };
const company = { tenant: { id: "c" }, user };

beforeEach(() => {
  vi.resetAllMocks();
  db.activityLog.findMany.mockResolvedValue([]);
  db.sessionRecording.findMany.mockResolvedValue([]);
  db.activityLog.count.mockResolvedValue(0);
  db.tenant.findUnique.mockResolvedValue({ logRetentionDays: 30 });
});

describe("logActivity", () => {
  it("writes who, what and where", async () => {
    await logActivity(company, "member.removed", "removed bo@example.com");
    expect(db.activityLog.create).toHaveBeenCalledWith({
      data: { tenantId: "c", actor: "ana@example.com", actorId: "u1", action: "member.removed", summary: "removed bo@example.com", notes: null, recordingId: null },
    });
  });

  it("deletes old entries of that tenant only, older than the retention time", async () => {
    await logActivity(company, "a.b", "x");
    const { where } = db.activityLog.deleteMany.mock.calls[0][0];
    expect(where.tenantId).toBe("c");
    // The files of the screen recordings go with their rows.
    expect(db.sessionRecording.findMany.mock.calls[0][0].where).toMatchObject({ tenantId: "c", screen: true });
    const age = Date.now() - where.createdAt.lt.getTime();
    expect(Math.abs(age - 30 * 86_400_000)).toBeLessThan(5_000);
  });

  it("deletes recordings after the same time, at once when the time is made shorter", async () => {
    db.tenant.findUnique.mockResolvedValue({ logRetentionDays: 7 });
    await setLogRetention("c", 7);
    expect(db.tenant.update).toHaveBeenCalledWith({ where: { id: "c" }, data: { logRetentionDays: 7 } });
    const { where } = db.sessionRecording.deleteMany.mock.calls[0][0];
    expect(where.tenantId).toBe("c");
    expect(Math.abs(Date.now() - where.startedAt.lt.getTime() - 7 * 86_400_000)).toBeLessThan(5_000);
  });

  it("cuts a long sentence, and a failure is reported and never thrown", async () => {
    await logActivity(company, "a.b", "x".repeat(500));
    expect(db.activityLog.create.mock.calls[0][0].data.summary).toHaveLength(200);

    db.activityLog.create.mockRejectedValue(new Error("database down"));
    await expect(logActivity(company, "a.b", "x")).resolves.toBeUndefined();
    expect(reportError).toHaveBeenCalledWith(expect.any(Error), "activity-log");
  });
});

describe("listActivity", () => {
  const at = (n: number) => ({ id: `e${n}`, actor: "a", summary: "s", createdAt: new Date(Date.UTC(2026, 11, 21, 0, 0, 0) - n * 1000) });
  /** `n` entries, newest first, as the database gives them. */
  const entries = (n: number, from = 0) => Array.from({ length: n }, (_, i) => at(from + i));
  const cursor = (n: number) => `${at(n).createdAt.toISOString()}_e${n}`;
  const first = () => db.activityLog.findMany.mock.calls.at(-1)![0];
  const sql = () => db.$queryRaw.mock.calls.at(-1)![0] as { sql: string; values: unknown[] };

  it("reads the first page of the tenant, one row more than shown, and never counts", async () => {
    db.activityLog.findMany.mockResolvedValue(entries(ACTIVITY_PAGE_SIZE + 1));
    const result = await listActivity("c");
    expect(first().where).toEqual({ tenantId: "c" });
    expect(first().take).toBe(ACTIVITY_PAGE_SIZE + 1);
    expect(first().orderBy).toEqual([{ createdAt: "desc" }, { id: "desc" }]);
    expect(result.items).toHaveLength(ACTIVITY_PAGE_SIZE);
    expect(result.olderCursor).toBe(cursor(ACTIVITY_PAGE_SIZE - 1));
    expect(result.newerCursor).toBeUndefined();
    expect(db.activityLog.count).not.toHaveBeenCalled();
  });

  it("has no older page when the rows run out", async () => {
    db.activityLog.findMany.mockResolvedValue(entries(3));
    const result = await listActivity("c");
    expect(result.items).toHaveLength(3);
    expect(result.olderCursor).toBeUndefined();
  });

  it("goes to older entries from a cursor with a row comparison, and passes values as parameters", async () => {
    db.$queryRaw.mockResolvedValue(entries(ACTIVITY_PAGE_SIZE, 30));
    const result = await listActivity("c", { before: cursor(29) });
    expect(sql().sql).toContain('("createdAt", id) <');
    expect(sql().sql).toContain("DESC");
    expect(sql().sql).not.toContain("c'"); // nothing typed into the text
    expect(sql().values).toEqual(["c", at(29).createdAt.toISOString(), "e29", ACTIVITY_PAGE_SIZE + 1]);
    expect(result.newerCursor).toBe(cursor(30));
    expect(result.olderCursor).toBeUndefined();
  });

  it("goes back to newer entries, still shown newest first", async () => {
    db.$queryRaw.mockResolvedValue(entries(ACTIVITY_PAGE_SIZE + 1, 5).reverse());
    const result = await listActivity("c", { after: cursor(30) });
    expect(sql().sql).toContain('("createdAt", id) >');
    expect(sql().sql).toContain("ASC");
    const times = result.items.map((entry) => entry.createdAt.getTime());
    expect(times).toEqual([...times].sort((x, y) => y - x));
    expect(result.olderCursor).toBeDefined();
    expect(result.newerCursor).toBeDefined();
  });

  it("ignores a cursor that is not one, and falls back to the first page when it finds nothing", async () => {
    db.activityLog.findMany.mockResolvedValue(entries(2));
    await listActivity("c", { before: "'; drop table", after: "2026-13-99T00:00:00Z_x" });
    expect(db.$queryRaw).not.toHaveBeenCalled();
    expect(first().where).toEqual({ tenantId: "c" });

    db.$queryRaw.mockResolvedValueOnce([]);
    expect((await listActivity("c", { before: cursor(99) })).items).toHaveLength(2);
    expect(db.activityLog.findMany).toHaveBeenCalledTimes(2);
  });

  it("filters by kind and period, on the first page and past a cursor", async () => {
    const from = new Date("2026-12-01T00:00:00Z");
    db.activityLog.findMany.mockResolvedValue(entries(2));
    await listActivity("c", {}, { type: "recorded", from });
    expect(first().where).toEqual({ tenantId: "c", createdAt: { gte: from, lt: undefined }, action: "session.connected", recordingId: { not: null } });

    db.$queryRaw.mockResolvedValue(entries(2, 30));
    await listActivity("c", { before: cursor(29) }, { type: "changes", from });
    expect(sql().sql).toContain("action NOT LIKE 'session.%'");
    expect(sql().values).toContain(from.toISOString());
  });
});

describe("the filter in the address", () => {
  const now = new Date("2026-12-30T12:00:00Z");
  const filter = (params: Record<string, string>) => toActivityFilter(activityParamsSchema.parse(params), now);

  it("counts the last hours from now, and reads a chosen time as UTC with its whole last minute", () => {
    expect(filter({ range: "24h" }).from).toEqual(new Date("2026-12-29T12:00:00Z"));
    expect(filter({ range: "custom", from: "2026-12-01T08:00", to: "2026-12-01T09:30" })).toEqual({ type: "all", from: new Date("2026-12-01T08:00:00Z"), to: new Date("2026-12-01T09:31:00Z") });
  });

  it("leaves out what makes no sense", () => {
    expect(filter({ type: "x", range: "custom", from: "yesterday", to: "2026-13-99T99:99" })).toEqual({ type: "all", from: undefined, to: undefined });
  });
});
