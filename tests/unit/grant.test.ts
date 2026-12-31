import { beforeEach, describe, expect, it, vi } from "vitest";

const { db } = vi.hoisted(() => ({
  db: {
    hostGrant: { findMany: vi.fn(), findFirst: vi.fn(), create: vi.fn(), deleteMany: vi.fn() },
    host: { findFirst: vi.fn() },
    peopleGroup: { findFirst: vi.fn(), findMany: vi.fn() },
    tenantMember: { findFirst: vi.fn(), findMany: vi.fn() },
    activityLog: { create: vi.fn(), deleteMany: vi.fn() },
    sessionRecording: { findMany: vi.fn(async () => []), deleteMany: vi.fn() },
    tenant: { findUnique: vi.fn() },
    $transaction: vi.fn(),
  },
}));
vi.mock("@/lib/server/prisma", () => ({ prisma: db }));

import { addGrant, removeGrant, seesAllHosts, visibleTo } from "@/lib/server/services/grant.service";

const ctx = { tenant: { id: "mine" }, user: { id: "admin", email: "admin@example.com" } };

beforeEach(() => vi.clearAllMocks());

describe("which hosts a person sees", () => {
  it("is every host for who manages hosts or access, and asks nothing", async () => {
    expect(seesAllHosts(["hosts:grant"])).toBe(true);
    expect(seesAllHosts(["hosts:connect"])).toBe(false);
    expect(await visibleTo("mine", { userId: "me", seesAll: true })).toEqual({});
    expect(db.hostGrant.findMany).not.toHaveBeenCalled();
  });

  it("is none without a grant", async () => {
    db.hostGrant.findMany.mockResolvedValue([]);
    expect(await visibleTo("mine", { userId: "me", seesAll: false })).toEqual({ OR: [] });
  });

  it("is the granted hosts and folders, with the folders below", async () => {
    db.hostGrant.findMany.mockResolvedValue([{ hostId: "h1", folder: null }, { hostId: null, folder: "Jakarta" }]);
    expect(await visibleTo("mine", { userId: "me", seesAll: false })).toEqual({
      OR: [{ id: { in: ["h1"] } }, { folder: { in: ["Jakarta"] } }, { folder: { startsWith: "Jakarta/" } }],
    });
  });

  it("counts only grants of this tenant that did not end, of the person or a group of theirs", async () => {
    db.hostGrant.findMany.mockResolvedValue([]);
    await visibleTo("mine", { userId: "me", seesAll: false });
    const [{ where }] = db.hostGrant.findMany.mock.calls[0];
    expect(where.tenantId).toBe("mine");
    expect(where.AND[0].OR).toEqual([{ member: { userId: "me" } }, { group: { members: { some: { member: { userId: "me" } } } } }]);
    expect(where.AND[1].OR[1].until.gt).toBeInstanceOf(Date);
  });
});

describe("giving and removing access", () => {
  it("refuses a host of another tenant", async () => {
    db.host.findFirst.mockResolvedValue(null);
    expect(await addGrant(ctx, { hostId: "other" }, { who: "member:m1" })).toBe("missing");
    expect(db.hostGrant.create).not.toHaveBeenCalled();
  });

  it("refuses a person or group of another tenant", async () => {
    db.host.findFirst.mockResolvedValue({ name: "Core" });
    db.tenantMember.findFirst.mockResolvedValue(null);
    db.peopleGroup.findFirst.mockResolvedValue(null);
    expect(await addGrant(ctx, { hostId: "h1" }, { who: "member:other" })).toBe("who");
    expect(await addGrant(ctx, { hostId: "h1" }, { who: "group:other" })).toBe("who");
    expect(db.tenantMember.findFirst.mock.calls[0][0].where).toEqual({ id: "other", tenantId: "mine" });
    expect(db.hostGrant.create).not.toHaveBeenCalled();
  });

  it("keeps the whole last day", async () => {
    db.host.findFirst.mockResolvedValue({ name: "Core" });
    db.tenantMember.findFirst.mockResolvedValue({ user: { email: "op@example.com" } });
    expect(await addGrant(ctx, { hostId: "h1" }, { who: "member:m1", until: "2027-01-31" })).toBe("saved");
    expect(db.hostGrant.create.mock.calls[0][0].data).toMatchObject({ tenantId: "mine", hostId: "h1", memberId: "m1", until: new Date("2027-02-01T00:00:00Z") });
  });

  it("does not remove a grant of another tenant", async () => {
    db.hostGrant.findFirst.mockResolvedValue(null);
    expect(await removeGrant(ctx, "other")).toBe(false);
    expect(db.hostGrant.deleteMany).not.toHaveBeenCalled();
  });
});
