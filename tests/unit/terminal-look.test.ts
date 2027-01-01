import { describe, expect, it } from "vitest";
import { terminalLook } from "@/components/dashboard/hosts/terminal-look";
import { DEFAULT_TERMINAL_PREFS } from "@/lib/validation/terminal";

const page = { fontFamily: "Plex", background: "rgb(1, 2, 3)" };

describe("the look of a terminal", () => {
  it("takes the font and ground of the page, unless another is chosen", () => {
    expect(terminalLook(DEFAULT_TERMINAL_PREFS, page)).toEqual({ fontFamily: "Plex", fontSize: 12, theme: { background: "rgb(1, 2, 3)" } });
    const chosen = terminalLook({ ...DEFAULT_TERMINAL_PREFS, theme: "light", font: "courier", fontSize: 16 }, page);
    expect(chosen.theme.background).toBe("#ffffff");
    expect(chosen.fontFamily).toContain("Courier");
    expect(chosen.fontSize).toBe(16);
  });
});
