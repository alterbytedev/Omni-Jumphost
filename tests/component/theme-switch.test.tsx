import { act } from "react";
import { createRoot } from "react-dom/client";
import { describe, expect, it, vi } from "vitest";
import { ThemeSwitch } from "@/components/layout/ThemeSwitch";
import { getTheme } from "@/lib/theme";

const refresh = vi.hoisted(() => vi.fn());
vi.mock("next/navigation", () => ({ useRouter: () => ({ refresh }) }));

describe("ThemeSwitch", () => {
  it("is dark unless light was chosen", () => {
    expect(getTheme(undefined)).toBe("dark");
    expect(getTheme("anything")).toBe("dark");
    expect(getTheme("light")).toBe("light");
  });

  it("changes the page and remembers the choice", () => {
    vi.stubGlobal("IS_REACT_ACT_ENVIRONMENT", true);
    document.documentElement.classList.add("dark");
    const container = document.body.appendChild(document.createElement("div"));
    const root = createRoot(container);
    act(() => root.render(<ThemeSwitch />));
    const click = () => act(() => container.querySelector("button")?.click());

    click();
    expect(document.documentElement.classList.contains("dark")).toBe(false);
    expect(document.cookie).toContain("theme=light");
    click();
    expect(document.documentElement.classList.contains("dark")).toBe(true);
    expect(document.cookie).toContain("theme=dark");
    expect(refresh).toHaveBeenCalledTimes(2);

    act(() => root.unmount());
    container.remove();
    vi.unstubAllGlobals();
  });
});
