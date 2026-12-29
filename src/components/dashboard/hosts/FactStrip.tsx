import type { ReactNode } from "react";

/** Short facts in one line, as "HOSTS: 7". For figures of a page on their own, use `StatGroup`. */
export function FactStrip({ facts }: { facts: { label: string; value: ReactNode }[] }) {
  return (
    <dl className="flex flex-wrap gap-y-1 divide-x divide-border rounded-lg border border-border bg-muted/40 py-2 text-xs">
      {facts.map(({ label, value }) => (
        <div key={label} className="flex min-h-5 items-center gap-1.5 px-3">
          <dt className="shrink-0 text-muted-foreground uppercase">{label}:</dt>
          <dd className="font-semibold wrap-anywhere tabular-nums">{value}</dd>
        </div>
      ))}
    </dl>
  );
}
