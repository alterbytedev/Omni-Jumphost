import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const { SECRET, findFirst, logActivity } = vi.hoisted(() => ({ SECRET: `whsec_${"A".repeat(43)}=`, findFirst: vi.fn(), logActivity: vi.fn() }));

vi.mock("@/config/env", async (load) => {
  const { env } = await load<typeof import("@/config/env")>();
  return { env: { ...env, GATEWAY_SECRET: SECRET, GATEWAY_URL: "http://gateway:3000" } };
});
vi.mock("@/lib/server/prisma", () => ({ prisma: { host: { findFirst } } }));
vi.mock("@/lib/server/services/activity.service", () => ({ logActivity }));

import { readHostKey, trustHostKey } from "@/lib/server/services/host-key.service";

const ctx = { tenant: { id: "mine" }, user: { id: "boss", email: "boss@example.com" } };
const gateway = vi.fn();
const asked = () => JSON.parse(Buffer.from((gateway.mock.calls[0]![1] as { headers: Record<string, string> }).headers["x-host-keys"]!, "base64").toString());

beforeEach(() => {
  vi.resetAllMocks();
  vi.stubGlobal("fetch", gateway);
  findFirst.mockResolvedValue({ name: "Core", protocol: "ssh", address: "10.0.0.1", port: 22 });
});
afterEach(() => vi.unstubAllGlobals());

describe("host keys", () => {
  it("asks for the address of a host of the own tenant", async () => {
    gateway.mockResolvedValue(Response.json({ data: { key: null } }));
    expect(await readHostKey("mine", "h1")).toEqual({ key: null });
    expect(findFirst.mock.calls[0]![0].where).toEqual({ id: "h1", tenantId: "mine" });
    expect(asked()).toEqual({ op: "read", name: "10.0.0.1:22" });
  });

  it("asks nothing for a host of another tenant, and for Telnet, which has no key", async () => {
    findFirst.mockResolvedValueOnce(null).mockResolvedValueOnce({ name: "Old", protocol: "telnet", address: "10.0.0.2", port: 23 });
    expect(await readHostKey("mine", "theirs")).toBe("missing");
    expect(await trustHostKey(ctx, "old", "SHA256:x")).toBe("missing");
    expect(gateway).not.toHaveBeenCalled();
  });

  it("writes who trusted a key, and nothing when it changed again", async () => {
    gateway.mockResolvedValueOnce(Response.json({ data: { trusted: true } })).mockResolvedValueOnce(Response.json({ data: { trusted: false } }));
    expect(await trustHostKey(ctx, "h1", "SHA256:x")).toBe("trusted");
    expect(await trustHostKey(ctx, "h1", "SHA256:y")).toBe("changed");
    expect(logActivity).toHaveBeenCalledExactlyOnceWith(ctx, "host.key-approved", "trusted the new host key of “Core”: SHA256:x");
  });
});
