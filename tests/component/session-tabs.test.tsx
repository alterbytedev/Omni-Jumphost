import { act } from "react";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { HostsConsole } from "@/components/dashboard/hosts/HostsConsole";
import { closeAllSessions, connectSession, setSessionState } from "@/components/dashboard/hosts/session-store";

const state = vi.hoisted(() => ({ search: "", mounted: [] as string[] }));

vi.mock("next/navigation", () => ({
  useSearchParams: () => new URLSearchParams(state.search),
}));
// The session itself needs a gateway. Here only the tabs count.
vi.mock("@/components/dashboard/hosts/HostSession", () => ({
  HostSession: ({ host }: { host: { id: string } }) => {
    state.mounted.push(host.id);
    return <p>screen of {host.id}</p>;
  },
}));

const hosts = ["A", "B", "C"].map((id) => ({ id, label: `Host ${id}`, folder: "", type: "ssh", oldAlgorithms: false }));
let root: Root;
let container: HTMLElement;
const show = (search: string) => {
  state.search = search;
  act(() => root.render(<HostsConsole hosts={hosts} overview={<p>the list</p>} />));
};
const panes = () => [...container.querySelectorAll("[data-pane]")].map((pane) => `${pane.getAttribute("data-pane")} ${pane.textContent}`);
const click = (name: string) => {
  const button = [...container.querySelectorAll("button")].find((one) => (one.getAttribute("aria-label") ?? one.textContent) === name);
  if (!button) throw new Error(`No button ${name}`);
  act(() => { button.click(); });
};

beforeEach(() => {
  vi.stubGlobal("IS_REACT_ACT_ENVIRONMENT", true);
  HTMLDialogElement.prototype.showModal = function () { this.open = true; };
  HTMLDialogElement.prototype.close = function () { this.open = false; };
  vi.spyOn(window.history, "pushState");
  container = document.body.appendChild(document.createElement("div"));
  root = createRoot(container);
});

afterEach(() => {
  act(() => { root.unmount(); closeAllSessions(); });
  container.remove();
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
});

describe("The tabs of the Hosts page", () => {
  it("show the list until a host is chosen", () => {
    show("");
    expect(container.textContent).toBe("the list");
  });

  it("keep the first session while a second one is on show", () => {
    show("host=A");
    show("host=B");
    expect(panes()).toEqual(["hidden screen of A", "active screen of B"]);
    show("");
    expect(panes()).toEqual(["hidden screen of A", "hidden screen of B"]);
    expect(container.textContent).toContain("the list");
  });

  it("close a session that ended at once, and show the one beside it", () => {
    show("host=A");
    show("host=B");
    click("Close Host B");
    expect(panes()).toEqual(["hidden screen of A"]);
    expect(window.history.pushState).toHaveBeenLastCalledWith(null, "", "/dashboard/hosts?host=A");
  });

  it("ask before closing a session that is connected", () => {
    show("host=A");
    act(() => setSessionState("A", "connected"));
    click("Close Host A");
    expect(panes()).toEqual(["active screen of A"]);
    click("End session");
    expect(panes()).toEqual([]);
  });

  it("connect again in the same tab only when the session ended", () => {
    show("host=A");
    const before = state.mounted.length;
    act(() => connectSession("A"));
    act(() => setSessionState("A", "closed"));
    act(() => connectSession("A"));
    expect(state.mounted.length).toBeGreaterThan(before);
    expect(panes()).toEqual(["active screen of A"]);
  });

  it("stand side by side, and stay the same sessions when the places change", () => {
    show("host=A");
    show("host=B");
    const screens = [...container.querySelectorAll("[data-pane]")];
    click("2 sessions side by side");
    expect(panes()).toEqual(["beside screen of A", "active screen of B"]);
    show("host=C");
    // The new one takes the place of the one that was chosen before it.
    expect(panes()).toEqual(["beside screen of A", "hidden screen of B", "active screen of C"]);
    click("3 sessions side by side");
    expect(panes()).toEqual(["beside screen of A", "beside screen of B", "active screen of C"]);
    click("One session");
    expect(panes()).toEqual(["hidden screen of A", "hidden screen of B", "active screen of C"]);
    expect([...container.querySelectorAll("[data-pane]")].slice(0, 2)).toEqual(screens);
  });
});
