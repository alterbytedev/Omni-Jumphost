import { beforeEach, describe, expect, it, vi } from "vitest";

type Row = Record<string, unknown>;
type Args = { where: Row; data: Row; create: Row; update: Row };

/** One row in memory. The race against a real PostgreSQL is in tests/e2e/setup.spec.ts. */
const { store, db, switchTenancy } = vi.hoisted(() => {
  const store = { row: null as Record<string, unknown> | null, users: [] as { id: string; email: string; superAdmin: boolean }[], tenants: [] as string[] };
  const own = () => ({ deleteMany: vi.fn() });
  return {
    store,
    switchTenancy: vi.fn(),
    db: {
      $transaction: vi.fn(),
      setup: { findUnique: vi.fn(), upsert: vi.fn() },
      user: { findFirst: vi.fn(), findUnique: vi.fn(), create: vi.fn(), update: vi.fn() },
      account: { ...own(), create: vi.fn() },
      session: own(),
      twoFactor: own(),
      passkey: own(),
      tenantMember: { findUnique: vi.fn(), create: vi.fn() },
      tenant: { findFirst: vi.fn(), create: vi.fn() },
      siteConfig: { update: vi.fn() },
    },
  };
});
vi.mock("@/lib/server/prisma", () => ({ prisma: db }));
vi.mock("@/lib/server/password", () => ({ hashPassword: async (password: string) => `hash of ${password}` }));
vi.mock("@/lib/server/site-config", () => ({ getSiteConfig: async () => ({ id: "site" }) }));
vi.mock("@/lib/server/services/tenancy.service", () => ({ switchTenancy }));

import * as setup from "@/lib/server/services/setup.service";

const admin = { email: "ana@example.com", password: "a-long-password" };

beforeEach(() => {
  vi.resetAllMocks();
  Object.assign(store, { row: null, users: [], tenants: [] });
  // Undoes everything when it fails, as a database does.
  db.$transaction.mockImplementation(async (run: (tx: typeof db) => unknown) => {
    const before = structuredClone(store);
    return Promise.resolve(run(db)).catch((error) => {
      Object.assign(store, before);
      throw error;
    });
  });
  db.setup.findUnique.mockImplementation(async () => store.row);
  db.setup.upsert.mockImplementation(async ({ create, update }: Args) => (store.row = store.row ? { ...store.row, ...update } : { step: 1, finishedAt: null, ...create }));
  db.user.findFirst.mockImplementation(async ({ where }: { where: { superAdmin?: boolean; id?: { not: string }; email?: { equals: string } } }) => {
    return store.users.find((user) => (where.email ? user.email === where.email.equals : user.superAdmin && user.id !== where.id?.not)) ?? null;
  });
  db.user.findUnique.mockImplementation(async ({ where }: Args) => store.users.find(({ id }) => id === where.id) ?? null);
  db.user.create.mockImplementation(async ({ data }: { data: (typeof store.users)[number] }) => store.users.push(data));
  db.tenant.create.mockImplementation(async ({ data }: { data: { name: string } }) => (store.tenants.push(data.name), { id: data.name }));
});

describe("the first admin", () => {
  it("is there to make while there is no super admin", async () => {
    expect(await setup.isSetUp()).toBe(false);
  });

  it("is made with one team and sign-up closed", async () => {
    db.tenant.create.mockResolvedValue({ id: "t1" });
    await setup.makeFirstAdmin(admin);
    expect(store.users).toEqual([expect.objectContaining({ email: admin.email, superAdmin: true })]);
    expect(db.tenantMember.create).toHaveBeenCalledWith({ data: expect.objectContaining({ tenantId: "t1", role: "admin" }) });
    expect(switchTenancy).toHaveBeenCalledWith(db, false);
    expect(db.siteConfig.update).toHaveBeenCalledWith({ where: { id: "site" }, data: { signupEnabled: false } });
    expect(await setup.isSetUp()).toBe(true);
  });

  it("is made once", async () => {
    db.tenant.create.mockResolvedValue({ id: "t1" });
    await setup.makeFirstAdmin(admin);
    await expect(setup.makeFirstAdmin({ ...admin, email: "eve@example.com" })).rejects.toThrow("There is an admin already");
    expect(store.users).toHaveLength(1);
  });
});
