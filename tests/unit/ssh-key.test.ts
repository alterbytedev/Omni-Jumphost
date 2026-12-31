import { createPrivateKey, generateKeyPairSync } from "node:crypto";
import { createRequire } from "node:module";
import { existsSync } from "node:fs";
import { resolve } from "node:path";
import { beforeEach, describe, expect, it, vi } from "vitest";

const { db, logActivity } = vi.hoisted(() => ({
  db: { sshKey: { findMany: vi.fn(), findFirst: vi.fn(), create: vi.fn(), deleteMany: vi.fn() } },
  logActivity: vi.fn(),
}));

vi.mock("@/config/env", async (load) => {
  const { env } = await load<typeof import("@/config/env")>();
  return { env: { ...env, VAULT_KEY: Buffer.alloc(32, 7).toString("base64") } };
});
vi.mock("@/lib/server/prisma", () => ({ prisma: db }));
vi.mock("@/lib/server/services/activity.service", () => ({ logActivity }));

import * as service from "@/lib/server/services/ssh-key.service";
import { newKeyPair, publicKeyOf } from "@/lib/server/ssh-key";
import { open } from "@/lib/server/vault";

const ctx = { tenant: { id: "mine" }, user: { id: "me", email: "me@example.com" } };
const withoutComment = (line: string) => line.split(" ").slice(0, 2).join(" ");

/** The library that the gateway signs in with, when its packages are installed. */
const ssh2Path = resolve("services/gateway/node_modules/ssh2");
const ssh2 = existsSync(ssh2Path) ? (createRequire(import.meta.url)(ssh2Path) as { utils: { parseKey(key: string, passphrase?: string): Error | { getPublicSSH(): Buffer } } }) : null;

beforeEach(() => {
  vi.resetAllMocks();
});

describe("a generated key", () => {
  it.each(["ed25519", "rsa"] as const)("of type %s has a public line that matches it", async (type) => {
    const { privateKey, publicKey } = await newKeyPair(type, "NOC team");
    expect(publicKey).toMatch(new RegExp(`^ssh-${type} [A-Za-z0-9+/=]+ NOC-team$`));
    expect(withoutComment(publicKeyOf(privateKey, "", "x")!)).toBe(withoutComment(publicKey));
  });

  it.skipIf(!ssh2).each(["ed25519", "rsa"] as const)("of type %s is read by the gateway", async (type) => {
    const { privateKey, publicKey } = await newKeyPair(type, "NOC");
    const parsed = ssh2!.utils.parseKey(privateKey);
    expect(parsed).not.toBeInstanceOf(Error);
    expect((parsed as { getPublicSSH(): Buffer }).getPublicSSH().toString("base64")).toBe(publicKey.split(" ")[1]);
  });
});

describe("a brought key", () => {
  it("of PEM needs the right passphrase", () => {
    const { privateKey } = generateKeyPairSync("ec", { namedCurve: "P-256" });
    const locked = privateKey.export({ type: "pkcs8", format: "pem", cipher: "aes-256-cbc", passphrase: "open sesame" }).toString();
    expect(() => createPrivateKey({ key: locked, passphrase: "open sesame" })).not.toThrow();
    expect(publicKeyOf(locked, "open sesame", "a")).toMatch(/^ecdsa-sha2-nistp256 /);
    expect(publicKeyOf(locked, "wrong", "a")).toBeNull();
    expect(publicKeyOf("-----BEGIN OPENSSH PRIVATE KEY-----\nbm8=\n-----END OPENSSH PRIVATE KEY-----", "", "a")).toBeNull();
  });

  it("is saved encrypted, with its public key", async () => {
    const { privateKey, publicKey } = await newKeyPair("ed25519", "Mine");
    const result = await service.createSshKey(ctx, { name: "Mine", source: "import", privateKey });
    expect(result).toMatchObject({ publicKey });
    const [{ data }] = db.sshKey.create.mock.calls[0];
    expect(data.tenantId).toBe("mine");
    expect(data.secret).not.toContain("PRIVATE KEY");
    expect(JSON.parse(open(data.id, data.secret)!)).toEqual({ key: privateKey, passphrase: "" });
    expect(JSON.stringify(logActivity.mock.calls)).not.toContain("PRIVATE KEY");
  });

  it("is refused when it cannot be read", async () => {
    expect(await service.createSshKey(ctx, { name: "Bad", source: "import", privateKey: "nonsense" })).toBe("unreadable");
    expect(db.sshKey.create).not.toHaveBeenCalled();
  });
});

describe("the list of keys", () => {
  it("is of one tenant, without private keys", async () => {
    db.sshKey.findMany.mockResolvedValue([{ id: "k1", name: "NOC", publicKey: "ssh-ed25519 AAAA", _count: { hosts: 2 } }]);
    expect(await service.listSshKeys("mine")).toEqual([{ id: "k1", name: "NOC", publicKey: "ssh-ed25519 AAAA", hosts: 2 }]);
    const [{ where, select }] = db.sshKey.findMany.mock.calls[0];
    expect(where).toEqual({ tenantId: "mine" });
    expect(select).not.toHaveProperty("secret");
  });

  it("deletes only a key of this tenant that no host uses", async () => {
    db.sshKey.findFirst.mockResolvedValue({ name: "NOC" });
    db.sshKey.deleteMany.mockResolvedValue({ count: 0 });
    expect(await service.deleteSshKey(ctx, "k1")).toBe(false);
    expect(db.sshKey.deleteMany.mock.calls[0][0].where).toEqual({ id: "k1", tenantId: "mine", hosts: { none: {} } });
    expect(logActivity).not.toHaveBeenCalled();
    db.sshKey.findFirst.mockResolvedValue(null);
    expect(await service.deleteSshKey(ctx, "other")).toBe(false);
  });
});
