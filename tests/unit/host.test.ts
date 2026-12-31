import { beforeEach, describe, expect, it, vi } from "vitest";

const { db, asked, logActivity } = vi.hoisted(() => ({
  db: { host: { findMany: vi.fn(), findFirst: vi.fn(), count: vi.fn(), create: vi.fn(), createMany: vi.fn(), updateMany: vi.fn(), deleteMany: vi.fn() }, sshKey: { count: vi.fn() } },
  asked: vi.fn(),
  logActivity: vi.fn(),
}));
const TENANT = "mine";

vi.mock("@/config/env", async (load) => {
  const { env } = await load<typeof import("@/config/env")>();
  return { env: { ...env, VAULT_KEY: Buffer.alloc(32, 7).toString("base64") } };
});
vi.mock("@/lib/server/prisma", () => ({ prisma: db }));
vi.mock("next/cache", () => ({ revalidatePath: vi.fn() }));
vi.mock("@/lib/server/services/activity.service", () => ({ logActivity }));
vi.mock("@/lib/server/tenant", () => ({ getActiveTenant: async () => ({ id: TENANT }) }));
// The guards have their own tests; here they only say which permission is asked.
vi.mock("@/lib/server/action-helpers", () => ({
  withActionPermission: async (permissions: string[], run: (user: { id: string }) => unknown) => (asked(permissions), run({ id: "me" })),
}));

import * as actions from "@/lib/server/host-actions";
import * as service from "@/lib/server/services/host.service";
import { open, seal } from "@/lib/server/vault";

const ctx = { tenant: { id: TENANT }, user: { id: "me", email: "me@example.com" } };
const saved = { id: "h1", name: "Core", folder: "Jakarta", protocol: "ssh", address: "10.0.0.9", port: 22, username: "ops", oldAlgorithms: false, askLogin: false, notes: null };
const input = { name: "Core", folder: "Jakarta", protocol: "ssh" as const, address: "10.0.0.9", port: 22, username: "ops", oldAlgorithms: false, askLogin: false };
const form = (changed: Record<string, string> = {}) => {
  const data = new FormData();
  Object.entries({ name: "Core", folder: " Jakarta / Switches/", protocol: "ssh", address: "10.0.0.9", port: "", username: "ops", password: "very-secret", notes: "", ...changed })
    .forEach(([name, value]) => data.set(name, value));
  return data;
};

beforeEach(() => {
  vi.resetAllMocks();
  // The password comes only when it is asked for, as from the database.
  db.host.findFirst.mockImplementation(async ({ select }) => (select.secret ? { ...saved, secret: seal("h1", "very-secret") } : saved));
  db.host.updateMany.mockResolvedValue({ count: 1 });
  db.host.deleteMany.mockResolvedValue({ count: 1 });
  db.host.createMany.mockResolvedValue({ count: 0 });
  db.sshKey.count.mockResolvedValue(1);
});

describe("the vault", () => {
  it("reads a password back only for the same host", () => {
    const sealed = seal("h1", "very-secret é");
    expect(sealed).not.toContain("secret");
    expect(open("h1", sealed)).toBe("very-secret é");
    expect(open("h2", sealed)).toBeNull();
    expect(open("h1", "v1.a.b.c")).toBeNull();
  });
});

const KEY = "-----BEGIN OPENSSH PRIVATE KEY-----\nb3BlbnNzaC1rZXktdjE\n-----END OPENSSH PRIVATE KEY-----";

