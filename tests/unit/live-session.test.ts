import { NextRequest } from "next/server";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const { SECRET, db, logActivity, people } = vi.hoisted(() => ({
  SECRET: `whsec_${"A".repeat(43)}=`,
  db: { user: { findUnique: vi.fn() }, tenantMember: { findMany: vi.fn() }, host: { findMany: vi.fn() } },
  logActivity: vi.fn(),
  people: { tenant: { id: "mine" } as { id: string } | null, permissions: ["hosts:connect"], granted: true },
}));

vi.mock("@/config/env", async (load) => {
  const { env } = await load<typeof import("@/config/env")>();
  return { env: { ...env, GATEWAY_SECRET: SECRET, GATEWAY_URL: "http://gateway:3000" } };
});
vi.mock("@/lib/server/prisma", () => ({ prisma: db }));
vi.mock("@/lib/server/permissions", () => ({ getPermissions: async () => people.permissions }));
vi.mock("@/lib/server/tenant", () => ({ findTenant: async () => people.tenant }));
vi.mock("@/lib/server/services/activity.service", () => ({ logActivity }));
vi.mock("@/lib/server/services/host.service", () => ({
  findHostName: async () => "Core",
  findVisibleHost: async () => (people.granted ? { id: "h1" } : null),
}));

import { POST } from "@/app/api/sessions/check/route";
import { endRunningSession, listRunning, logWallView, watchRunningSession } from "@/lib/server/services/live-session.service";
import { signBody } from "@/lib/server/signature";

const ID = "6b83b4f6-600a-43fd-80f0-23503b189b82";
const running = { id: ID, userId: "u1", hostId: "h1", type: "ssh", notes: "INC-1", since: 0, idleSeconds: 90, kept: false };
const ctx = { tenant: { id: "mine" }, user: { id: "boss", email: "boss@example.com" } };
const gateway = vi.fn();
const answer = (data: unknown) => Response.json({ data });
const asked = (call: number) => JSON.parse(Buffer.from((gateway.mock.calls[call]![1] as { headers: Record<string, string> }).headers["x-sessions"]!, "base64").toString());

beforeEach(() => {
  vi.resetAllMocks();
  vi.stubGlobal("fetch", gateway);
  Object.assign(people, { tenant: { id: "mine" }, permissions: ["hosts:connect"], granted: true });
  db.user.findUnique.mockResolvedValue({ id: "u1", superAdmin: false });
  db.tenantMember.findMany.mockResolvedValue([{ userId: "u1", user: { email: "ops@example.com" } }]);
  db.host.findMany.mockResolvedValue([{ id: "h1", name: "Core" }]);
});
afterEach(() => vi.unstubAllGlobals());

describe("running sessions", () => {
  it("asks for the own tenant only, and names people and hosts", async () => {
    gateway.mockResolvedValue(answer([running]));
    expect(await listRunning("mine")).toEqual([expect.objectContaining({ who: "ops@example.com", host: "Core", notes: "INC-1" })]);
    expect(asked(0)).toEqual({ op: "list", tenantId: "mine" });
    expect(db.host.findMany.mock.calls[0]![0].where).toMatchObject({ tenantId: "mine" });
  });

  it("says so when the gateway does not answer", async () => {
    gateway.mockRejectedValue(new Error("down"));
    expect(await listRunning("mine")).toBeNull();
    expect(await endRunningSession(ctx, ID)).toBe("unreachable");
  });

  it("ends one, and writes who did it and why", async () => {
    gateway.mockResolvedValueOnce(answer([running])).mockResolvedValueOnce(answer({ ended: true }));
    expect(await endRunningSession(ctx, ID, "Maintenance")).toBe("ended");
    expect(asked(1)).toEqual({ op: "end", tenantId: "mine", id: ID });
    expect(logActivity).toHaveBeenCalledWith(ctx, "session.ended-by-admin", "ended the session of ops@example.com with “Core”", { notes: "Maintenance" });
  });

  it("ends nothing that is not in the list of the tenant", async () => {
    gateway.mockResolvedValue(answer([]));
    expect(await endRunningSession(ctx, ID)).toBe("gone");
    expect(gateway).toHaveBeenCalledTimes(1);
    expect(logActivity).not.toHaveBeenCalled();
  });
});

describe("looking at running sessions", () => {
  it("gives the last lines of each terminal only when asked for", async () => {
    const tail = Buffer.from(`${Array.from({ length: 20 }, (_, n) => `line ${n}`).join("\r\n")}\r\n\u001b[31mred\u001b[0m`).toString("base64");
    gateway.mockResolvedValue(answer([{ ...running, preview: tail }]));
    const [session] = (await listRunning("mine", true))!;
    expect(asked(0)).toEqual({ op: "list", tenantId: "mine", preview: true });
    expect(session!.preview!.split("\n")).toHaveLength(12);
    expect(session!.preview).toContain("line 19\nred");
  });

  it("gives a ticket to watch a session of the tenant, and writes who looked", async () => {
    gateway.mockResolvedValue(answer([running]));
    expect(await watchRunningSession(ctx, ID)).toEqual({ ticket: expect.any(String), type: "ssh" });
    expect(logActivity).toHaveBeenCalledWith(ctx, "session.watched", "watched the session of ops@example.com with “Core”");
  });

  it("gives none for a session that is not in the list of the tenant", async () => {
    gateway.mockResolvedValue(answer([]));
    expect(await watchRunningSession(ctx, ID)).toBe("gone");
    expect(logActivity).not.toHaveBeenCalled();
  });

  it("writes the wall once, not on every refresh", async () => {
    await logWallView(ctx);
    await logWallView(ctx);
    expect(logActivity).toHaveBeenCalledTimes(1);
  });
});

describe("which sessions may go on", () => {
  const check = async (secret = SECRET) => {
    const body = JSON.stringify({ sessions: [{ id: ID, tenantId: "mine", userId: "u1", hostId: "h1" }] });
    const response = await POST(new NextRequest("http://app/api/sessions/check", { method: "POST", body, headers: signBody(secret, body) }));
    return response.status === 200 ? ((await response.json()) as { data: { end: string[] } }).data.end : response.status;
  };

  it("is only for the gateway", async () => {
    expect(await check(`whsec_${"B".repeat(43)}=`)).toBe(401);
  });

  it("ends what lost the grant, the permission, the tenant or the account", async () => {
    expect(await check()).toEqual([]);
    people.granted = false;
    expect(await check()).toEqual([ID]);
    people.permissions = ["hosts:connect", "hosts:manage"];
    expect(await check()).toEqual([]);
    people.permissions = [];
    expect(await check()).toEqual([ID]);
    Object.assign(people, { permissions: ["hosts:connect"], granted: true, tenant: null });
    expect(await check()).toEqual([ID]);
    people.tenant = { id: "mine" };
    db.user.findUnique.mockResolvedValue(null);
    expect(await check()).toEqual([ID]);
  });
});
