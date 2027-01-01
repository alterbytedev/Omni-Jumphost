"use client";

import { useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { useTimeZone } from "@/components/providers/time-zone-provider";
import { Button, Input, Label } from "@/components/ui";
import { SegmentedControl } from "@/components/ui/segmented-control";
import { formatDateTime } from "@/lib/utils";
import { toActivityQuery, type ActivityParams, type ActivityRange, type ActivityType } from "@/lib/validation/activity";

const TYPES: { value: ActivityType; label: string }[] = [
  { value: "all", label: "All" },
  { value: "changes", label: "Changes" },
  { value: "sessions", label: "Sessions" },
];

const RANGES: { value: ActivityRange; label: string }[] = [
  { value: "all", label: "All time" },
  { value: "24h", label: "Last 24 hours" },
  { value: "7d", label: "Last 7 days" },
  { value: "30d", label: "Last 30 days" },
  { value: "custom", label: "Custom" },
];

/** The filter lives in the address, so a filtered log can be shared and reloaded. */
export function ActivityFilters({ params }: { params: ActivityParams }) {
  const router = useRouter();
  // "GMT+7", as the times in the table say it.
  const zoneName = formatDateTime(new Date(), useTimeZone()).split(" ").pop();
  const [isPending, start] = useTransition();
  const [chosen, setChosen] = useState(params);

  function apply(next: ActivityParams) {
    setChosen(next);
    // Custom waits for Apply.
    start(() => router.push(`?${new URLSearchParams(toActivityQuery(next))}`, { scroll: false }));
  }

  return (
    <div className="flex flex-wrap items-end gap-x-4 gap-y-2" aria-busy={isPending}>
      <div className="max-w-full overflow-x-auto">
        <SegmentedControl label="What to show" options={TYPES} value={chosen.type} onValueChange={(type) => apply({ ...chosen, type })} />
      </div>
      <div className="max-w-full overflow-x-auto">
        <SegmentedControl label="Period" options={RANGES} value={chosen.range} onValueChange={(range) => (range === "custom" ? setChosen({ ...chosen, range }) : apply({ ...chosen, range }))} />
      </div>
      {chosen.range === "custom" && (
        <div className="flex flex-wrap items-end gap-2">
          {(["from", "to"] as const).map((end) => (
            <div key={end} className="space-y-1">
              <Label htmlFor={`log-${end}`}>{end === "from" ? "From" : "To"} ({zoneName})</Label>
              <Input id={`log-${end}`} type="datetime-local" value={chosen[end] ?? ""} onChange={(event) => setChosen({ ...chosen, [end]: event.target.value || undefined })} />
            </div>
          ))}
          <Button variant="outline" onClick={() => apply(chosen)} disabled={!chosen.from && !chosen.to}>Apply</Button>
        </div>
      )}
    </div>
  );
}
