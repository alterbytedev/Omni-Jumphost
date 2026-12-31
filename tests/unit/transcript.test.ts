import { describe, expect, it } from "vitest";
import { lastOutput, plainText } from "@/lib/transcript";
import type { RecordedEvent } from "@/lib/validation/session";

const numbered = (from: number, to: number) => Array.from({ length: to - from + 1 }, (_, index) => `line ${from + index}\r\n`).join("");

describe("the lines shown of a recorded terminal", () => {
  it("are all of a short session", () => {
    const events: RecordedEvent[] = [[0, "r", "80x24"], [1, "o", numbered(1, 3)]];
    expect(lastOutput(events, 5)).toEqual({ shown: events, isCut: false });
  });

  it("are the last ones of a long session, with the size of the terminal", () => {
    const events: RecordedEvent[] = [[0, "r", "80x24"], [1, "o", numbered(1, 50)], [2, "i", "ls\r"], [3, "o", numbered(51, 52)]];
    const { shown, isCut } = lastOutput(events, 5);
    expect(isCut).toBe(true);
    expect(shown[0]).toEqual([0, "r", "80x24"]);
    expect(plainText(shown)).toBe("line 48\nline 49\nline 50\nline 51\nline 52\n");
  });

  it("are cut also when the output never starts a line", () => {
    const [[, , text]] = lastOutput([[0, "o", "x".repeat(600_000)]], 5).shown;
    expect(text).toHaveLength(500_000);
  });
});

describe("the text file of a recorded terminal", () => {
  const text = (output: string) => plainText([[0, "o", output], [1, "i", "not printed"]]);

  it("leaves out colours and window titles", () => {
    expect(text("\u001b]0;root@web\u0007\u001b[01;32mroot@web\u001b[0m:~# ls\r\n")).toBe("root@web:~# ls\n");
  });

  it("follows the editing of a line", () => {
    expect(text("$ lx\b\u001b[Ks\r\n")).toBe("$ ls\n");
    expect(text("abcd\u001b[2D\u001b[P\r\n")).toBe("abd\n");
    expect(text("10%\r99%\r\n")).toBe("99%\n");
  });
});
