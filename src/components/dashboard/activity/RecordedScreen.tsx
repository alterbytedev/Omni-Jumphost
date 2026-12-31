"use client";

import { useEffect, useRef } from "react";
import "@xterm/xterm/css/xterm.css";
import { SHOWN_LINES } from "@/lib/transcript";

/** All that the host printed, in a terminal that takes no keys. */
export function RecordedScreen({ events }: { events: [number, "o" | "i" | "r", string][] }) {
  const screen = useRef<HTMLDivElement>(null);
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
      for (const [, kind, text] of events) {
        if (kind === "o") terminal.write(text);
        else if (kind === "r") {
          const [cols, rows] = text.split("x").map(Number);
          // Written text waits in a queue, so the size changes in its turn.
          if (cols && rows) terminal.write("", () => terminal.resize(cols, Math.min(rows, 40)));
        }
      }
      dispose = () => terminal.dispose();
    });
    return () => {
      hasLeft = true;
      dispose?.();
    };
  }, [events]);
  return <div ref={screen} role="region" aria-label="Recorded screen" className="dark overflow-auto rounded-md border border-border bg-background p-1 font-mono text-foreground" />;
}
