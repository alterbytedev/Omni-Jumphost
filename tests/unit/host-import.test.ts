import { beforeEach, describe, expect, it, vi } from "vitest";

const { db, logActivity } = vi.hoisted(() => ({ db: { host: { findMany: vi.fn(), createMany: vi.fn() } }, logActivity: vi.fn() }));

vi.mock("@/config/env", async (load) => {
  const { env } = await load<typeof import("@/config/env")>();
  return { env: { ...env, VAULT_KEY: Buffer.alloc(32, 7).toString("base64") } };
});
vi.mock("@/lib/server/prisma", () => ({ prisma: db }));
vi.mock("@/lib/server/services/activity.service", () => ({ logActivity }));

import { importCsv } from "@/lib/server/services/host-import.service";
import { open } from "@/lib/server/vault";

const ctx = { tenant: { id: "mine" }, user: { id: "me", email: "me@example.com" } };
const created = () => db.host.createMany.mock.calls[0]![0].data;

beforeEach(() => {
  vi.resetAllMocks();
  db.host.findMany.mockResolvedValue([{ folder: "Jakarta", name: "Old" }]);
});

describe("hosts from a CSV file", () => {
  it("are added with tidy values, encrypted passwords, and ask when there is none", async () => {
    const csv = "Name;Protocol;Address;Username;Password;Folder\nCore;SSH;10.0.0.2;admin;very-secret;Jakarta/ Switches\nWin;rdp;10.0.0.3;;;\nOld;ssh;10.0.0.4;ops;x;Jakarta";
    expect(await importCsv(ctx, csv)).toEqual({ added: 2, skipped: 1 });
    expect(db.host.findMany.mock.calls[0]![0].where).toEqual({ tenantId: "mine" });
    const [core, win] = created();
    expect(core).toMatchObject({ tenantId: "mine", port: 22, folder: "Jakarta/Switches", askLogin: false });
    expect(open(core.id, core.secret)).toBe("very-secret");
    expect(win).toMatchObject({ port: 3389, askLogin: true, username: "" });
    expect(JSON.stringify([created(), logActivity.mock.calls])).not.toContain("very-secret");
  });

  it("are none when a line is wrong, and the line is named", async () => {
    const result = await importCsv(ctx, "name,address\nGood,10.0.0.2\nBad,not an address");
    expect(result).toEqual({ error: expect.stringMatching(/Line 3, address/) });
    expect(db.host.createMany).not.toHaveBeenCalled();
  });

  it.each(["host,ip\na,b", "name,address,secret\na,b,c", "name,address"])("refuses the file %j", async (csv) => {
    expect(await importCsv(ctx, csv)).toHaveProperty("error");
  });
});
