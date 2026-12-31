import { beforeEach, describe, expect, it, vi } from "vitest";

const { env, rows, devices } = vi.hoisted(() => ({
  env: {} as Record<string, string | number | undefined>,
  rows: new Map<string, string>(),
  devices: { deleteMany: vi.fn() },
}));
vi.mock("server-only", () => ({}));
vi.mock("@/config/env", () => ({ env }));
vi.mock("next/server", () => ({ connection: async () => {} }));
vi.mock("@/lib/server/report-error", () => ({ reportError: vi.fn() }));
vi.mock("@/lib/server/prisma", () => {
  type Row = { key: string; value: string };
  const appSetting = {
    findMany: async () => [...rows].map(([key, value]) => ({ key, value })),
    findUniqueOrThrow: async ({ where }: { where: { key: string } }) => ({ key: where.key, value: rows.get(where.key) }),
    deleteMany: async ({ where }: { where: { key: { in: string[] } } }) => where.key.in.forEach((key) => rows.delete(key)),
    upsert: async ({ create }: { create: Row }) => rows.set(create.key, create.value),
    // As PostgreSQL does it: the row that is there stays.
    createMany: async ({ data }: { data: Row[] }) => data.forEach(({ key, value }) => rows.has(key) || rows.set(key, value)),
  };
  // A list of queries, or a function that gets the transaction.
  const $transaction = (work: Promise<unknown>[] | ((tx: unknown) => unknown)): unknown => (typeof work === "function" ? work({ appSetting }) : Promise.all(work));
  return { prisma: { appSetting, pushSubscription: devices, $transaction } };
});

import * as settings from "@/lib/server/settings";

const EMAIL = { SMTP_HOST: "mail.example.com", SMTP_PORT: "465", SMTP_USER: "me", SMTP_PASS: "mail-password", SMTP_FROM: "a@example.com" };

beforeEach(() => {
  rows.clear();
  devices.deleteMany.mockClear();
  for (const name of Object.keys(env)) delete env[name];
  Object.assign(env, { BETTER_AUTH_SECRET: "the-first-secret-of-this-site-0123456789", APP_URL: "https://app.example.com" });
});

describe("where a value comes from", () => {
  it("uses the database, and keeps the secret unreadable there", async () => {
    expect(await settings.getEmailSettings()).toBeNull();
    await settings.saveSettings(EMAIL);
    expect(await settings.getEmailSettings()).toEqual({ host: "mail.example.com", port: 465, user: "me", password: "mail-password", from: "a@example.com" });
    expect(JSON.stringify([...rows])).not.toContain("mail-password");
  });

  it("lets the environment win for the whole group, never a mix", async () => {
    await settings.saveSettings(EMAIL);
    env.SMTP_HOST = "other.example.com";
    expect(await settings.getEmailSettings()).toBeNull();
    const { email, storage } = await settings.getSettingsStatus();
    expect(email).toMatchObject({ source: "environment", missing: ["SMTP_USER", "SMTP_PASS", "SMTP_FROM"], values: { SMTP_HOST: "other.example.com" } });
    expect(storage.source).toBe("none");
    Object.assign(env, { SMTP_USER: "u", SMTP_PASS: "from-env", SMTP_FROM: "b@example.com" });
    expect(await settings.getEmailSettings()).toEqual({ host: "other.example.com", port: 587, user: "u", password: "from-env", from: "b@example.com" });
  });

  it("does not need the public address of the file storage", async () => {
    await settings.saveSettings({ R2_ACCOUNT_ID: "acc", R2_ACCESS_KEY_ID: "id", R2_SECRET_ACCESS_KEY: "key", R2_BUCKET_NAME: "files" });
    expect(await settings.getStorageSettings()).toMatchObject({ bucket: "files", secretAccessKey: "key", publicUrl: undefined });
  });

  it("never gives a secret to a screen", async () => {
    await settings.saveSettings(EMAIL);
    const status = await settings.getSettingsStatus();
    expect(status.email).toMatchObject({ source: "database", isComplete: true });
    expect(JSON.stringify(status)).not.toMatch(/mail-password|SMTP_PASS/);
  });
});

it("asks for a secret again after another BETTER_AUTH_SECRET, and works once it is there", async () => {
  await settings.saveSettings(EMAIL);
  await settings.getPushKeys();
  env.BETTER_AUTH_SECRET = "another-secret-of-this-site-0123456789012";
  expect(await settings.getEmailSettings()).toBeNull();
  expect(await settings.getPushKeys()).toBeNull();
  const status = await settings.getSettingsStatus();
  expect(status.email).toMatchObject({ unreadable: ["SMTP_PASS"], isComplete: false });
  expect(status.push.isUnreadable).toBe(true);
  await settings.saveSettings({ SMTP_PASS: "again" });
  expect((await settings.getEmailSettings())?.password).toBe("again");
});

describe("app name", () => {
  it("is the one of the code until one is saved", async () => {
    expect(await settings.getAppName()).toBe("Omni Jumphost");
    await settings.saveSettings({ APP_NAME: "Acme" });
    expect(await settings.getAppName()).toBe("Acme");
  });
});

describe("push keys", () => {
  it("are one pair, also when two servers need them at the same moment", async () => {
    const [first, second] = await Promise.all([settings.getPushKeys(), settings.getPushKeys()]);
    expect(first?.publicKey).toBeTruthy();
    expect(second).toEqual(first);
    expect(await settings.getPushKeys()).toEqual(first);
    expect(rows.get("VAPID_KEYS")).not.toContain(first!.privateKey);
    expect(first?.subject).toBe("https://app.example.com");
  });

  it("have an address that push services take, also on a computer of a developer", async () => {
    env.APP_URL = "http://localhost:3000";
    expect((await settings.getPushKeys())?.subject).toBe("mailto:push@example.com");
  });

  it("come from the environment when they are there, and new ones end every device", async () => {
    const own = await settings.getPushKeys();
    await settings.replacePushKeys();
    expect((await settings.getPushKeys())?.publicKey).not.toBe(own?.publicKey);
    expect(devices.deleteMany).toHaveBeenCalledOnce();
    Object.assign(env, { VAPID_PUBLIC_KEY: "public", VAPID_PRIVATE_KEY: "private", VAPID_SUBJECT: "mailto:a@example.com" });
    expect(await settings.getPushKeys()).toEqual({ publicKey: "public", privateKey: "private", subject: "mailto:a@example.com" });
  });
});
