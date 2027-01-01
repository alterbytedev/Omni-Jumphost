"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { RefreshCw } from "lucide-react";
import { Badge, Button } from "@/components/ui";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import type { RunningSession } from "@/lib/types";
import { idleText } from "@/lib/utils";
import { PROTOCOL_NAMES, type HostProtocol } from "@/lib/validation/host";
import { LocalTime } from "@/components/providers/time-zone-provider";
import { EndSessionDialog } from "./EndSessionDialog";


/** `sessions` is null when the jump host does not answer. */
export function RunningSessions({ sessions, canEnd }: { sessions: RunningSession[] | null; canEnd: boolean }) {
  const router = useRouter();
  const [ending, setEnding] = useState<RunningSession | null>(null);

  return (
    <section aria-labelledby="running-now" className="space-y-2">
      <div className="flex items-center justify-between gap-2">
        <h2 id="running-now" className="text-sm font-semibold">Running now</h2>
        <Button variant="ghost" size="sm" onClick={() => router.refresh()}>
          <RefreshCw />
          Refresh
        </Button>
      </div>
      {!sessions?.length ? (
        <p className="text-sm text-muted-foreground">{sessions ? "No session is running." : "The jump host does not answer."}</p>
      ) : (
        <Table stacked>
          <TableHeader>
            <TableRow>
              <TableHead>Since</TableHead>
              <TableHead>Who</TableHead>
              <TableHead>Host</TableHead>
              <TableHead>Notes</TableHead>
              <TableHead>State</TableHead>
              {canEnd && <TableHead><span className="sr-only">Actions</span></TableHead>}
            </TableRow>
          </TableHeader>
          <TableBody>
            {sessions.map((session) => (
              <TableRow key={session.id}>
                <TableCell label="Since" className="whitespace-nowrap text-muted-foreground"><LocalTime value={session.since} /></TableCell>
                <TableCell label="Who" className="font-medium wrap-anywhere">{session.who}</TableCell>
                <TableCell label="Host" className="wrap-anywhere">
                  {session.host} <span className="text-muted-foreground">{PROTOCOL_NAMES[session.type as HostProtocol] ?? session.type}</span>
                </TableCell>
                <TableCell label="Notes" className="wrap-anywhere text-muted-foreground">{session.notes}</TableCell>
                <TableCell label="State" className="whitespace-nowrap">
                  {idleText(session.idleSeconds)}
                  {session.kept && <Badge variant="secondary" className="ml-2">Always-on</Badge>}
                </TableCell>
                {canEnd && (
                  <TableCell className="text-right">
                    <Button variant="outline" size="sm" aria-label={`End the session of ${session.who} with ${session.host}`} onClick={() => setEnding(session)}>
                      End
                    </Button>
                  </TableCell>
                )}
              </TableRow>
            ))}
          </TableBody>
        </Table>
      )}
      <EndSessionDialog session={ending} onClose={() => setEnding(null)} />
    </section>
  );
}
