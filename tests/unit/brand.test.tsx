import { renderToStaticMarkup } from "react-dom/server";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { Brand } from "@/components/layout/Brand";

const app = vi.hoisted(() => ({ name: "Alterbyte" }));
vi.mock("@/components/providers/app-name-provider", () => ({ useAppName: () => app.name }));
vi.mock("@/components/ui/link", () => ({ Link: (props: object) => <a {...props} /> }));

describe("Brand", () => {
  beforeEach(() => {
    app.name = "Alterbyte";
  });

  it("shows the logo's own letters for Alterbyte, with the name for screen readers", () => {
    const html = renderToStaticMarkup(<Brand href="/" />);
    expect(html).toContain('viewBox="0 0 794.92 132"');
    expect(html).toContain('<span class="sr-only">Alterbyte</span>');
  });

  it("shows the mark beside any other name", () => {
    app.name = "Acme";
    const html = renderToStaticMarkup(<Brand href="/" />);
    expect(html).toContain('viewBox="0 0 148.58 104"');
    expect(html).toContain(">Acme</span>");
  });
});
