import { beforeEach, describe, expect, it, vi } from "vitest";

const { db, logActivity } = vi.hoisted(() => ({
  db: {
    hostFolder: { findMany: vi.fn(), createMany: vi.fn(), deleteMany: vi.fn(), upsert: vi.fn() },
    host: { findMany: vi.fn(), updateMany: vi.fn(), deleteMany: vi.fn() },
    hostGrant: { updateMany: vi.fn(), deleteMany: vi.fn() },
    $transaction: vi.fn(),
  },
  logActivity: vi.fn(),
}));
vi.mock("@/lib/server/prisma", () => ({ prisma: db }));
vi.mock("@/lib/server/services/activity.service", () => ({ logActivity }));

import { allFolders, folderName, folderRows, parentFolder } from "@/lib/host-folders";
import { createFolder, deleteFolder, listFolders, markFolder, markHosts, renameFolder } from "@/lib/server/services/host-folder.service";

const ctx = { tenant: { id: "mine" }, user: { id: "me", email: "me@example.com" } };

beforeEach(() => {
  vi.resetAllMocks();
  db.hostFolder.findMany.mockResolvedValue([{ path: "Lab" }]);
  db.host.findMany.mockResolvedValue([{ folder: "Jakarta/Switches" }, { folder: "" }]);
});

describe("folders", () => {
  it("are paths", () => {
    expect(allFolders(["b/c", "a", ""])).toEqual(["a", "b", "b/c"]);
    expect([folderName("a/b"), parentFolder("a/b"), parentFolder("a")]).toEqual(["b", "a", ""]);
  });

  it("make a tree: in each folder its folders first, then its hosts", () => {
    const hosts = [{ folder: "", label: "Loose" }, { folder: "a/b", label: "Deep" }, { folder: "a", label: "Core" }];
    const shown = (closed: string[], word = "") => folderRows(allFolders(hosts.map(({ folder }) => folder)), hosts, new Set(closed), word).map(({ depth, folder, host }) => `${depth} ${folder ?? host.label}`);
    expect(shown([])).toEqual(["0 a", "1 a/b", "2 Deep", "1 Core", "0 Loose"]);
    expect(shown(["a/b"])).toEqual(["0 a", "1 a/b", "1 Core", "0 Loose"]);
    expect(shown([], "deep")).toEqual(["0 a", "1 a/b", "2 Deep"]);
  });

  it("are the made ones and the ones of hosts, of one tenant", async () => {
    expect(await listFolders("mine")).toEqual(["Jakarta", "Jakarta/Switches", "Lab"]);
    expect(db.hostFolder.findMany.mock.calls[0][0].where).toEqual({ tenantId: "mine" });
  });

  it("are made once, in a folder that is there", async () => {
    expect(await createFolder(ctx, "", "Lab")).toBe("taken");
    expect(await createFolder(ctx, "Nowhere", "x")).toBe("missing");
    expect(await createFolder(ctx, "Jakarta", "Routers")).toBe("saved");
    expect(db.hostFolder.createMany.mock.calls[0][0].data).toEqual([{ tenantId: "mine", path: "Jakarta/Routers" }]);
  });

  it("take their hosts and grants along to a new name", async () => {
    expect(await renameFolder(ctx, "Jakarta", "Lab")).toBe("taken");
    expect(await renameFolder(ctx, "Jakarta", "Bandung")).toBe("saved");
    expect(db.host.updateMany).toHaveBeenCalledWith({ where: { tenantId: "mine", folder: "Jakarta/Switches" }, data: { folder: "Bandung/Switches" } });
    expect(db.hostGrant.updateMany).toHaveBeenCalledWith({ where: { tenantId: "mine", folder: "Jakarta" }, data: { folder: "Bandung" } });
  });

  it("keep their marks under a new name", async () => {
    db.hostFolder.findMany.mockImplementation(async ({ where }) => (where.OR ? [{ path: "Lab", color: "red", production: true }] : [{ path: "Lab" }]));
    expect(await renameFolder(ctx, "Lab", "Test")).toBe("saved");
    expect(db.hostFolder.createMany.mock.calls[0][0].data).toEqual([{ tenantId: "mine", path: "Test", color: "red", production: true }]);
  });

  it("are marked only when they are there", async () => {
    expect(await markFolder(ctx, "Nowhere", { color: "red", isProduction: true })).toBe("missing");
    expect(await markFolder(ctx, "Jakarta", { color: "", isProduction: true })).toBe("saved");
    expect(db.hostFolder.upsert.mock.calls[0][0].where).toEqual({ tenantId_path: { tenantId: "mine", path: "Jakarta" } });
  });

  it("hand their marks down to hosts, the nearest color first", async () => {
    db.hostFolder.findMany.mockResolvedValue([{ path: "a", color: "blue", production: true }, { path: "a/b", color: "red", production: false }]);
    const { hosts } = await markHosts("mine", [{ folder: "a/b/c" }, { folder: "a" }, { folder: "" }], false);
    expect(hosts).toEqual([{ folder: "a/b/c", color: "red", isProduction: true }, { folder: "a", color: "blue", isProduction: true }, { folder: "" }]);
    // Who does not manage hosts gets no name of a folder that holds none of theirs.
    expect(db.hostFolder.findMany.mock.calls[0][0].where.path).toEqual({ in: ["a", "a/b", "a/b/c"] });
  });

  it("are deleted with all in them: folders, hosts and grants", async () => {
    expect(await deleteFolder(ctx, "Nowhere")).toBeNull();
    expect(db.host.deleteMany).not.toHaveBeenCalled();
    db.host.findMany.mockResolvedValueOnce([{ folder: "Jakarta/Switches" }]).mockResolvedValueOnce([{ id: "h1" }]);
    expect(await deleteFolder(ctx, "Jakarta")).toEqual(["h1"]);
    const inside = { OR: [{ folder: "Jakarta" }, { folder: { startsWith: "Jakarta/" } }] };
    expect(db.host.findMany).toHaveBeenLastCalledWith({ where: { tenantId: "mine", ...inside }, select: { id: true } });
    expect(db.host.deleteMany).toHaveBeenCalledWith({ where: { tenantId: "mine", id: { in: ["h1"] } } });
    expect(db.hostFolder.deleteMany).toHaveBeenCalledWith({ where: { tenantId: "mine", path: { in: ["Jakarta", "Jakarta/Switches"] } } });
    expect(db.hostGrant.deleteMany).toHaveBeenCalledWith({ where: { tenantId: "mine", ...inside } });
  });
});
