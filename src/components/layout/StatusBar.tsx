"use client";

import { useSyncExternalStore } from "react";
import { formatDateTime } from "@/lib/utils";

/** Looks every second, and draws when the minute changes. The server has no time, so both sides start the same. */
const everySecond = (tell: () => void) => {
  const timer = setInterval(tell, 1000);
  return () => clearInterval(timer);
};
const getMinute = () => Math.floor(Date.now() / 60_000);

interface StatusBarProps {
  /** Facts about where people are, on the left. */
  facts: { label: string; value: string }[];
}

/** The line at the bottom of every dashboard page. */
export function StatusBar({ facts }: StatusBarProps) {
  const minute = useSyncExternalStore(everySecond, getMinute, () => 0);

  return (
    <footer
      data-slot="bar"
      className="dark sticky bottom-0 z-30 flex h-7 shrink-0 items-center gap-4 overflow-hidden bg-bar px-3 text-xs whitespace-nowrap text-foreground uppercase print:hidden"
    >
      {facts.map(({ label, value }) => (
        <span key={label} className="truncate max-sm:nth-[n+3]:hidden">
          <span className="text-muted-foreground">{label}:</span> {value}
        </span>
      ))}
      <span className="ml-auto tabular-nums">
        <span className="text-muted-foreground max-sm:sr-only">Local time:</span> {minute ? formatDateTime(new Date(minute * 60_000)) : ""}
      </span>
    </footer>
  );
}
