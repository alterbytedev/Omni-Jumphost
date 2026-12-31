import { describe, expect, it, vi } from "vitest";

vi.mock("server-only", () => ({}));
vi.mock("@/lib/server/tenant", () => ({ findTenant: async () => ({ role: "viewer" }) }));
vi.mock("@/lib/server/services/role.service", async () => ({ readRoleLevels: async () => (await import("@/lib/rbac")).getRoleLevels([]) }));
vi.mock("@/lib/server/site-config", () => ({ isMultiTenant: async () => true }));

import { getPermissions } from "@/lib/server/permissions";

describe("a super admin", () => {
  it("has all powers with a password alone, two-factor sign-in is a choice", async () => {
    const boss = { id: "boss", superAdmin: true, twoFactorEnabled: false };
    expect(await getPermissions(boss)).toEqual(expect.arrayContaining(["platform:users", "platform:site", "tenant:manage"]));
  });
});
