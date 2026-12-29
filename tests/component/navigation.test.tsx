import { act, type ReactNode } from "react";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { MobileMenu } from "@/components/layout/MobileMenu";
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
      section: "Platform",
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
    expect(current[0].textContent).toBe("Users");
  });
});

describe("The hosts in the sidebar", () => {
  const host = (id: string, folder: string) => ({ id, label: `Host ${id}`, folder, type: "ssh", oldAlgorithms: false });
  const hosts = [host("A", ""), host("B", "Jakarta/Switches"), host("C", "Jakarta")];
  const rows = () => [...container.querySelectorAll("[role=treeitem]")].map((row) => `${row.getAttribute("aria-level")} ${row.textContent}`);
  const row = (name: string) => [...container.querySelectorAll("[role=treeitem]")].find(({ textContent }) => textContent === name);
  const show = () => render(<SidebarNav userPermissions={PERMISSIONS} hosts={hosts} />);

  it("stand in their folders, folders first, and a click on a folder closes it", () => {
    show();
    expect(rows()).toEqual(["1 Jakarta(2)", "2 Switches(1)", "3 Host B", "2 Host C", "1 Host A"]);
    click(row("Switches(1)"));
    expect(rows()).toEqual(["1 Jakarta(2)", "2 Switches(1)", "2 Host C", "1 Host A"]);
    click([...container.querySelectorAll("button")].find(({ textContent }) => textContent === "Collapse"));
    expect(rows()).toEqual(["1 Jakarta(2)", "1 Host A"]);
    expect(state.push).not.toHaveBeenCalled();
  });

  it("open with a click, also the same one again", () => {
    show();
    click(row("Host B"));
    expect(state.push).toHaveBeenLastCalledWith("/dashboard/hosts?host=B");
    state.pathname = "/dashboard/hosts";
    state.search = "host=B";
    show();
    expect(row("Host B")?.getAttribute("aria-selected")).toBe("true");
    click(row("Host B"));
    expect(state.push).toHaveBeenLastCalledWith("/dashboard/hosts?host=B&try=2");
  });

  it("ask first when a session is open", () => {
    const session = document.body.appendChild(document.createElement("div"));
    session.dataset.sessionOpen = "true";
    show();
    click(row("Host A"));
    expect(state.push).not.toHaveBeenCalled();
    click([...container.querySelectorAll("button")].find(({ textContent }) => textContent === "End and connect"));
    expect(state.push).toHaveBeenCalledWith("/dashboard/hosts?host=A");
    session.remove();
  });

  it("leave the other pages in one entry, closed until someone needs it", () => {
    const settings = () => [...container.querySelectorAll("button[aria-expanded]")].find(({ textContent }) => textContent === "Settings");
    state.pathname = "/dashboard/hosts";
    show();
    expect(settings()?.getAttribute("aria-expanded")).toBe("false");
    expect(container.querySelector('a[href="/dashboard/platform/users"]')).toBeNull();
    click(settings());
    expect(container.querySelector('a[href="/dashboard/platform/users"]')).not.toBeNull();
  });
});

// samples:start
describe("SidebarNav with a group", () => {
  const toggle = () => [...container.querySelectorAll("button[aria-expanded]")].find(({ textContent }) => textContent === "Samples") ?? null;
  const link = () => container.querySelector('a[href="/dashboard/samples/buttons"]');

  it("keeps the group closed until it is clicked", () => {
    render(<SidebarNav userPermissions={PERMISSIONS} />);
    expect(toggle()?.textContent).toBe("Samples");
    expect(link()).toBeNull();

    click(toggle());
    expect(toggle()?.getAttribute("aria-expanded")).toBe("true");
    expect(link()).not.toBeNull();
  });

  it("is open on one of its own pages, and can be closed", () => {
    state.pathname = "/dashboard/samples/buttons";
    render(<SidebarNav userPermissions={PERMISSIONS} />);
    expect(link()?.getAttribute("aria-current")).toBe("page");

    click(toggle());
    expect(link()).toBeNull();
  });

  it("has no entry for someone who may open none of its pages", () => {
    render(<SidebarNav userPermissions={[]} />);
    expect(toggle()).toBeNull();
  });
});
// samples:end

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
