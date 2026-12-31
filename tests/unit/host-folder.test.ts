import { beforeEach, describe, expect, it, vi } from "vitest";

const { db, logActivity } = vi.hoisted(() => ({
  db: {
    hostFolder: { findMany: vi.fn(), createMany: vi.fn(), deleteMany: vi.fn() },
    host: { findMany: vi.fn(), findFirst: vi.fn(), updateMany: vi.fn() },
    hostGrant: { updateMany: vi.fn(), deleteMany: vi.fn() },
    $transaction: vi.fn(),
  },
  logActivity: vi.fn(),
}));
vi.mock("@/lib/server/prisma", () => ({ prisma: db }));
vi.mock("@/lib/server/services/activity.service", () => ({ logActivity }));

import { allFolders, folderName, parentFolder } from "@/lib/host-folders";
import { createFolder, deleteFolder, listFolders, renameFolder } from "@/lib/server/services/host-folder.service";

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

  it("are deleted only when nothing is in them, with their grants", async () => {
    expect(await deleteFolder(ctx, "Jakarta")).toBe(false);
    db.host.findFirst.mockResolvedValue({ id: "h1" });
    expect(await deleteFolder(ctx, "Lab")).toBe(false);
    db.host.findFirst.mockResolvedValue(null);
    expect(await deleteFolder(ctx, "Lab")).toBe(true);
    expect(db.hostGrant.deleteMany).toHaveBeenCalledWith({ where: { tenantId: "mine", folder: "Lab" } });
  });
});
