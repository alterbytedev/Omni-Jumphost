"use client";

import { useEffect, useRef } from "react";
import "@xterm/xterm/css/xterm.css";
import type { IMarker, Terminal } from "@xterm/xterm";
import { SHOWN_LINES } from "@/lib/transcript";

/**
 * All that the host printed, in a terminal that takes no keys. `times` are moments to jump to, oldest first;
 * `jump` asks for one of them, and a new object asks again.
 */
export function RecordedScreen({ events, times = [], jump }: { events: [number, "o" | "i" | "r", string][]; times?: readonly number[]; jump?: { at: number } }) {
  const screen = useRef<HTMLDivElement>(null);
  const shown = useRef<{ terminal: Terminal; marks: Map<number, IMarker> }>(null);
  useEffect(() => {
    const element = screen.current;
    if (!element) return;
    let dispose: (() => void) | undefined;
    let hasLeft = false;
    void import("@xterm/xterm").then(({ Terminal }) => {
      if (hasLeft) return;
      const terminal = new Terminal({
        fontFamily: getComputedStyle(element).fontFamily, fontSize: 12, scrollback: SHOWN_LINES, disableStdin: true,
        theme: { background: getComputedStyle(element).backgroundColor },
      });
      terminal.open(element);
      const marks = new Map<number, IMarker>();
      let next = 0;
      // Where the cursor stood when each moment came: written text waits in a queue, so this takes its turn too.
      const markUpTo = (time: number) => {
        while (next < times.length && times[next]! <= time) {
          const at = times[next++]!;
          terminal.write("", () => {
            const marker = terminal.registerMarker(0);
            if (marker) marks.set(at, marker);
          });
        }
      };
      for (const [time, kind, text] of events) {
        markUpTo(time);
        if (kind === "o") terminal.write(text);
        else if (kind === "r") {
          const [cols, rows] = text.split("x").map(Number);
          // The size changes in its turn, too.
          if (cols && rows) terminal.write("", () => terminal.resize(cols, Math.min(rows, 40)));
        }
      }
      markUpTo(Infinity);
      shown.current = { terminal, marks };
      dispose = () => terminal.dispose();
    });
    return () => {
      hasLeft = true;
      shown.current = null;
      dispose?.();
    };
  }, [events, times]);
  useEffect(() => {
    if (!jump || !shown.current) return;
    const { terminal, marks } = shown.current;
    const line = marks.get(jump.at)?.line;
    if (line === undefined) return;
    terminal.scrollToLine(line);
    // Marks the line that was asked for.
    terminal.selectLines(line, line);
    screen.current?.scrollIntoView({ block: "nearest" });
  }, [jump]);
  return <div ref={screen} role="region" aria-label="Recorded screen" className="dark overflow-auto rounded-md border border-border bg-background p-1 font-mono text-foreground" />;
}
