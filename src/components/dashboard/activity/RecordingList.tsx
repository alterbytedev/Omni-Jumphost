"use client";

import { Download, Film, Play, SquareTerminal } from "lucide-react";
import { LocalTime } from "@/components/providers/time-zone-provider";
import { ButtonLink, Checkbox, EmptyState, Status } from "@/components/ui";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { buttonVariants } from "@/lib/button-variants";
import { deleteRecordings } from "@/lib/server/cleanup-actions";
import { formatBytes } from "@/lib/files";
import { cn, durationText } from "@/lib/utils";
import { CleanupBar, TickAll, useTicked } from "./Cleanup";

const KINDS: Record<string, string> = { ssh: "SSH", telnet: "Telnet", rdp: "RDP", "browser-private": "Private browser", "browser-public": "Public browser" };

interface Recording {
  id: string;
  actor: string;
  hostName: string;
  protocol: string;
  notes: string | null;
  startedAt: Date;
  endedAt: Date | null;
  screen: boolean;
}

/** One page of recordings with the size of each, and for who may: ticking and deleting. */
export function RecordingList({ items, sizes, total, copyErrors, matching, canDelete }: {
  items: Recording[];
  sizes: Record<string, number>;
  total: { count: number; bytes: number };
  copyErrors: Map<string, string>;
  matching: Record<string, string>;
  canDelete: boolean;
}) {
  const ids = items.map(({ id }) => id);
  const ticked = useTicked(ids);

  return (
    <>
      <CleanupBar
        total={`${total.count === 1 ? "1 recording" : `${total.count} recordings`}, ${formatBytes(total.bytes)} in all`}
        chosen={canDelete ? ticked.chosen : null}
        matching={matching}
        noun="recordings"
        warning="Their screen files and their copies on the remote storage go too. One that still runs stays."
        action={deleteRecordings}
        done={({ deleted, kept }) => `${deleted} deleted${kept ? `, ${kept} still running and kept` : ""}`}
        onDone={ticked.clear}
      />
      {items.length === 0 ? (
        <EmptyState icon={Film} title={Object.keys(matching).length ? "Nothing matches" : "No recordings yet"} description="What is recorded is set under Settings, Logs." />
      ) : (
        <Table stacked>
          <TableHeader>
            <TableRow>
              {canDelete && <TableHead><TickAll ticked={ticked} ids={ids} /></TableHead>}
              <TableHead>Started</TableHead>
              <TableHead>Type</TableHead>
              <TableHead>Host</TableHead>
              <TableHead>Who</TableHead>
              <TableHead>Lasted</TableHead>
              <TableHead className="text-right">Size</TableHead>
              <TableHead className="w-full">Notes</TableHead>
              <TableHead><span className="sr-only">Actions</span></TableHead>
            </TableRow>
          </TableHeader>
          <TableBody>
            {items.map(({ id, startedAt, endedAt, protocol, screen, hostName, actor, notes }) => (
              <TableRow key={id}>
                {canDelete && <TableCell label="Tick"><Checkbox aria-label={`Tick the session of ${actor} on ${hostName}`} checked={ticked.has(id)} onChange={() => ticked.toggle(id)} /></TableCell>}
                <TableCell label="Started" className="whitespace-nowrap text-muted-foreground tabular-nums"><LocalTime value={startedAt} /></TableCell>
                <TableCell label="Type" className="whitespace-nowrap">
                  <span className="flex items-center gap-1.5">
                    {screen ? <Film className="size-4 text-primary" aria-hidden="true" /> : <SquareTerminal className="size-4 text-muted-foreground" aria-hidden="true" />}
                    {KINDS[protocol] ?? (screen ? "Screen" : "Terminal")}
                  </span>
                </TableCell>
                <TableCell label="Host" className="font-medium wrap-anywhere">{hostName}</TableCell>
                <TableCell label="Who" className="wrap-anywhere">{actor}</TableCell>
                <TableCell label="Lasted" className="whitespace-nowrap text-muted-foreground tabular-nums">{endedAt ? durationText(endedAt.getTime() - startedAt.getTime()) : <Status tone="neutral">No end</Status>}</TableCell>
                <TableCell label="Size" className="whitespace-nowrap text-right text-muted-foreground tabular-nums">{formatBytes(sizes[id] ?? 0)}</TableCell>
                <TableCell label="Notes" className="wrap-anywhere text-muted-foreground">
                  {notes}
                  {copyErrors.has(id) && <span className="block text-warning">Not copied to the remote storage yet: {copyErrors.get(id)}</span>}
                </TableCell>
                <TableCell label="Actions">
                  <div className="flex justify-end gap-1">
                    <ButtonLink variant="outline" size="xs" href={`/dashboard/tenant/activity/${id}`} aria-label={`${screen ? "Play" : "View"} the session of ${actor} on ${hostName}`}><Play />{screen ? "Play" : "View"}</ButtonLink>
                    {!screen && (
                      <a className={cn(buttonVariants({ variant: "ghost", size: "xs" }))} href={`/api/activity/recordings/${id}/text`} download aria-label={`Download the session of ${actor} on ${hostName} as text`}><Download />.txt</a>
                    )}
                  </div>
                </TableCell>
              </TableRow>
            ))}
          </TableBody>
        </Table>
      )}
    </>
  );
}
