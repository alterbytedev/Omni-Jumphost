import type { Metadata } from "next";
import { Link } from "@/components/ui/link";
import { RunningSessions } from "@/components/dashboard/activity/RunningSessions";
import { Page } from "@/components/layout/Page";
import { ButtonLink, EmptyState } from "@/components/ui";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { Download, History } from "lucide-react";
import { requirePageAccess, requireVerifiedAllPermissions } from "@/lib/server/auth";
import { listActivity, readLogRetention } from "@/lib/server/services/activity.service";
import { listRunning } from "@/lib/server/services/live-session.service";
import { getPermissions } from "@/lib/server/permissions";
import { readCopyErrors } from "@/lib/server/services/recording-copy.service";
import { getActiveTenant } from "@/lib/server/tenant";
import { buttonVariants } from "@/lib/button-variants";
import { formatDateTime } from "@/lib/utils";

export const metadata: Metadata = { title: "Audit log" };

export default async function ActivityPage({
  searchParams,
}: {
  searchParams: Promise<{ before?: string; after?: string }>;
}) {
  const user = await requirePageAccess("/dashboard/tenant/activity");
  await requireVerifiedAllPermissions("tenant:activity");
  const tenant = await getActiveTenant(user);

  const { before, after } = await searchParams;
  const [{ items, olderCursor, newerCursor }, retention, running, permissions] = await Promise.all([
    listActivity(tenant.id, { before, after }),
    readLogRetention(tenant.id),
    listRunning(tenant.id),
    getPermissions(user),
  ]);

  const copyErrors = await readCopyErrors(tenant.id, items.flatMap((entry) => entry.recordingId ?? []));

  return (
    <Page
      title="Audit log"
      description={`Who connected where and who changed what in ${tenant.name}. Entries are kept for ${retention} days.`}
      actions={items.length > 0 && <a className={buttonVariants({ variant: "outline", size: "sm" })} href="/api/activity/export" download><Download />Export CSV</a>}
    >
      <RunningSessions sessions={running} canEnd={permissions.includes("sessions:end")} />
      {items.length === 0 ? (
        <EmptyState icon={History} title="Nothing yet" description="Connections and changes show up here." />
      ) : (
        <Table stacked>
          <TableHeader>
            <TableRow>
              <TableHead>When (UTC)</TableHead>
              <TableHead>Who</TableHead>
              <TableHead>What</TableHead>
              <TableHead>Notes</TableHead>
            </TableRow>
          </TableHeader>
          <TableBody>
            {items.map((entry) => (
              <TableRow key={entry.id}>
                <TableCell label="When" className="whitespace-nowrap text-muted-foreground">
                  {formatDateTime(entry.createdAt)}
                </TableCell>
                <TableCell label="Who" className="font-medium wrap-anywhere">
                  {entry.actor}
                </TableCell>
                <TableCell label="What" className="wrap-anywhere">
                  {entry.summary}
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
      {(olderCursor || newerCursor) && (
        <div className="flex justify-end gap-2">
          {newerCursor && (
            <ButtonLink variant="outline" size="sm" href={`?after=${encodeURIComponent(newerCursor)}`}>
              Newer
            </ButtonLink>
          )}
          {olderCursor && (
            <ButtonLink variant="outline" size="sm" href={`?before=${encodeURIComponent(olderCursor)}`}>
              Older
            </ButtonLink>
          )}
        </div>
      )}
    </Page>
  );
}
