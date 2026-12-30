import { beforeEach, describe, expect, it, vi } from "vitest";

const { service, signInEmail, logSecurity } = vi.hoisted(() => ({
  service: { isSetUp: vi.fn(), makeFirstAdmin: vi.fn() },
  signInEmail: vi.fn(),
  logSecurity: vi.fn(),
}));
vi.mock("next/headers", () => ({ headers: async () => new Headers() }));
vi.mock("next/navigation", () => ({
  redirect: (path: string) => {
    throw new Error(`REDIRECT ${path}`);
  },
}));
vi.mock("@/lib/server/better-auth", () => ({ auth: { api: { signInEmail } } }));
vi.mock("@/lib/server/report-error", () => ({ reportError: vi.fn() }));
vi.mock("@/lib/server/services/security-log.service", () => ({ logSecurity }));
vi.mock("@/lib/server/services/setup.service", () => service);

import { createAdmin } from "@/lib/server/setup-actions";

const ACCOUNT = { email: "ana@example.com", password: "a-long-password" };
function form(values: Record<string, string>) {
  const data = new FormData();
  for (const [name, value] of Object.entries(values)) data.set(name, value);
  return data;
}

describe("createAdmin", () => {
  beforeEach(() => {
    vi.resetAllMocks();
    signInEmail.mockResolvedValue({ user: { id: "u1", email: ACCOUNT.email } });
  });

  it("makes the account, signs in and opens the dashboard", async () => {
    await expect(createAdmin(form(ACCOUNT))).rejects.toThrow("REDIRECT /dashboard");
    expect(service.makeFirstAdmin).toHaveBeenCalledWith(ACCOUNT);
    expect(logSecurity).toHaveBeenCalledWith("setup.finished", { id: "u1", email: ACCOUNT.email });
  });

  it("is refused once there is an admin", async () => {
    service.isSetUp.mockResolvedValue(true);
    expect(await createAdmin(form(ACCOUNT))).toHaveProperty("error");
    expect(service.makeFirstAdmin).not.toHaveBeenCalled();
  });

  it("refuses wrong input", async () => {
    expect(await createAdmin(form({ email: "ana", password: "short" }))).toHaveProperty("error");
    expect(service.makeFirstAdmin).not.toHaveBeenCalled();
  });
});
