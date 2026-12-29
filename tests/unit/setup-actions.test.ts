import { beforeEach, expect, it, vi } from "vitest";

const { jar, service, sendTest, signIn, settings } = vi.hoisted(() => ({
  jar: { get: vi.fn(), set: vi.fn(), delete: vi.fn() },
  service: { openSetup: vi.fn(), getSetupStep: vi.fn(), makeFirstAdmin: vi.fn(), saveSetupApp: vi.fn(), finishSetup: vi.fn() },
  sendTest: vi.fn(),
  signIn: vi.fn(),
  settings: { planChange: vi.fn(), saveSettings: vi.fn(), getEmailSettings: vi.fn(), toEmailSettings: (values: object) => values },
}));
vi.mock("next/cache", () => ({ revalidatePath: vi.fn() }));
vi.mock("next/headers", () => ({ headers: async () => new Headers(), cookies: async () => jar }));
vi.mock("next/navigation", () => ({ redirect: (path: string) => { throw new Error(`REDIRECT ${path}`); } }));
vi.mock("@/config/env", () => ({ env: { APP_URL: "https://app.example.com" } }));
vi.mock("@/lib/server/action-helpers", () => ({ showRules: (change: () => unknown) => change() }));
vi.mock("@/lib/server/better-auth", () => ({ auth: { api: { signInEmail: signIn } } }));
vi.mock("@/lib/server/email", () => ({ sendTestEmail: sendTest }));
vi.mock("@/lib/server/rate-limit", async () => (await import("./mocks")).rateLimitMock({ checkRateLimit: async () => ({ allowed: true }) }));
vi.mock("@/lib/server/report-error", () => ({ reportError: vi.fn() }));
vi.mock("@/lib/server/services/security-log.service", async () => (await import("./mocks")).securityLogMock({ logSecurity: vi.fn() }));
vi.mock("@/lib/server/services/setup.service", () => ({ ...service, SETUP_STEPS: { account: 1, app: 2, email: 3 }, LINK_ENDED: "This link does not work any more." }));
vi.mock("@/lib/server/settings", () => settings);

import * as actions from "@/lib/server/setup-actions";

const form = (values: Record<string, string>) => {
  const data = new FormData();
  for (const [name, value] of Object.entries(values)) data.set(name, value);
  return data;
};
const ana = { id: "ana", email: "ana@example.com" };
const ACCOUNT = { email: "ana@example.com", password: "a-long-password" };
const APP = { name: "Acme", audience: "team", signup: "invited" };
const EMAIL = { SMTP_HOST: "mail.example.com", SMTP_PORT: "587", SMTP_USER: "me", SMTP_PASS: "secret", SMTP_FROM: "a@example.com" };
const calls = [
  [1, () => actions.createAdmin(form(ACCOUNT))],
  [2, () => actions.saveApp(form(APP))],
  [3, () => actions.saveSetupEmail(form(EMAIL))],
  [3, () => actions.sendSetupTest()],
  [3, () => actions.closeSetup()],
] as const;

beforeEach(() => {
  vi.resetAllMocks();
  jar.get.mockReturnValue({ value: "browser-key" });
  settings.planChange.mockResolvedValue({ change: { SMTP_HOST: "mail.example.com" }, after: EMAIL });
  sendTest.mockResolvedValue(null);
});

it("refuses every action without a valid key, or in another step, and changes nothing", async () => {
  for (const [step, call] of calls) {
    service.getSetupStep.mockResolvedValue(null);
    expect(await call()).toMatchObject({ error: expect.stringContaining("does not work any more") });
    service.getSetupStep.mockResolvedValue({ step: step === 3 ? 1 : step + 1, admin: ana });
    expect(await call()).toMatchObject({ error: expect.stringContaining("done already") });
  }
  for (const change of [service.makeFirstAdmin, service.saveSetupApp, service.finishSetup, settings.saveSettings, sendTest]) {
    expect(change).not.toHaveBeenCalled();
  }
  expect(service.getSetupStep).toHaveBeenCalledWith("browser-key");
});

it("gives a cookie that scripts cannot read, only for the right key", async () => {
  service.openSetup.mockResolvedValueOnce(null);
  expect(await actions.openSetupLink(form({ key: "wrong" }))).toHaveProperty("error");
  expect(jar.set).not.toHaveBeenCalled();
  const expires = new Date();
  service.openSetup.mockResolvedValueOnce({ browserKey: "new-key", expiresAt: expires });
  expect(await actions.openSetupLink(form({ key: "right" }))).toEqual({ success: true });
  expect(jar.set).toHaveBeenCalledWith("setup", "new-key", { httpOnly: true, sameSite: "lax", secure: true, path: "/setup", expires });
});

it("goes on when signing in fails after the admin was made", async () => {
  service.getSetupStep.mockResolvedValue({ step: 1, admin: null });
  signIn.mockRejectedValue(new Error("down"));
  expect(await actions.createAdmin(form(ACCOUNT))).toEqual({ success: true });
  expect(service.makeFirstAdmin).toHaveBeenCalledWith(ACCOUNT);
});

it.each([
  [{}, { multiTenant: false, signupEnabled: false }],
  [{ signup: "anyone" }, { multiTenant: false, signupEnabled: true }],
  [{ audience: "customers" }, { multiTenant: true, signupEnabled: false }],
])("keeps who the app is for apart from who can sign up: %o", async (choice, expected) => {
  service.getSetupStep.mockResolvedValue({ step: 2, admin: ana });
  expect(await actions.saveApp(form({ ...APP, ...choice }))).toEqual({ success: true });
  expect(service.saveSetupApp).toHaveBeenCalledWith({ name: "Acme", ...expected });
});

it("sends the test to the admin with the new values, and says why it failed", async () => {
  service.getSetupStep.mockResolvedValue({ step: 3, admin: ana });
  expect(await actions.saveSetupEmail(form(EMAIL))).toEqual({ success: true });
  expect(sendTest).toHaveBeenCalledWith("ana@example.com", EMAIL);
  sendTest.mockResolvedValue("The mail server refused the user or password.");
  expect(await actions.saveSetupEmail(form(EMAIL))).toEqual({ error: "The mail server refused the user or password." });
  await expect(actions.closeSetup()).rejects.toThrow("REDIRECT /dashboard");
  expect(service.finishSetup).toHaveBeenCalledTimes(1);
  expect(jar.delete).toHaveBeenCalledWith({ name: "setup", path: "/setup" });
});
