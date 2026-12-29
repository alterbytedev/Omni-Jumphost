import type { ReactNode } from "react";
import { cn } from "@/lib/utils";

const tones = {
  success: "bg-success",
  warning: "bg-warning",
  destructive: "bg-destructive",
  neutral: "bg-muted-foreground",
};

/** State of a record: its name on a solid colour, so colour is never the only cue. */
export function Status({
  tone,
  children,
}: {
  tone: keyof typeof tones;
  children: ReactNode;
}) {
  return (
    <span
      className={cn(
        "inline-flex h-5 items-center rounded-sm px-1.5 align-middle text-[0.6875rem] font-semibold whitespace-nowrap text-background uppercase",
        tones[tone]
      )}
    >
      {children}
    </span>
  );
}
