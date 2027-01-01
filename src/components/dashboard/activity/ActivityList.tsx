"use client";

import { History } from "lucide-react";
import { LocalTime, useTimeZone } from "@/components/providers/time-zone-provider";
import { Checkbox, EmptyState } from "@/components/ui";
import { Link } from "@/components/ui/link";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { deleteActivity } from "@/lib/server/cleanup-actions";
import { formatBytes } from "@/lib/files";
import { summaryInZone } from "@/lib/time-zones";
import { CleanupBar, TickAll, useTicked } from "./Cleanup";

interface Entry {
  id: string;
  actor: string;
  summary: string;
  notes: string | null;
  recordingId: string | null;
  createdAt: Date;
}

/** One page of the activity log with the size of all of it, and for who may: ticking and deleting. */
export function ActivityList({ items, total, copyErrors, matching, canDelete }: {
  items: Entry[];
  total: { count: number; bytes: number };
  copyErrors: Map<string, string>;
  matching: Record<string, string>;
  canDelete: boolean;
}) {
  const timeZone = useTimeZone();
  const ids = items.map(({ id }) => id);
  const ticked = useTicked(ids);

  return (
    <>
      <CleanupBar
        total={`${total.count === 1 ? "1 line" : `${total.count} lines`}, ${formatBytes(total.bytes)} in all`}
        chosen={canDelete ? ticked.chosen : null}
        matching={matching}
        noun="lines of the activity log"
        warning="The recordings stay. A line that says who deleted stays too."
        action={deleteActivity}
        done={(count) => `${count} deleted`}
        onDone={ticked.clear}
      />
      {items.length === 0 ? (
        Object.keys(matching).length ? (
          <EmptyState icon={History} title="Nothing matches" description="Choose another period or show everything." />
        ) : (
          <EmptyState icon={History} title="Nothing yet" description="Connections and changes show up here." />
        )
      ) : (
        <Table stacked>
          <TableHeader>
            <TableRow>
              {canDelete && <TableHead><TickAll ticked={ticked} ids={ids} /></TableHead>}
              <TableHead>When</TableHead>
              <TableHead>Who</TableHead>
              <TableHead>What</TableHead>
              <TableHead>Notes</TableHead>
            </TableRow>
          </TableHeader>
          <TableBody>
            {items.map((entry) => (
              <TableRow key={entry.id}>
                {canDelete && <TableCell label="Tick"><Checkbox aria-label={`Tick the line of ${entry.actor}: ${entry.summary}`} checked={ticked.has(entry.id)} onChange={() => ticked.toggle(entry.id)} /></TableCell>}
                <TableCell label="When" className="whitespace-nowrap text-muted-foreground">
                  <LocalTime value={entry.createdAt} />
                </TableCell>
                <TableCell label="Who" className="font-medium wrap-anywhere">
                  {entry.actor}
                </TableCell>
                <TableCell label="What" className="wrap-anywhere">
                  {summaryInZone(entry.summary, timeZone)}
                  {entry.recordingId && (
                    <Link href={`/dashboard/tenant/activity/${entry.recordingId}`} className="ml-2 font-medium text-primary hover:underline">View session</Link>
                  )}
                  {entry.recordingId && copyErrors.has(entry.recordingId) && (
                    <span className="block text-warning">Not copied to the remote storage yet: {copyErrors.get(entry.recordingId)}</span>
                  )}
                </TableCell>
                <TableCell label="Notes" className="wrap-anywhere text-muted-foreground">
                  {entry.notes}
                </TableCell>
              </TableRow>
            ))}
          </TableBody>
        </Table>
      )}
    </>
  );
}
