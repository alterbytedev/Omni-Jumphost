import type { Metadata } from "next";
import { Download, Film, Play, SquareTerminal } from "lucide-react";
import { ActivityTabs } from "@/components/dashboard/activity/ActivityTabs";
import { RecordingFilters } from "@/components/dashboard/activity/RecordingFilters";
import { RunningSessions } from "@/components/dashboard/activity/RunningSessions";
import { Page } from "@/components/layout/Page";
import { ButtonLink, EmptyState, Status } from "@/components/ui";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { buttonVariants } from "@/lib/button-variants";
import { cn } from "@/lib/utils";
import { requirePageAccess, requireVerifiedAllPermissions } from "@/lib/server/auth";
import { getPermissions } from "@/lib/server/permissions";
import { readLogRetention } from "@/lib/server/services/activity.service";
import { listRunning } from "@/lib/server/services/live-session.service";
import { readCopyErrors } from "@/lib/server/services/recording-copy.service";
import { listRecordings } from "@/lib/server/services/session-log.service";
import { getActiveTenant } from "@/lib/server/tenant";
import { LocalTime } from "@/components/providers/time-zone-provider";
import { recordingParamsSchema, toRecordingQuery } from "@/lib/validation/activity";

export const metadata: Metadata = { title: "Recordings & logs" };

const KINDS: Record<string, string> = { ssh: "SSH", telnet: "Telnet", rdp: "RDP", "browser-private": "Private browser", "browser-public": "Public browser" };

const lasted = (from: Date, to: Date): string => {
  const seconds = Math.max(0, Math.round((to.getTime() - from.getTime()) / 1000));
  return seconds < 60 ? `${seconds} s` : `${Math.round(seconds / 60)} min`;
};

export default async function RecordingsPage({ searchParams }: { searchParams: Promise<Record<string, string | undefined>> }) {
  const user = await requirePageAccess("/dashboard/tenant/activity");
  await requireVerifiedAllPermissions("tenant:activity");
  const tenant = await getActiveTenant(user);

  const search = await searchParams;
  const params = recordingParamsSchema.parse(search);
  const query = toRecordingQuery(params);
  const pageLink = (cursor: Record<string, string>) => `?${new URLSearchParams({ ...query, ...cursor })}`;
  const [{ items, olderCursor, newerCursor }, retention, running, permissions] = await Promise.all([
    listRecordings(tenant.id, params, { before: search.before, after: search.after }),
    readLogRetention(tenant.id),
    listRunning(tenant.id),
    getPermissions(user),
  ]);
  const copyErrors = await readCopyErrors(tenant.id, items.map(({ id }) => id));

  return (
    <Page width="full" title="Recordings & logs" description={`The recorded sessions of ${tenant.name}. They are kept for ${retention} days.`}>
      <ActivityTabs current="/dashboard/tenant/activity" canWatch={permissions.includes("sessions:watch")} />
      <RunningSessions sessions={running} canEnd={permissions.includes("sessions:end")} />
      <RecordingFilters key={JSON.stringify(params)} params={params} />
      {items.length === 0 ? (
        <EmptyState icon={Film} title={Object.keys(query).length ? "Nothing matches" : "No recordings yet"} description="What is recorded is set under Settings, Logs." />
      ) : (
        <Table stacked>
          <TableHeader>
            <TableRow>
              <TableHead>Started</TableHead>
              <TableHead>Type</TableHead>
              <TableHead>Host</TableHead>
              <TableHead>Who</TableHead>
              <TableHead>Lasted</TableHead>
              <TableHead className="w-full">Notes</TableHead>
              <TableHead><span className="sr-only">Actions</span></TableHead>
            </TableRow>
          </TableHeader>
          <TableBody>
            {items.map(({ id, startedAt, endedAt, protocol, screen, hostName, actor, notes }) => (
              <TableRow key={id}>
                <TableCell label="Started" className="whitespace-nowrap text-muted-foreground tabular-nums"><LocalTime value={startedAt} /></TableCell>
                <TableCell label="Type" className="whitespace-nowrap">
                  <span className="flex items-center gap-1.5">
                    {screen ? <Film className="size-4 text-primary" aria-hidden="true" /> : <SquareTerminal className="size-4 text-muted-foreground" aria-hidden="true" />}
                    {KINDS[protocol] ?? (screen ? "Screen" : "Terminal")}
                  </span>
                </TableCell>
                <TableCell label="Host" className="font-medium wrap-anywhere">{hostName}</TableCell>
                <TableCell label="Who" className="wrap-anywhere">{actor}</TableCell>
                <TableCell label="Lasted" className="whitespace-nowrap text-muted-foreground tabular-nums">{endedAt ? lasted(startedAt, endedAt) : <Status tone="neutral">No end</Status>}</TableCell>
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
      {(olderCursor || newerCursor) && (
        <div className="flex justify-end gap-2">
          {newerCursor && <ButtonLink variant="outline" size="sm" href={pageLink({ after: newerCursor })}>Newer</ButtonLink>}
          {olderCursor && <ButtonLink variant="outline" size="sm" href={pageLink({ before: olderCursor })}>Older</ButtonLink>}
        </div>
      )}
    </Page>
  );
}
