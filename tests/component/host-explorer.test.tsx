import { act } from "react";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { HostExplorer } from "@/components/dashboard/hosts/HostExplorer";
import { HostTree } from "@/components/dashboard/hosts/HostTree";

const state = vi.hoisted(() => ({ path: "/dashboard/hosts", search: "" }));

vi.mock("next/navigation", () => ({
  usePathname: () => state.path,
  useSearchParams: () => new URLSearchParams(state.search),
  useRouter: () => ({ push: () => {}, refresh: () => {} }),
}));
// The server actions need a database. Nothing here calls them.
vi.mock("@/lib/server/host-actions", () => ({}));
vi.mock("@/lib/server/grant-actions", () => ({}));

const hosts = [{ id: "A", label: "Core switch", folder: "Lab", type: "ssh", oldAlgorithms: false }];
let root: Root;
let container: HTMLElement;
const show = (element: React.ReactNode) => act(() => root.render(element));
const buttons = () => [...container.querySelectorAll("tbody button, tbody a[aria-label]")].map((one) => one.getAttribute("aria-label")).filter(Boolean);
const items = () => [...document.querySelectorAll("[role=menuitem]")].map((item) => item.textContent);
const open = (name: string) => act(async () => { container.querySelector<HTMLElement>(`[aria-label="${name}"]`)!.click(); });

beforeEach(() => {
  vi.stubGlobal("IS_REACT_ACT_ENVIRONMENT", true);
  HTMLDialogElement.prototype.showModal = function () { this.open = true; };
  HTMLDialogElement.prototype.close = function () { this.open = false; };
  state.path = "/dashboard/hosts";
  state.search = "";
  container = document.body.appendChild(document.createElement("div"));
  root = createRoot(container);
});

afterEach(() => {
  act(() => root.unmount());
  container.remove();
  vi.unstubAllGlobals();
});

describe("A row of All Hosts", () => {
  it("has Connect and a menu, no more", () => {
    show(<HostExplorer hosts={hosts} folders={["Lab"]} canManage canGrant />);
    expect(buttons()).toEqual(["More for the folder Lab", "Connect to Core switch", "More for Core switch"]);
  });

  it("keeps the rest in the menu, delete last", async () => {
    show(<HostExplorer hosts={hosts} folders={["Lab"]} canManage canGrant />);
    await open("More for Core switch");
    expect(items()).toEqual(["Connect in a new window", "Add to favorites", "Access", "Edit", "Delete"]);
  });

  it("offers only what this person may do", async () => {
    show(<HostExplorer hosts={hosts} folders={["Lab"]} canManage={false} canGrant={false} />);
    expect(buttons()).toEqual(["Connect to Core switch", "More for Core switch"]);
    await open("More for Core switch");
    expect(items()).toEqual(["Connect in a new window", "Add to favorites", "Settings"]);
  });
});

describe("The toolbar of All Hosts", () => {
  const named = () => [...container.querySelectorAll("button")].filter((button) => !button.closest("table, dialog")).map((button) => button.getAttribute("aria-label") ?? button.textContent);

  it("shows adding, and keeps the rest in a menu", async () => {
    show(<HostExplorer hosts={hosts} folders={["Lab"]} canManage canGrant />);
    expect(named()).toEqual(["New folder", "More for the list", "Add host"]);
    await open("More for the list");
    expect(items()).toEqual(["Expand all", "Collapse all", "Import CSV", "Export CSV"]);
    expect(document.querySelector('a[role="menuitem"]')?.getAttribute("href")).toBe("/api/hosts/export");
  });

  it("has only opening and closing for who may not change hosts", async () => {
    show(<HostExplorer hosts={hosts} folders={["Lab"]} canManage={false} canGrant={false} />);
    await open("More for the list");
    expect(items()).toEqual(["Expand all", "Collapse all"]);
  });
});

describe("The tree of the sidebar", () => {
  const tree = <HostTree hosts={hosts} folders={["Lab"]} canManage canGrant />;

  it("is not there beside the list of All Hosts, which shows the same", () => {
    show(tree);
    expect(container.textContent).toBe("");
  });

  it.each([["/dashboard/hosts", "host=A"], ["/dashboard", ""]])("is there on %s %s", (path, search) => {
    Object.assign(state, { path, search });
    show(tree);
    expect(container.textContent).toContain("Core switch");
  });
});
