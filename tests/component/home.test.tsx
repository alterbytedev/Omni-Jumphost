import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it, vi } from "vitest";

const { isSignupEnabled, isMultiTenant } = vi.hoisted(() => ({ isSignupEnabled: vi.fn(), isMultiTenant: vi.fn() }));
vi.mock("@/lib/server/settings", () => ({ getAppName: async () => "Acme" }));
vi.mock("@/lib/server/site-config", () => ({ isSignupEnabled, isMultiTenant }));

import HomePage from "@/app/home/page";
import { Building } from "@/components/home/Building";
import { Features } from "@/components/home/Features";
import { Questions } from "@/components/home/Questions";
import { Start } from "@/components/home/Start";
// automation:start
import { Systems } from "@/components/home/Systems";
// automation:end
import { homeContent } from "@/config/home";
import { marketingNavLinks } from "@/config/site";

async function show(signupEnabled: boolean, multiTenant = true) {
  isMultiTenant.mockResolvedValue(multiTenant);
  isSignupEnabled.mockResolvedValue(signupEnabled);
  const page = document.createElement("div");
  page.innerHTML = renderToStaticMarkup(await HomePage());
  return page;
}

describe("homepage", () => {
  it("shows all text, also of closed tabs, and its links to parts of the page work", async () => {
    const page = await show(true);
    const { hero, features, building, start, questions } = homeContent;
    expect(page.querySelector("h1")?.textContent).toBe(hero.title);
    const texts = [
      ...features.areas.flatMap(({ title, items }) => [title, ...items.map((item) => item.text)]),
      // automation:start
      ...homeContent.systems.talks.flatMap(({ text, messages }) => [text, ...messages.map((message) => message.text)]),
      ...homeContent.systems.items.map(({ text }) => text),
      // automation:end
      ...building.items.map(({ text }) => text),
      ...building.steps.flatMap(({ prompts, runs }) => [...prompts, ...runs]),
      building.shortcut.command,
      ...start.steps,
      ...questions.items.map(({ answer }) => answer),
    ];
    for (const text of texts) expect(page.textContent).toContain(text);
    for (const { href } of marketingNavLinks) {
      const part = href.split("#")[1];
      if (part) expect(page.querySelector(`#${part}`), href).not.toBeNull();
    }
  });

  it("says that the areas stand below each other, so the up and down keys work", async () => {
    expect((await show(true)).querySelector("#features [role=tablist]")?.getAttribute("aria-orientation")).toBe("vertical");
  });

  it("says nothing about tenants for one team, and the rest stays", async () => {
    const page = await show(true, false);
    expect(page.innerHTML).not.toMatch(/tenant/i);
    expect(page.textContent).toContain("Your people, with the right access");
    expect(page.textContent).toContain("Access page by page");
    expect((await show(true)).textContent).not.toContain("Your people, with the right access");
  });

  it("does not offer sign-up while it is closed", async () => {
    expect((await show(true)).querySelector('a[href="/signup"]')).not.toBeNull();
    expect((await show(false)).querySelector('a[href="/signup"]')).toBeNull();
  });

  it("hides a part without items", () => {
    const html = renderToStaticMarkup(
      <>
        <Features content={{ ...homeContent.features, areas: [] }} />
        {/* automation:start */}
        <Systems content={{ ...homeContent.systems, talks: [] }} />
        {/* automation:end */}
        <Building content={{ ...homeContent.building, steps: [] }} />
        <Start content={{ ...homeContent.start, steps: [] }} />
        <Questions content={{ ...homeContent.questions, items: [] }} />
      </>
    );
    expect(html).toBe("");
  });
});
