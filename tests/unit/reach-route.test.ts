import { describe, expect, it, vi } from "vitest";

vi.mock("server-only", () => ({}));
vi.mock("@/lib/server/api-helpers", () => ({ withPermissionAndRateLimit: (_permissions: string[], handler: unknown) => handler }));
vi.mock("@/lib/server/permissions", () => ({ getPermissions: async () => [] }));
vi.mock("@/lib/server/tenant", () => ({ getActiveTenant: async () => ({ id: "t1" }) }));
vi.mock("@/lib/server/services/grant.service", () => ({ seesAllHosts: () => false }));
vi.mock("@/lib/server/services/host-reach.service", () => ({ readReach: async () => ({ up: { h1: true }, pending: 0 }) }));

import { GET } from "@/app/api/hosts/reach/route";
import { apiFetch } from "@/lib/api";

describe("GET /api/hosts/reach", () => {
  it("answers in the shape that the list reads", async () => {
    const handler = GET as unknown as (request: unknown, user: { id: string }) => Promise<Response>;
    vi.stubGlobal("fetch", async () => handler({}, { id: "u1" }));
    expect(await apiFetch("/api/hosts/reach")).toEqual({ up: { h1: true }, pending: 0 });
    vi.unstubAllGlobals();
  });
});
