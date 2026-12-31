import type { RecordedEvent } from "@/lib/validation/session";

/** What a recorded terminal shows in a browser, so that a long session still opens at once. */
export const SHOWN_LINES = 2000;
/** Also for a program that redraws the screen without ever starting a line. */
const SHOWN_LETTERS = 500_000;

/** The last lines of the output, with the size the terminal had there. */
export function lastOutput(events: RecordedEvent[], lines = SHOWN_LINES): { shown: RecordedEvent[]; isCut: boolean } {
  let breaks = 0;
  let letters = 0;
  for (let index = events.length - 1; index >= 0; index--) {
    const [at, kind, text] = events[index]!;
    if (kind !== "o") continue;
    let from = text.length;
    // The newline that ends the line before the first shown one.
    while (from > 0 && letters < SHOWN_LETTERS) {
      if (text[from - 1] === "\n" && ++breaks > lines) break;
      from--;
      letters++;
    }
    if (from === 0) continue;
    const size = events.slice(0, index).findLast(([, earlier]) => earlier === "r");
    return { shown: [...(size ? [size] : []), [at, kind, text.slice(from)], ...events.slice(index + 1)], isCut: true };
  }
  return { shown: events, isCut: false };
}

/** A colour, a cursor move, a window title or another command to the terminal, or one letter. */
const PART = /\u001b\[([\d;?]*)[ -/]*([@-~])|\u001b\][^\u0007\u001b]*(?:\u0007|\u001b\\)?|\u001b[ -/]*.?|[\s\S]/gu;

/**
 * The output as plain text, for a .txt file. It follows what a shell does to edit one line. A program that
 * draws the whole screen, such as an editor, comes out mixed up.
 */
export function plainText(events: readonly RecordedEvent[]): string {
  const lines: string[] = [];
  let line: string[] = [];
  let column = 0;
  const end = () => {
    lines.push(line.join("").trimEnd());
    line = [];
    column = 0;
  };
  for (const match of events.map(([, kind, text]) => (kind === "o" ? text : "")).join("").matchAll(PART)) {
    const [part, amount, command] = match;
    const count = Number.parseInt(amount ?? "", 10) || 1;
    if (command === "C") column = Math.min(column + count, 1000);
    else if (command === "D") column = Math.max(0, column - count);
    else if (command === "G") column = Math.min(count, 1000) - 1;
    else if (command === "K" && !amount) line.length = Math.min(line.length, column);
    else if (command === "P") line.splice(column, count);
    else if (command === "@") line.splice(column, 0, ...Array<string>(Math.min(count, 1000)).fill(" "));
    else if (part === "\n") end();
    else if (part === "\r") column = 0;
    else if (part === "\b") column = Math.max(0, column - 1);
    else if (part === "\t" || part >= " ") {
      while (line.length < column) line.push(" ");
      line[column++] = part;
    }
  }
  if (line.length) end();
  return lines.map((text) => `${text}\n`).join("");
}
