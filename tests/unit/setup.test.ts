import { beforeEach, describe, expect, it, vi } from "vitest";

type Row = Record<string, unknown>;
type Args = { where: Row; data: Row; create: Row; update: Row };

/** One row in memory. The race against a real PostgreSQL is in tests/e2e/setup.spec.ts. */
const { store, db, switchTenancy, saveSettings } = vi.hoisted(() => {
  const store = { row: null as Record<string, unknown> | null, users: [] as { id: string; email: string; superAdmin: boolean }[], tenants: [] as string[] };
  const own = () => ({ deleteMany: vi.fn() });
  return {
    store,
    switchTenancy: vi.fn(),
    saveSettings: vi.fn(),
    db: {
      $transaction: vi.fn(),
      setup: { findUnique: vi.fn(), findUniqueOrThrow: vi.fn(), findFirst: vi.fn(), upsert: vi.fn(), update: vi.fn(), updateMany: vi.fn(), updateManyAndReturn: vi.fn() },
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
vi.mock("@/lib/server/settings", () => ({ saveSettings }));
vi.mock("@/lib/server/site-config", () => ({ getSiteConfig: async () => ({ id: "site" }) }));
vi.mock("@/lib/server/services/tenancy.service", () => ({ switchTenancy }));

import * as setup from "@/lib/server/services/setup.service";

function matches(where: Row) {
  return (
    store.row !== null &&
    Object.entries(where).every(([name, wanted]) =>
      wanted && typeof wanted === "object" ? (store.row![name] as Date) > (wanted as { gt: Date }).gt : (store.row![name] ?? null) === wanted
    )
  );
}
const change = ({ where, data }: Args) => {
  if (!matches(where)) return [];
  store.row = { ...store.row, ...data };
  return [store.row];
};
const admin = { email: "ana@example.com", password: "a-long-password" };

/** Goes on to a step, and answers the key of the browser. */
async function openWizard(step = 1) {
  const link = await setup.createSetupLink();
  const opened = await setup.openSetup(link!);
  store.row = { ...store.row, step };
  return opened!.browserKey;
}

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
  for (const find of [db.setup.findUnique, db.setup.findUniqueOrThrow]) find.mockImplementation(async () => store.row);
  db.setup.findFirst.mockImplementation(async ({ where }: Args) => (matches(where) ? store.row : null));
  db.setup.upsert.mockImplementation(async ({ create, update }: Args) => (store.row = store.row ? { ...store.row, ...update } : { step: 1, finishedAt: null, ...create }));
  db.setup.update.mockImplementation(async ({ data }: Args) => (store.row = { ...store.row, ...data }));
  db.setup.updateMany.mockImplementation(async (args: Args) => ({ count: change(args).length }));
  db.setup.updateManyAndReturn.mockImplementation(async (args: Args) => change(args));
  db.user.findFirst.mockImplementation(async ({ where }: { where: { superAdmin?: boolean; id?: { not: string }; email?: { equals: string } } }) => {
    return store.users.find((user) => (where.email ? user.email === where.email.equals : user.superAdmin && user.id !== where.id?.not)) ?? null;
  });
  db.user.findUnique.mockImplementation(async ({ where }: Args) => store.users.find(({ id }) => id === where.id) ?? null);
  db.user.create.mockImplementation(async ({ data }: { data: (typeof store.users)[number] }) => store.users.push(data));
  db.tenant.create.mockImplementation(async ({ data }: { data: { name: string } }) => (store.tenants.push(data.name), { id: data.name }));
});

describe("the link", () => {
  it("opens one browser, once, and only hashes are saved", async () => {
    const link = (await setup.createSetupLink())!;
    expect(Buffer.from(link, "base64url")).toHaveLength(32);
    const opened = await setup.openSetup(link);
    expect(JSON.stringify(store.row)).not.toContain(link);
    expect(JSON.stringify(store.row)).not.toContain(opened!.browserKey);
    expect(await setup.getSetupStep(opened!.browserKey)).toEqual({ step: 1, admin: null });
    expect(await setup.openSetup(link)).toBeNull();
    // The key of the link is not the key of the browser.
    expect(await setup.getSetupStep(link)).toBeNull();
  });

  it("does not open with a wrong key, after 24 hours, or after a new one was made", async () => {
    const first = (await setup.createSetupLink())!;
    expect(await setup.openSetup("wrong")).toBeNull();
    const second = (await setup.createSetupLink())!;
    expect(await setup.openSetup(first)).toBeNull();
    vi.useFakeTimers({ now: Date.now() + 24 * 3_600_000 + 1000 });
    expect(await setup.openSetup(second)).toBeNull();
    vi.useRealTimers();
    expect(await setup.openSetup(second)).not.toBeNull();
  });

  it("ends the browser before it, and goes on at the same step", async () => {
    const old = await openWizard(2);
    const { browserKey } = (await setup.openSetup((await setup.createSetupLink())!))!;
    expect(await setup.getSetupStep(old)).toBeNull();
    expect(await setup.getSetupStep(browserKey)).toMatchObject({ step: 2 });
    vi.useFakeTimers({ now: Date.now() + 24 * 3_600_000 + 1000 });
    expect(await setup.getSetupStep(browserKey)).toBeNull();
    vi.useRealTimers();
  });

  it("is not made for an app with a super admin of its own, and an open wizard then closes", async () => {
    const key = await openWizard();
    store.users.push({ id: "old", email: "old@example.com", superAdmin: true });
    expect(await setup.isSetUp()).toBe(true);
    expect(await setup.createSetupLink()).toBeNull();
    expect(await setup.getSetupStep(key)).toBeNull();
    store.row = null;
    expect(await setup.isSetUp()).toBe(true);
  });
});

describe("the first admin", () => {
  it("is made once: a second request changes nothing", async () => {
    const key = await openWizard();
    await setup.makeFirstAdmin(admin);
    expect(store.users).toMatchObject([{ email: admin.email, superAdmin: true, emailVerified: true }]);
    await expect(setup.makeFirstAdmin({ ...admin, email: "eve@example.com" })).rejects.toThrow("done already");
    expect(store.users).toHaveLength(1);
    // Made by the wizard, so the wizard goes on.
    expect(await setup.isSetUp()).toBe(false);
    expect(await setup.getSetupStep(key)).toMatchObject({ step: 2, admin: { id: store.users[0].id } });
  });

  it("is refused when there is one from elsewhere, and the step stays", async () => {
    await openWizard();
    store.users.push({ id: "old", email: "old@example.com", superAdmin: true });
    await expect(setup.makeFirstAdmin(admin)).rejects.toThrow("There is an admin already");
    expect(store.row).toMatchObject({ step: 1 });
  });

  it("takes over an account with this address, without what was there", async () => {
    await openWizard();
    store.users.push({ id: "ana", email: admin.email, superAdmin: false });
    await setup.makeFirstAdmin(admin);
    for (const table of [db.session, db.twoFactor, db.passkey, db.account]) expect(table.deleteMany).toHaveBeenCalledWith({ where: { userId: "ana" } });
    expect(db.user.update.mock.calls[0][0]).toMatchObject({ where: { id: "ana" }, data: { superAdmin: true, emailVerified: true, twoFactorEnabled: false } });
    expect(db.account.create.mock.calls[0][0].data).toMatchObject({ userId: "ana", password: "hash of a-long-password" });
  });
});

describe("the app", () => {
  const app = { name: "Acme", multiTenant: false, signupEnabled: false };

  it("gets its only tenant with its name and the admin in it, and sign-up as chosen", async () => {
    await openWizard(2);
    store.row!.adminId = "ana";
    await setup.saveSetupApp(app);
    expect(store.tenants).toEqual(["Acme"]);
    expect(db.tenantMember.create).toHaveBeenCalledWith({ data: { userId: "ana", tenantId: "Acme", role: "admin" } });
    expect(switchTenancy).toHaveBeenCalledWith(db, false);
    expect(db.siteConfig.update).toHaveBeenCalledWith({ where: { id: "site" }, data: { signupEnabled: false } });
    expect(saveSettings).toHaveBeenCalledWith({ APP_NAME: "Acme" }, db);
    expect(store.row).toMatchObject({ step: 3 });
  });

  it("never puts the admin in the tenant of a customer", async () => {
    db.tenant.findFirst.mockResolvedValue({ id: "customer" });
    for (const [multiTenant, tenantId] of [[true, "Acme"], [false, "customer"]] as const) {
      await openWizard(2);
      store.row!.adminId = "ana";
      await setup.saveSetupApp({ ...app, multiTenant });
      expect(db.tenantMember.create).toHaveBeenLastCalledWith({ data: { userId: "ana", tenantId, role: "admin" } });
    }
  });
});

it("closes for good in the last step, also when the admin is gone later", async () => {
  const key = await openWizard(2);
  await expect(setup.finishSetup()).rejects.toThrow("done already");
  store.row!.step = 3;
  await setup.finishSetup();
  expect(store.users).toEqual([]);
  expect(await setup.isSetUp()).toBe(true);
  expect(await setup.getSetupStep(key)).toBeNull();
  expect(await setup.createSetupLink()).toBeNull();
  await expect(setup.finishSetup()).rejects.toThrow("done already");
});
