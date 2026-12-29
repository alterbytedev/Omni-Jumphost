import { beforeEach, describe, expect, it, vi } from "vitest";

const { person, verify, log, sendTest, limit } = vi.hoisted(() => ({
  person: { allowed: true },
  verify: vi.fn(),
  log: vi.fn(),
  sendTest: vi.fn(),
  limit: vi.fn(),
}));
vi.mock("server-only", () => ({}));
vi.mock("next/cache", () => ({ revalidatePath: vi.fn() }));
vi.mock("next/headers", () => ({ headers: async () => new Headers() }));
vi.mock("@/lib/server/report-error", () => ({ reportError: vi.fn() }));
vi.mock("@/lib/server/better-auth", () => ({ auth: { api: { verifyPassword: verify } } }));
vi.mock("@/lib/server/email", () => ({ sendTestEmail: sendTest }));
vi.mock("@/lib/server/rate-limit", async () => (await import("./mocks")).rateLimitMock({ checkRateLimit: limit }));
vi.mock("@/lib/server/services/security-log.service", async () => (await import("./mocks")).securityLogMock({ logSecurity: log }));
vi.mock("@/lib/server/action-helpers", () => ({
  withActionPermission: async (permissions: string[], run: (user: object) => unknown) => {
    if (!person.allowed || permissions.join() !== "platform:site") throw new Error("REDIRECT /forbidden");
    return run({ id: "admin", email: "admin@example.com" });
  },
}));
const { env, rows } = vi.hoisted(() => ({ env: {} as Record<string, string | undefined>, rows: new Map<string, string>() }));
vi.mock("@/config/env", () => ({ env }));
vi.mock("@/lib/server/prisma", () => {
  const prisma = {
    appSetting: {
      findMany: async () => [...rows].map(([key, value]) => ({ key, value })),
      deleteMany: async ({ where }: { where: { key: { in: string[] } } }) => where.key.in.forEach((key) => rows.delete(key)),
      upsert: async ({ create }: { create: { key: string; value: string } }) => rows.set(create.key, create.value),
    },
    pushSubscription: { deleteMany: vi.fn() },
    $transaction: (run: (tx: unknown) => unknown): unknown => run(prisma),
  };
  return { prisma };
});

import { APIError } from "better-auth";
import * as actions from "@/lib/server/settings-actions";
import { getEmailSettings, saveSettings } from "@/lib/server/settings";

const form = (values: Record<string, string>) => {
  const data = new FormData();
  for (const [name, value] of Object.entries(values)) data.set(name, value);
  return data;
};
const EMAIL = { SMTP_HOST: "mail.example.com", SMTP_PORT: "587", SMTP_USER: "me", SMTP_FROM: "a@example.com" };
const STORAGE = { R2_ACCOUNT_ID: "acc", R2_ACCESS_KEY_ID: "id", R2_SECRET_ACCESS_KEY: "key", R2_BUCKET_NAME: "files" };
const password = "my-own-password";

beforeEach(async () => {
  vi.clearAllMocks();
  rows.clear();
  person.allowed = true;
  limit.mockResolvedValue({ allowed: true });
  for (const name of Object.keys(env)) delete env[name];
  Object.assign(env, { BETTER_AUTH_SECRET: "the-first-secret-of-this-site-0123456789", APP_URL: "https://app.example.com" });
  verify.mockImplementation(async ({ body }: { body: { password: string } }) => {
    if (body.password !== password) throw new APIError("BAD_REQUEST", { message: "Invalid password" });
  });
  await saveSettings({ ...EMAIL, SMTP_PASS: "saved-secret" });
});

