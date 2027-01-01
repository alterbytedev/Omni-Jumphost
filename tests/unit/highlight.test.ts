import { describe, expect, it } from "vitest";
import { createHighlighter } from "@/lib/highlight";

const encode = (text: string) => new TextEncoder().encode(text);
const decode = (bytes: Uint8Array) => new TextDecoder().decode(bytes);
/** Colors as <r>, <g>, <c> and </>, so a test can be read. */
const readable = (text: string) => text.replaceAll("\x1b[31m", "<r>").replaceAll("\x1b[32m", "<g>").replaceAll("\x1b[36m", "<c>").replaceAll("\x1b[39m", "</>");
const run = (...parts: string[]) => {
  const highlight = createHighlighter();
  return parts.map((part) => readable(decode(highlight(encode(part), true))));
};

describe("highlighting of a terminal", () => {
  it("colors trouble red, health green and addresses cyan", () => {
    expect(run("Gi0/1 is up, line protocol is down 10.0.0.1/24")).toEqual(["Gi0/1 is <g>up</>, line protocol is <r>down</> <c>10.0.0.1/24</>"]);
    expect(run("Login FAILED: connection refused. err-disabled")).toEqual(["Login <r>FAILED</>: connection <r>refused</>. <r>err-disabled</>"]);
  });

  it("leaves other words and numbers alone", () => {
    const text = "uptime setup update download 10.0.0.999 1.2.3 0 input errors, 0 errors";
    expect(run(text)).toEqual([text]);
  });

  it("keeps the colors of the host", () => {
    expect(run("\x1b[33mdown\x1b[0m up")).toEqual(["\x1b[33mdown\x1b[0m <g>up</>"]);
    expect(run("\x1b[38;5;0mup\x1b[0m \x1b[7mup\x1b[27m")).toEqual(["\x1b[38;5;0mup\x1b[0m \x1b[7mup\x1b[27m"]);
    // A color set in one part still counts in the next.
    expect(run("\x1b[1;32m", "down")).toEqual(["\x1b[1;32m", "down"]);
  });

  it("leaves a full screen program alone", () => {
    expect(run("\x1b[?1049h", "down up", "\x1b[?1049l", "down")).toEqual(["\x1b[?1049h", "down up", "\x1b[?1049l", "<r>down</>"]);
  });

  it("does not break an escape sequence or a title that arrives in two parts", () => {
    expect(run("\x1b[3", "1mdown")).toEqual(["\x1b[3", "1mdown"]);
    expect(run("\x1b]0;link down\x07up")).toEqual(["\x1b]0;link down\x07<g>up</>"]);
    expect(run("\x1b]0;li", "nk down\x07")).toEqual(["\x1b]0;li", "nk down\x07"]);
  });

  it("gives every other byte back as it came, and everything when off", () => {
    const highlight = createHighlighter();
    const bytes = Uint8Array.from([0xe2, 0x9c, 0x93, 0x20, 0xff, 0x00]);
    expect(highlight(bytes, true)).toEqual(bytes);
    expect(decode(highlight(encode("down"), false))).toBe("down");
  });
});
