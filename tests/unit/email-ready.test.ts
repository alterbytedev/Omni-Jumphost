import { beforeEach, describe, expect, it, vi } from "vitest";

const { env, saved, sendMail, createTransport } = vi.hoisted(() => {
  const sendMail = vi.fn();
  return {
    env: { isProduction: true, APP_URL: "https://app.example.com" },
    saved: { settings: null as object | null },
    sendMail,
    createTransport: vi.fn((options: object) => ({ sendMail, options })),
  };
});
vi.mock("server-only", () => ({}));
vi.mock("nodemailer", () => ({ default: { createTransport } }));
vi.mock("@/config/env", () => ({ env }));
vi.mock("@/lib/server/report-error", () => ({ reportError: vi.fn() }));
vi.mock("@/lib/server/settings", () => ({ getEmailSettings: async () => saved.settings, readAppName: async () => "Acme <b>" }));

import { isEmailReady, sendTestEmail, sendWelcomeEmail } from "@/lib/server/email";
import { reportError } from "@/lib/server/report-error";

const settings = { host: "mail.example.com", port: 465, user: "u", password: "p", from: "noreply@acme.com" };

beforeEach(() => {
  vi.clearAllMocks();
  sendMail.mockResolvedValue({});
  saved.settings = settings;
  env.isProduction = true;
});

describe("a deployed site", () => {
  it("is only ready with settings, and does not send without", async () => {
    expect(await isEmailReady()).toBe(true);
    saved.settings = null;
    expect(await isEmailReady()).toBe(false);
    expect(await sendWelcomeEmail("a@example.com", "https://link")).toBe(false);
    expect(reportError).toHaveBeenCalledOnce();
    expect(sendMail).not.toHaveBeenCalled();
  });

  it("sends with the settings of that moment, and the name of the app", async () => {
    expect(await sendWelcomeEmail("a@example.com", "https://link")).toBe(true);
    saved.settings = { ...settings, host: "other.example.com", port: 587 };
    await sendWelcomeEmail("a@example.com", "https://link");
    expect(createTransport.mock.calls.map(([options]) => options)).toMatchObject([
      { host: "mail.example.com", secure: true },
      { host: "other.example.com", secure: false },
    ]);
    const { subject, html } = sendMail.mock.calls[0][0];
    expect(subject).toBe("Your account at Acme <b>");
    expect(html).not.toContain("Acme <b>");
  });
});

it("a test says why it failed in our own words, and is not in the error log", async () => {
  expect(await sendTestEmail("a@example.com", settings)).toBeNull();
  for (const [code, text] of [["EAUTH", "user or password"], ["EENVELOPE", "sender"], ["ECONNECTION", "could not be reached"]]) {
    sendMail.mockRejectedValue(Object.assign(new Error("535 secret-user"), { code }));
    const reason = await sendTestEmail("a@example.com", settings);
    expect(reason).toContain(text);
    expect(reason).not.toContain("secret-user");
  }
  expect(reportError).not.toHaveBeenCalled();
});