describe("saving email", () => {
  it("keeps the secret when the field is empty, and writes names but no values to the log", async () => {
    expect(await actions.saveEmailSettings(form({ ...EMAIL, SMTP_FROM: "b@example.com", SMTP_PASS: "", password }))).toEqual({ success: true });
    expect(await getEmailSettings()).toMatchObject({ from: "b@example.com", password: "saved-secret" });
    expect(await actions.saveEmailSettings(form({ ...EMAIL, SMTP_PASS: "new-secret", password }))).toEqual({ success: true });
    expect(log.mock.calls.map(([action, , more]) => [action, more.detail])).toEqual([
      ["settings.changed", "SMTP_FROM"],
      ["settings.changed", "SMTP_PASS, SMTP_FROM"],
    ]);
    expect(JSON.stringify(log.mock.calls)).not.toMatch(/new-secret|my-own-password|b@example/);
  });

  it.each([{ SMTP_HOST: "evil.example.com" }, { SMTP_PORT: "2525" }])("asks for the secret again for another server: %o", async (other) => {
    const result = await actions.saveEmailSettings(form({ ...EMAIL, ...other, SMTP_PASS: "", password }));
    expect(result).toMatchObject({ fieldErrors: { SMTP_PASS: expect.stringContaining("again") } });
    expect(await getEmailSettings()).toMatchObject({ host: "mail.example.com", port: 587 });
  });

  it("saves nothing with a wrong password of the person, or too many of them", async () => {
    const attempt = form({ ...EMAIL, SMTP_PASS: "new-secret", password: "wrong" });
    expect(await actions.saveEmailSettings(attempt)).toMatchObject({ fieldErrors: { password: "This is not your password" } });
    verify.mockRejectedValue(new APIError("TOO_MANY_REQUESTS", { message: "Too many attempts." }));
    expect(await actions.saveEmailSettings(attempt)).toMatchObject({ fieldErrors: { password: "Too many attempts." } });
    expect((await getEmailSettings())?.password).toBe("saved-secret");
    expect(log).not.toHaveBeenCalled();
  });

  it("is refused while the environment sets it", async () => {
    env.SMTP_HOST = "env.example.com";
    expect(await actions.saveEmailSettings(form({ ...EMAIL, SMTP_PASS: "x", password }))).toMatchObject({ error: expect.stringContaining("environment") });
    expect(await actions.removeConnection("email", form({ password }))).toMatchObject({ error: expect.stringContaining("environment") });
  });

  it("takes a name before the sender, and no address where a host belongs", async () => {
    expect(await actions.saveEmailSettings(form({ ...EMAIL, SMTP_FROM: "Acme <a@example.com>", password }))).toEqual({ success: true });
    for (const wrong of [{ SMTP_HOST: "https://mail.example.com" }, { SMTP_FROM: "a@example.com\r\nBcc: b@example.com" }, { SMTP_PORT: "0" }]) {
      expect(await actions.saveEmailSettings(form({ ...EMAIL, ...wrong, password })), JSON.stringify(wrong)).toHaveProperty("fieldErrors");
    }
  });
});

it("asks for the storage secret again for another account or key, and only takes an account ID", async () => {
  expect(await actions.saveStorageSettings(form({ ...STORAGE, password }))).toEqual({ success: true });
  for (const other of [{ R2_ACCOUNT_ID: "other" }, { R2_ACCESS_KEY_ID: "other" }]) {
    expect(await actions.saveStorageSettings(form({ ...STORAGE, ...other, R2_SECRET_ACCESS_KEY: "", password }))).toHaveProperty("fieldErrors.R2_SECRET_ACCESS_KEY");
  }
  expect(await actions.saveStorageSettings(form({ ...STORAGE, R2_ACCOUNT_ID: "evil.example.com/", password }))).toHaveProperty("fieldErrors.R2_ACCOUNT_ID");
});

it("removes email only with the password of the person", async () => {
  expect(await actions.removeConnection("email", form({ password: "wrong" }))).toHaveProperty("fieldErrors.password");
  expect(await getEmailSettings()).not.toBeNull();
  expect(await actions.removeConnection("email", form({ password }))).toEqual({ success: true });
  expect(rows.size).toBe(0);
});

it("sends a test to the person, and says why it failed", async () => {
  sendTest.mockResolvedValueOnce(null).mockResolvedValueOnce("The mail server could not be reached.");
  expect(await actions.sendTestEmailToMe()).toEqual({ success: true });
  expect(sendTest).toHaveBeenCalledWith("admin@example.com", expect.objectContaining({ host: "mail.example.com" }));
  expect(await actions.sendTestEmailToMe()).toEqual({ error: "The mail server could not be reached." });
  limit.mockResolvedValue({ allowed: false });
  expect(await actions.sendTestEmailToMe()).toMatchObject({ error: expect.stringContaining("Too many") });
});

it("refuses everyone but a super admin", async () => {
  person.allowed = false;
  for (const action of [actions.saveAppName, actions.saveEmailSettings, actions.saveStorageSettings, actions.makePushKeys, actions.sendTestEmailToMe]) {
    await expect(action(form({}))).rejects.toThrow("/forbidden");
  }
  await expect(actions.removeConnection("email", form({}))).rejects.toThrow("/forbidden");
});
