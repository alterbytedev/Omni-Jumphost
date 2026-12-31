import { act, type ReactNode } from "react";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { MobileMenu } from "@/components/layout/MobileMenu";
import { SettingsTabs } from "@/components/layout/SettingsTabs";
import { SidebarNav } from "@/components/layout/SidebarNav";
import { Link } from "@/components/ui/link";
import { dashboardNav, getCurrentNav, getVisibleNav } from "@/config/nav";
import { PERMISSIONS } from "@/lib/rbac";

const state = vi.hoisted(() => ({ pathname: "/dashboard", search: "", pending: false, push: vi.fn() }));

vi.mock("next/navigation", () => ({
  usePathname: () => state.pathname,
  useSearchParams: () => new URLSearchParams(state.search),
  useRouter: () => ({ push: state.push }),
  unstable_rethrow: () => {},
}));
vi.mock("next/link", () => ({
  default: (props: React.ComponentProps<"a">) => <a {...props} />,
  useLinkStatus: () => ({ pending: state.pending }),
}));

let root: Root;
let container: HTMLElement;

function render(ui: ReactNode) {
  act(() => root.render(ui));
}

function click(element: Element | null | undefined) {
  if (!element) throw new Error("Element to click was not found");
  act(() => {
    element.dispatchEvent(
      new MouseEvent("click", { bubbles: true, cancelable: true })
    );
  });
}

beforeEach(() => {
  vi.stubGlobal("IS_REACT_ACT_ENVIRONMENT", true);
  // jsdom does not implement modal dialogs.
  HTMLDialogElement.prototype.showModal = function () {
    this.open = true;
  };
  HTMLDialogElement.prototype.close = function () {
    this.open = false;
    this.dispatchEvent(new Event("close"));
  };
  state.pathname = "/dashboard";
  state.search = "";
  state.push.mockClear();
  state.pending = false;
  container = document.body.appendChild(document.createElement("div"));
  root = createRoot(container);
});

afterEach(() => {
  act(() => root.unmount());
  container.remove();
  vi.unstubAllGlobals();
});

describe("nav helpers", () => {
  it("finds the most specific current page", () => {
    const current = (path: string) => getCurrentNav(dashboardNav, path);
    expect(current("/dashboard")?.item.label).toBe("Overview");
    expect(current("/dashboard/platform/users")?.item.label).toBe("Users");
    expect(current("/dashboard/platform/roles/x")).toMatchObject({
      section: "Settings",
      item: { label: "Roles" },
    });
  });

  it("hides links and whole sections the user may not open", () => {
    const labels = (permissions: Parameters<typeof getVisibleNav>[1]) =>
      getVisibleNav(dashboardNav, permissions).flatMap((section) => [
        section.label,
        ...section.items.map((item) => item.label),
      ]);

    expect(labels(["app:account"])).toContain("Account settings");
    expect(labels([])).not.toContain("Account settings");
    expect(labels(["platform:users"])).toContain("Users");
    expect(labels(["platform:users"])).not.toContain("Roles");
    expect(labels(PERMISSIONS)).toContain("Roles");
  });
});

describe("SidebarNav", () => {
  it("marks one page as current and keeps labels when collapsed", () => {
    state.pathname = "/dashboard/platform/users";
    render(<SidebarNav userPermissions={PERMISSIONS} collapsed />);
    const current = container.querySelectorAll('[aria-current="page"]');
    expect(current).toHaveLength(1);
    expect(current[0].textContent).toBe("Settings");
  });
});

describe("The hosts in the sidebar", () => {
  const host = (id: string, folder: string) => ({ id, label: `Host ${id}`, folder, type: "ssh", oldAlgorithms: false });
  const hosts = [host("A", ""), host("B", "Jakarta/Switches"), host("C", "Jakarta")];
  const rows = () => [...container.querySelectorAll("[role=treeitem]")].map((row) => `${row.getAttribute("aria-level")} ${row.textContent}`);
  const row = (name: string) => [...container.querySelectorAll("[role=treeitem]")].find(({ textContent }) => textContent === name);
  const show = () => render(<SidebarNav userPermissions={PERMISSIONS} hosts={hosts} />);

  it("stand in their folders, folders first, one without a folder in a group of its own, and a click on a folder closes it", () => {
    show();
    expect(rows()).toEqual(["1 Jakarta2", "2 Switches1", "3 Host B", "2 Host C", "1 No folder1", "2 Host A"]);
    click(row("Switches1"));
    expect(rows()).toEqual(["1 Jakarta2", "2 Switches1", "2 Host C", "1 No folder1", "2 Host A"]);
    expect(state.push).not.toHaveBeenCalled();
  });

  it("open with a click, and ask nothing when another session runs", () => {
    show();
    click(row("Host B"));
    expect(state.push).toHaveBeenLastCalledWith("/dashboard/hosts?host=B");
    state.pathname = "/dashboard/hosts";
    state.search = "host=B";
    show();
    expect(row("Host B")?.getAttribute("aria-selected")).toBe("true");
    // On the Hosts page the server is not asked again.
    const change = vi.spyOn(window.history, "pushState");
    click(row("Host A"));
    expect(change).toHaveBeenLastCalledWith(null, "", "/dashboard/hosts?host=A");
    expect(state.push).toHaveBeenCalledTimes(1);
    change.mockRestore();
  });

  it("leave the other pages behind one Settings link, which leads to the people", () => {
    state.pathname = "/dashboard/hosts";
    show();
    const link = [...container.querySelectorAll("a")].find(({ textContent }) => textContent === "Settings");
    expect(link?.getAttribute("href")).toBe("/dashboard/tenant");
    expect(container.querySelector('a[href="/dashboard/platform/users"]')).toBeNull();
  });
});

describe("SettingsTabs", () => {
  const tabs = () => [...container.querySelectorAll('nav[aria-label="Settings"] a')];

  it("shows the settings pages one may open, with the current one marked", () => {
    state.pathname = "/dashboard/platform/users";
    render(<SettingsTabs userPermissions={["app:account", "platform:users"]} />);
    expect(tabs().map(({ textContent }) => textContent)).toEqual(["Account settings", "Users"]);
    expect(container.querySelector('[aria-current="page"]')?.textContent).toBe("Users");
  });

  it("stays away from the other pages", () => {
    state.pathname = "/dashboard/hosts";
    render(<SettingsTabs userPermissions={PERMISSIONS} />);
    expect(tabs()).toHaveLength(0);
  });
});

describe("MobileMenu", () => {
  it("opens from the button and closes when a link is tapped", () => {
    render(
      <MobileMenu title="Menu">
        <Link href="#target">Target</Link>
      </MobileMenu>
    );
    const dialog = container.querySelector("dialog");
    expect(dialog?.open).toBe(false);

    click(container.querySelector('[aria-label="Open menu"]'));
    expect(dialog?.open).toBe(true);

    click(dialog?.querySelector("a"));
    expect(dialog?.open).toBe(false);
  });
});

describe("Link", () => {
  it("shows the loading bar only while navigating", () => {
    const bar = () => document.querySelector('[data-slot="loading-bar"]');
    render(<Link href="/a">A</Link>);
    expect(bar()).toBeNull();

    state.pending = true;
    render(<Link href="/a">A</Link>);
    expect(bar()).not.toBeNull();
  });
});
