/** Makes lines of what was typed in a terminal, key by key. What a key did on the host is on the screen, not here. */
export function typedLines(events: readonly (readonly [number, string, string])[]): { at: number; text: string }[] {
  const lines: { at: number; text: string }[] = [];
  let text = "";
  let at = 0;
  const end = (mark = "") => {
    if (text || mark) lines.push({ at, text: text + mark });
    text = "";
  };
  for (const [time, kind, typed] of events) {
    if (kind !== "i") continue;
    // Arrows, function keys and the like.
    for (const letter of typed.replace(/\u001b(\[[\d;?]*[ -/]*[@-~]|O.|.)?/g, "")) {
      if (!text) at = time;
      if (letter === "\r" || letter === "\n") end();
      else if (letter === "\u007f" || letter === "\b") text = text.slice(0, -1);
      else if (letter === "\u0003") end("^C");
      else if (letter === "\u0004") end("^D");
      else if (letter === "\t") text += "⇥";
      else if (letter >= " ") text += letter;
    }
  }
  end();
  return lines;
}