describe("an SSH key", () => {
  /** A saved host that signs in with a key, and with no password. */
  const withKey = () => db.host.findFirst.mockImplementation(async ({ select }) => ({
    ...saved,
    ...(select.secret && { secret: seal("h1", ""), sshKey: { id: "k1", secret: seal("k1", JSON.stringify({ key: KEY, passphrase: "open sesame" })) } }),
    sshKeyId: "k1",
  }));

  it("is chosen instead of a password", async () => {
    expect(await actions.addHost(form({ password: "", sshKeyId: "k1" }))).toEqual({ success: true });
    expect(db.host.create.mock.calls[0][0].data.sshKeyId).toBe("k1");
    expect(db.sshKey.count).toHaveBeenCalledWith({ where: { id: "k1", tenantId: TENANT } });
  });

  it("of another tenant is refused", async () => {
    db.sshKey.count.mockResolvedValue(0);
    expect(await actions.addHost(form({ sshKeyId: "theirs" }))).toMatchObject({ fieldErrors: { sshKeyId: expect.any(String) } });
    expect(await service.updateHost(ctx, "h1", { ...input, sshKeyId: "theirs" })).toBe("key");
    expect(db.host.create).not.toHaveBeenCalled();
    expect(db.host.updateMany).not.toHaveBeenCalled();
  });

  it("never comes back to a form, only to the gateway", async () => {
    withKey();
    const details = await service.readHost(TENANT, "h1");
    expect(details?.sshKeyId).toBe("k1");
    expect(JSON.stringify(details)).not.toContain("PRIVATE KEY");
    expect(await service.readLogin(TENANT, "h1")).toMatchObject({ privateKey: KEY, passphrase: "open sesame" });
  });

  it("stays on another change, and goes only when something else signs in", async () => {
    withKey();
    expect(await service.updateHost(ctx, "h1", { ...input, name: "New" })).toBe("saved");
    expect(db.host.updateMany.mock.calls[0][0].data).not.toHaveProperty("sshKeyId");
    expect(await service.updateHost(ctx, "h1", { ...input, sshKeyId: "" })).toBe("password");
    expect(await service.updateHost(ctx, "h1", { ...input, sshKeyId: "", password: "x" })).toBe("saved");
    expect(db.host.updateMany.mock.calls[1][0].data.sshKeyId).toBeNull();
  });

  it("goes when the host is no SSH host any more", async () => {
    withKey();
    expect(await service.updateHost(ctx, "h1", { ...input, protocol: "rdp", port: 3389, password: "x" })).toBe("saved");
    expect(db.host.updateMany.mock.calls[0][0].data.sshKeyId).toBeNull();
  });
});

