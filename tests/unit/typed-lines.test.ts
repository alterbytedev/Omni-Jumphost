import { describe, expect, it } from "vitest";
import { typedLines } from "@/lib/typed-lines";

describe("what was typed", () => {
  it("is put into lines, with corrections done and arrows left out", () => {
    const events: [number, string, string][] = [[10, "i", "lx"], [20, "i", "\u007fs\u001b[A -l"], [30, "o", "ignored"], [40, "i", "\r"], [50, "i", "top\u0003"], [60, "i", "exit"]];
    expect(typedLines(events)).toEqual([{ at: 10, text: "ls -l" }, { at: 50, text: "top^C" }, { at: 60, text: "exit" }]);
  });
});
