import { act } from "react";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { SessionWall } from "@/components/dashboard/activity/SessionWall";
import type { RunningSession } from "@/lib/types";

const { watchSession } = vi.hoisted(() => ({ watchSession: vi.fn() }));
vi.mock("next/navigation", () => ({ useRouter: () => ({ refresh: vi.fn() }) }));
vi.mock("@/lib/server/session-actions", () => ({ watchSession, endSession: vi.fn() }));

const session: RunningSession = { id: "s1", who: "ops@example.com", host: "Core", type: "ssh", notes: "INC-1", since: new Date(0), idleSeconds: 0, kept: false, preview: "Core#show clock" };
const desktop: RunningSession = { ...session, id: "s2", host: "AD", type: "rdp", preview: undefined };
let root: Root;
let container: HTMLElement;
const show = (sessions: RunningSession[] | null, canEnd = true) => act(() => root.render(<SessionWall sessions={sessions} canEnd={canEnd} now={125_000} />));
const button = (name: string) => document.querySelector<HTMLButtonElement>(`button[aria-label="${name}"]`);

beforeEach(() => {
  vi.stubGlobal("IS_REACT_ACT_ENVIRONMENT", true);
  HTMLDialogElement.prototype.showModal = function () { this.open = true; };
  HTMLDialogElement.prototype.close = function () { this.open = false; };
  container = document.body.appendChild(document.createElement("div"));
  root = createRoot(container);
});
afterEach(() => {
  act(() => root.unmount());
  container.remove();
});

describe("SessionWall", () => {
  it("shows each session with its last lines, and says that a desktop has none", () => {
    show([session, desktop]);
    expect(container.querySelector('[aria-label="Last lines of Core"]')?.textContent).toBe("Core#show clock");
    expect(container.textContent).toContain("No preview of a screen. Use Watch.");
    expect(container.textContent).toContain("2 min, active");
  });

  it("offers to end a session only to who may", () => {
    show([session], false);
    expect(button("End the session of ops@example.com with Core")).toBeNull();
  });

  it("says why a session cannot be watched", async () => {
    watchSession.mockResolvedValue({ error: "This session has already ended" });
    show([session]);
    await act(async () => button("Watch the session of ops@example.com with Core")!.click());
    expect(watchSession).toHaveBeenCalledWith("s1");
    expect(document.body.textContent).toContain("This session has already ended");
  });

  it("says when the jump host does not answer", () => {
    show(null);
    expect(container.textContent).toContain("The jump host does not answer");
  });
});
