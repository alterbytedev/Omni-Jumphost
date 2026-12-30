import { NextRequest } from "next/server";
import { beforeEach, describe, expect, it, vi } from "vitest";

const { SECRET, db, logActivity } = vi.hoisted(() => ({
  SECRET: `whsec_${"A".repeat(43)}=`,
  db: { user: { findUnique: vi.fn() } },
  logActivity: vi.fn(),
}));

vi.mock("@/config/env", async (load) => {
  const { env } = await load<typeof import("@/config/env")>();
  return { env: { ...env, GATEWAY_SECRET: SECRET } };
});
vi.mock("@/lib/server/prisma", () => ({ prisma: db }));
vi.mock("@/lib/server/services/activity.service", () => ({ logActivity }));
vi.mock("@/lib/server/services/host.service", () => ({
  findHostName: async (tenantId: string, id: string) => (tenantId === "mine" && id === "h1" ? "Core" : undefined),
}));

import { POST } from "@/app/api/sessions/events/route";
import { logRefusal } from "@/lib/server/services/session-log.service";
import { signBody } from "@/lib/server/signature";

const me = { id: "me", email: "me@example.com" };
const event = { tenantId: "mine", userId: "me", hostId: "h1", event: "connected", notes: "INC-1234" };
const send = (changed: object = {}, secret = SECRET) => {
  const body = JSON.stringify({ ...event, ...changed });
  return POST(new NextRequest("http://app/api/sessions/events", { method: "POST", body, headers: signBody(secret, body) }));
};

beforeEach(() => {
  vi.resetAllMocks();
  db.user.findUnique.mockResolvedValue(me);
});

describe("what the gateway says about a session", () => {
  it("is written down with the person, the host and the notes", async () => {
    expect((await send()).status).toBe(200);
    expect(logActivity).toHaveBeenCalledWith({ tenant: { id: "mine" }, user: me }, "session.connected", "connected to “Core”", "INC-1234");
  });

  it("names why a session failed, and how long one was", async () => {
    await send({ event: "failed", reason: "Port 22 of this host is closed." });
    await send({ event: "ended", seconds: 300 });
    expect(logActivity.mock.calls.map((call) => call[2])).toEqual(["could not connect to “Core”: Port 22 of this host is closed.", "ended the session with “Core” after 5 min"]);
  });

  it("is only taken from the gateway", async () => {
    expect((await send({}, `whsec_${"B".repeat(43)}=`)).status).toBe(401);
    expect((await send({ event: "deleted" })).status).toBe(400);
    expect(logActivity).not.toHaveBeenCalled();
  });
});

describe("a refused connection", () => {
  it("is written down, without the name of a host of another tenant", async () => {
    await logRefusal({ tenant: { id: "theirs" }, user: me }, "h1", "This host does not exist");
    expect(logActivity).toHaveBeenCalledWith(expect.anything(), "session.refused", "was refused a connection to an unknown host: This host does not exist", undefined);
  });
});
