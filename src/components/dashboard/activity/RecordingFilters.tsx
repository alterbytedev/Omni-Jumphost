"use client";

import { useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { Search } from "lucide-react";
import { Button, Input } from "@/components/ui";
import { SegmentedControl } from "@/components/ui/segmented-control";
import { toRecordingQuery, type RecordingKind, type RecordingParams } from "@/lib/validation/activity";

const KINDS: { value: RecordingKind; label: string }[] = [
  { value: "all", label: "All" },
  { value: "ssh", label: "SSH" },
  { value: "telnet", label: "Telnet" },
  { value: "rdp", label: "RDP" },
  { value: "browser", label: "Browser" },
];

const RANGES: { value: RecordingParams["range"]; label: string }[] = [
  { value: "all", label: "All time" },
  { value: "24h", label: "Last 24 hours" },
  { value: "7d", label: "Last 7 days" },
  { value: "30d", label: "Last 30 days" },
];

/** The filter lives in the address, so a filtered list can be shared and reloaded. */
export function RecordingFilters({ params }: { params: RecordingParams }) {
  const router = useRouter();
  const [isPending, start] = useTransition();
  const [chosen, setChosen] = useState(params);

  function apply(next: RecordingParams) {
    setChosen(next);
    start(() => router.push(`?${new URLSearchParams(toRecordingQuery(next))}`, { scroll: false }));
  }

  return (
    <div className="flex flex-wrap items-center gap-x-4 gap-y-2" aria-busy={isPending}>
      <div className="max-w-full overflow-x-auto">
        <SegmentedControl label="Kind of session" options={KINDS} value={chosen.kind} onValueChange={(kind) => apply({ ...chosen, kind })} />
      </div>
      <div className="max-w-full overflow-x-auto">
        <SegmentedControl label="Period" options={RANGES} value={chosen.range} onValueChange={(range) => apply({ ...chosen, range })} />
      </div>
      <div role="search" className="flex min-w-0 flex-1 basis-64 items-center gap-2">
        <div className="relative flex-1">
          <Search className="pointer-events-none absolute top-1/2 left-2 size-3.5 -translate-y-1/2 text-muted-foreground" aria-hidden="true" />
          <Input type="search" aria-label="Search by person, host or notes" placeholder="Person, host or notes" value={chosen.q} onChange={(event) => setChosen({ ...chosen, q: event.target.value })} onKeyDown={(event) => { if (event.key === "Enter") apply(chosen); }} className="h-8 pl-7" />
        </div>
        <Button variant="outline" className="h-8" onClick={() => apply(chosen)}>Search</Button>
      </div>
    </div>
  );
}
