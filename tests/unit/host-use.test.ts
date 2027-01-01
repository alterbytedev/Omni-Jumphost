import { beforeEach, describe, expect, it, vi } from "vitest";

const { db, visible } = vi.hoisted(() => ({
  db: { hostUse: { upsert: vi.fn(), findMany: vi.fn(), groupBy: vi.fn() } },
  visible: vi.fn(),
}));
vi.mock("@/lib/server/prisma", () => ({ prisma: db }));
vi.mock("@/lib/server/services/host.service", () => ({ findVisibleHost: visible }));

import { addOwnUse, readLastUses, setFavorite } from "@/lib/server/services/host-use.service";

const viewer = { userId: "me", seesAll: false };
beforeEach(() => vi.resetAllMocks());

describe("what a person did with hosts", () => {
  it("marks a favorite only for a host that the person sees", async () => {
    visible.mockResolvedValue(null);
    expect(await setFavorite("mine", viewer, "h1", true)).toBe(false);
    expect(db.hostUse.upsert).not.toHaveBeenCalled();
    visible.mockResolvedValue({ id: "h1" });
    expect(await setFavorite("mine", viewer, "h1", true)).toBe(true);
    expect(db.hostUse.upsert.mock.calls[0]![0].create).toEqual({ tenantId: "mine", userId: "me", hostId: "h1", isFavorite: true });
  });

  it("adds their own use to hosts, of one tenant", async () => {
    db.hostUse.findMany.mockResolvedValue([{ hostId: "h1", isFavorite: true, lastAt: new Date(5) }]);
    expect(await addOwnUse("mine", "me", [{ id: "h1" }, { id: "h2" }])).toEqual([{ id: "h1", isFavorite: true, lastOpenedAt: new Date(5) }, { id: "h2" }]);
    expect(db.hostUse.findMany.mock.calls[0]![0].where).toEqual({ tenantId: "mine", userId: "me" });
  });

  it("gives the last time anyone opened each host", async () => {
    db.hostUse.groupBy.mockResolvedValue([{ hostId: "h1", _max: { lastAt: new Date(7) } }]);
    expect(await readLastUses("mine")).toEqual({ h1: new Date(7) });
    expect(db.hostUse.groupBy.mock.calls[0]![0].where).toMatchObject({ tenantId: "mine" });
  });
});
