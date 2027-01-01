import { Check, LoaderCircle, X } from "lucide-react";
import type { StepView } from "@/lib/diagnosis";
import { cn } from "@/lib/utils";

const DOTS = {
  passed: "border-success bg-success text-background",
  now: "border-primary text-primary",
  failed: "border-destructive bg-destructive text-background",
  "not tried": "border-border text-muted-foreground",
} as const;

/** The way to a host, step by step: how far a connect is, or where it failed. */
export function ConnectSteps({ steps }: { steps: readonly StepView[] }) {
  return (
    <ol aria-label="Steps of the connection" className="flex w-full items-start">
      {steps.map(({ label, result }, index) => (
        <li key={label} aria-current={result === "now" ? "step" : undefined} className="relative flex flex-1 flex-col items-center gap-1 text-center text-xs">
          {/* The way from the step before. */}
          {index > 0 && <span aria-hidden="true" className={cn("absolute top-3 right-1/2 h-0.5 w-full transition-colors duration-500", result === "not tried" ? "bg-border" : result === "failed" ? "bg-destructive" : "bg-success")} />}
          <span aria-hidden="true" className={cn("relative z-10 flex size-6 items-center justify-center rounded-full border-2 bg-card transition-colors duration-500", DOTS[result])}>
            {result === "passed" && <Check className="size-3.5" />}
            {result === "failed" && <X className="size-3.5" />}
            {result === "now" && <LoaderCircle className="size-3.5 animate-spin motion-reduce:animate-none" />}
          </span>
          <span className={cn(result === "not tried" && "text-muted-foreground", result === "failed" && "font-semibold text-destructive")}>{label}</span>
          <span className="sr-only">{result === "now" ? "in progress" : result}</span>
        </li>
      ))}
    </ol>
  );
}
