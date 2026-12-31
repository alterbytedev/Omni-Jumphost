import type { Metadata } from "next";
import { Link } from "@/components/ui/link";
import { ActivityFilters } from "@/components/dashboard/activity/ActivityFilters";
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
import { activityParamsSchema, toActivityFilter, toActivityQuery } from "@/lib/validation/activity";

export const metadata: Metadata = { title: "Audit log" };

export default async function ActivityPage({
  searchParams,
}: {
  searchParams: Promise<Record<string, string | undefined>>;
}) {
  const user = await requirePageAccess("/dashboard/tenant/activity");
  await requireVerifiedAllPermissions("tenant:activity");
  const tenant = await getActiveTenant(user);

  const search = await searchParams;
  const { before, after } = search;
  const params = activityParamsSchema.parse(search);
  const query = toActivityQuery(params);
  const isFiltered = Object.keys(query).length > 0;
  const pageLink = (cursor: Record<string, string>) => `?${new URLSearchParams({ ...query, ...cursor })}`;
  const [{ items, olderCursor, newerCursor }, retention, running, permissions] = await Promise.all([
    listActivity(tenant.id, { before, after }, toActivityFilter(params)),
    readLogRetention(tenant.id),
    listRunning(tenant.id),
    getPermissions(user),
  ]);

  const copyErrors = await readCopyErrors(tenant.id, items.flatMap((entry) => entry.recordingId ?? []));

  return (
    <Page
      title="Audit log"
      description={`Who connected where and who changed what in ${tenant.name}. Entries are kept for ${retention} days.`}
      actions={items.length > 0 && <a className={buttonVariants({ variant: "outline", size: "sm" })} href={`/api/activity/export?${new URLSearchParams(query)}`} download><Download />Export CSV</a>}
    >
      <RunningSessions sessions={running} canEnd={permissions.includes("sessions:end")} />
      <ActivityFilters key={JSON.stringify(params)} params={params} />
      {items.length === 0 ? (
        isFiltered ? (
          <EmptyState icon={History} title="Nothing matches" description={params.type === "recorded" ? "No recorded session in this period. What is recorded is set under Settings, Logs." : "Choose another period or show everything."} />
        ) : (
          <EmptyState icon={History} title="Nothing yet" description="Connections and changes show up here." />
        )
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
            <ButtonLink variant="outline" size="sm" href={pageLink({ after: newerCursor })}>
              Newer
            </ButtonLink>
          )}
          {olderCursor && (
            <ButtonLink variant="outline" size="sm" href={pageLink({ before: olderCursor })}>
              Older
            </ButtonLink>
          )}
        </div>
      )}
    </Page>
  );
}