describe("hosts", () => {
  it("are listed for one tenant, without address or login", async () => {
    db.host.findMany.mockResolvedValue([{ id: "h1", name: "Core", folder: "", protocol: "ssh", oldAlgorithms: false, askLogin: false }]);
    expect(await service.listHosts(TENANT, { userId: "me", seesAll: true })).toEqual([{ id: "h1", label: "Core", folder: "", type: "ssh", oldAlgorithms: false }]);
    const [{ where, select }] = db.host.findMany.mock.calls[0];
    expect(where).toEqual({ tenantId: TENANT });
    expect(Object.keys(select)).not.toEqual(expect.arrayContaining(["address"]));
    expect(Object.keys(select)).not.toContain("secret");
  });

  it("are added with the password encrypted, the port of the protocol and a tidy folder", async () => {
    expect(await actions.addHost(form())).toEqual({ success: true });
    const [{ data }] = db.host.create.mock.calls[0];
    expect(data).toMatchObject({ tenantId: TENANT, port: 22, folder: "Jakarta/Switches" });
    expect(JSON.stringify(data)).not.toContain("very-secret");
    expect(open(data.id, data.secret)).toBe("very-secret");
    expect(JSON.stringify(logActivity.mock.calls)).not.toContain("very-secret");
  });

  it("need a password to be added", async () => {
    expect(await actions.addHost(form({ password: "" }))).toMatchObject({ fieldErrors: { password: expect.any(String) } });
    expect(db.host.create).not.toHaveBeenCalled();
  });

  it("that ask at each connect save no password, and need no username", async () => {
    expect(await actions.addHost(form({ askLogin: "on", username: "", password: "" }))).toEqual({ success: true });
    const [{ data }] = db.host.create.mock.calls[0];
    expect(data).toMatchObject({ askLogin: true, username: "" });
    expect(open(data.id, data.secret)).toBe("");
  });

  it("drop the saved password when they start to ask, and need a new one when they stop", async () => {
    expect(await service.updateHost(ctx, "h1", { ...input, askLogin: true })).toBe("saved");
    expect(open("h1", db.host.updateMany.mock.calls[0][0].data.secret)).toBe("");
    db.host.findFirst.mockResolvedValue({ ...saved, askLogin: true });
    expect(await service.updateHost(ctx, "h1", input)).toBe("password");
    expect(await service.updateHost(ctx, "h1", { ...input, password: "new" })).toBe("saved");
  });

  it("for telnet need no username and no password", async () => {
    expect(await actions.addHost(form({ protocol: "telnet", username: "", password: "" }))).toEqual({ success: true });
    expect(db.host.create.mock.calls[0][0].data).toMatchObject({ protocol: "telnet", username: "" });
    expect(await actions.addHost(form({ username: "" }))).toMatchObject({ fieldErrors: { username: expect.any(String) } });
  });

  it("without a saved password, as telnet may be, move without asking for one", async () => {
    db.host.findFirst.mockImplementation(async ({ select }) => (select.secret ? { ...saved, protocol: "telnet", secret: seal("h1", "") } : saved));
    expect(await service.updateHost(ctx, "h1", { ...input, protocol: "telnet", address: "10.6.6.6" })).toBe("saved");
  });

  it("keep the saved password when the login goes to the same place", async () => {
    expect(await service.updateHost(ctx, "h1", { ...input, name: "Core 2" })).toBe("saved");
    expect(db.host.updateMany.mock.calls[0][0].data).not.toHaveProperty("secret");
  });

  it.each([{ address: "10.6.6.6" }, { port: 2222 }, { username: "root" }, { protocol: "rdp" as const }])("ask the password again for %o", async (change) => {
    expect(await service.updateHost(ctx, "h1", { ...input, ...change })).toBe("password");
    expect(db.host.updateMany).not.toHaveBeenCalled();
    expect(await service.updateHost(ctx, "h1", { ...input, ...change, password: "new" })).toBe("saved");
  });

  it("of another tenant cannot be read, changed or deleted", async () => {
    db.host.findFirst.mockResolvedValue(null);
    expect(await service.readHost(TENANT, "other")).toBeNull();
    expect(await service.readLogin(TENANT, "other")).toBeNull();
    expect(await service.updateHost(ctx, "other", input)).toBe("missing");
    expect(await service.deleteHost(ctx, "other")).toBe(false);
    expect(db.host.findFirst.mock.calls.every(([{ where }]) => where.tenantId === TENANT)).toBe(true);
    expect(db.host.deleteMany).not.toHaveBeenCalled();
    expect(logActivity).not.toHaveBeenCalled();
  });

  it("are imported into an empty list only", async () => {
    const target = { id: "T", label: "Test", folder: "", type: "ssh" as const, host: "ssh-test", port: 22, username: "demo", password: "very-secret", oldAlgorithms: false };
    db.host.count.mockResolvedValue(1);
    expect(await service.importHosts(ctx, [target])).toBe(0);
    db.host.count.mockResolvedValue(0);
    db.host.createMany.mockResolvedValue({ count: 1 });
    expect(await service.importHosts(ctx, [target])).toBe(1);
    expect(JSON.stringify(db.host.createMany.mock.calls)).not.toContain("very-secret");
  });

  it("are only managed with the permission for it", async () => {
    await actions.addHost(form());
    await actions.updateHost("h1", form());
    await actions.deleteHost("h1");
    await actions.loadHost("h1");
    await actions.importHosts();
    expect(asked.mock.calls).toEqual(Array(5).fill([["hosts:manage"]]));
  });
});
