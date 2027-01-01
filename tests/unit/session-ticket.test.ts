import { NextRequest } from "next/server";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const { asking, SECRET, target } = vi.hoisted(() => ({
  asking: {} as Record<string, unknown>,
  SECRET: `whsec_${"A".repeat(43)}=`,
  target: { id: "SWITCH", label: "Core switch", folder: "Jakarta/Switches", type: "ssh" as const, host: "10.0.0.9", port: 22, username: "ops", password: "very-secret", privateKey: "", passphrase: "", oldAlgorithms: false },
}));

vi.mock("@/config/env", async (load) => {
  const { env } = await load<typeof import("@/config/env")>();
  return { env: { ...env, targets: [target], GATEWAY_SECRET: SECRET, APP_URL: "https://jump.example.com", MORE_URLS: " https://other.example.com/ ,nonsense" } };
});

vi.mock("@/lib/server/services/host.service", () => ({
  readLogin: async (tenantId: string, id: string) => (tenantId === "mine" && id === target.id ? { ...target, ...asking } : null),
  // Without a grant, only who sees every host finds it.
  findVisibleHost: async (tenantId: string, { seesAll }: { seesAll: boolean }, id: string) => (seesAll && tenantId === "mine" && id === target.id ? { id } : null),
}));

vi.mock("@/lib/server/services/host-use.service", () => ({ noteHostUse: async () => {} }));
vi.mock("@/lib/server/services/session-limit.service", () => ({ readSessionLimits: async () => ({ idleMinutes: 30, maxMinutes: 480 }) }));

vi.mock("@/lib/server/services/recording-settings.service", () => ({ isRecorded: async (type: string) => type === "ssh" }));

import { readTargets } from "@/config/targets";
import { POST as redeem } from "@/app/api/sessions/redeem/route";
import { issueFilesTicket, issueTicket, redeemTicket, TICKET_LIFETIME_MS, wrongAddress } from "@/lib/server/services/session-ticket.service";
import { signBody } from "@/lib/server/signature";

const request = { target: "SWITCH" };
const ticketOf = async (tenant = "mine", wanted: { target: string; notes?: string; username?: string; password?: string } = request) => {
  const issued = await issueTicket({ tenantId: tenant, userId: "me" }, wanted, true);
  return "ticket" in issued ? issued.ticket : null;
};

describe("a session ticket", () => {
  beforeEach(() => vi.useFakeTimers());
  afterEach(() => vi.useRealTimers());

  it("is refused for a host without a grant, like one that is not there", async () => {
    expect(await issueTicket({ tenantId: "mine", userId: "me" }, request, false)).toEqual({ error: "This host does not exist" });
  });

  it("works once", async () => {
    const ticket = (await ticketOf())!;
    expect(redeemTicket(ticket)).toMatchObject({ owner: { tenantId: "mine", userId: "me" }, record: true, limits: { idleMinutes: 30, maxMinutes: 480 }, target: { password: "very-secret" } });
    expect(redeemTicket(ticket)).toBeNull();
  });

  it("for files names only whose they are, and works once", () => {
    const owner = { tenantId: "mine", userId: "me" };
    const { ticket } = issueFilesTicket(owner);
    expect(redeemTicket(ticket)).toEqual({ owner });
    expect(redeemTicket(ticket)).toBeNull();
  });

  it("works for 30 seconds", async () => {
    const [early, late] = [(await ticketOf())!, (await ticketOf())!];
    vi.advanceTimersByTime(TICKET_LIFETIME_MS - 1);
    expect(redeemTicket(early)).not.toBeNull();
    vi.advanceTimersByTime(1001);
    expect(redeemTicket(late)).toBeNull();
  });

  it("tells the page when the session is recorded, for the mark above it", async () => {
    expect(await issueTicket({ tenantId: "mine", userId: "me" }, request, true)).toMatchObject({ isRecorded: true });
  });

  it("carries the notes to the gateway", async () => {
    const ticket = (await ticketOf("mine", { target: "SWITCH", notes: "INC-1234" }))!;
    expect(redeemTicket(ticket)).toMatchObject({ notes: "INC-1234" });
  });

  it("takes a typed login only for a host that saves none", async () => {
    const typed = { target: "SWITCH", username: "someone", password: "typed" };
    expect(redeemTicket((await ticketOf("mine", typed))!)).toMatchObject({ target: { password: "very-secret" } });
    Object.assign(asking, { askLogin: true, username: "", password: "" });
    expect(await ticketOf()).toBeNull();
    expect(redeemTicket((await ticketOf("mine", typed))!)).toMatchObject({ target: { username: "someone", password: "typed" } });
    Object.assign(asking, { username: "ops" });
    expect(redeemTicket((await ticketOf("mine", typed))!)).toMatchObject({ target: { username: "ops", password: "typed" } });
    for (const key of Object.keys(asking)) delete asking[key];
  });

  it("is random, and only for a host of the own tenant", async () => {
    expect(await ticketOf()).toMatch(/^[\w-]{43}$/);
    expect(await ticketOf("theirs")).toBeNull();
    expect(await ticketOf("mine", { target: "OTHER" })).toBeNull();
  });
});

describe("the address of the page", () => {
  it("may be APP_URL or one of MORE_URLS", () => {
    expect(wrongAddress("https://jump.example.com")).toBeNull();
    expect(wrongAddress("https://other.example.com")).toBeNull();
  });

  it("is otherwise refused, with the address to open", () => {
    for (const origin of ["https://evil.example.com", "http://jump.example.com", "null", null]) {
      expect(wrongAddress(origin)).toContain("https://jump.example.com");
    }
  });
});

describe("trading a ticket", () => {
  const send = (body: string, headers: Record<string, string>) =>
    redeem(new NextRequest("http://app/api/sessions/redeem", { method: "POST", body, headers }));

  it("is only for the gateway", async () => {
    const body = JSON.stringify({ ticket: await ticketOf() });
    expect((await send(body, {})).status).toBe(401);
    expect((await send(body, signBody(`whsec_${"B".repeat(43)}=`, body))).status).toBe(401);
    // A refused request does not use up the ticket.
    const answer = await send(body, signBody(SECRET, body));
    expect(await answer.json()).toMatchObject({ data: { target: { host: "10.0.0.9" } } });
    expect((await send(body, signBody(SECRET, body))).status).toBe(410);
  });
});

describe("the hosts in the settings", () => {
  it("names a wrong setting, never its value", () => {
    const settings = { JUMP_TARGETS: "A", TARGET_A_TYPE: "ssh", TARGET_A_HOST: "h", TARGET_A_PORT: "secret-in-wrong-place", TARGET_A_USERNAME: "u", TARGET_A_OLD_ALGORITHMS: "perhaps" };
    expect(() => readTargets(settings)).toThrow("Missing or wrong: TARGET_A_PORT, TARGET_A_PASSWORD, TARGET_A_OLD_ALGORITHMS.");
  });
});
