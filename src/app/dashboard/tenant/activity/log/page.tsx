import type { Metadata } from "next";
import { Link } from "@/components/ui/link";
import { ActivityFilters } from "@/components/dashboard/activity/ActivityFilters";
import { ActivityTabs } from "@/components/dashboard/activity/ActivityTabs";
import { Page } from "@/components/layout/Page";
import { ButtonLink, EmptyState } from "@/components/ui";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { Download, History } from "lucide-react";
import { requirePageAccess, requireVerifiedAllPermissions } from "@/lib/server/auth";
import { listActivity, readLogRetention } from "@/lib/server/services/activity.service";
import { readCopyErrors } from "@/lib/server/services/recording-copy.service";
import { getPermissions } from "@/lib/server/permissions";
import { getActiveTenant } from "@/lib/server/tenant";
import { buttonVariants } from "@/lib/button-variants";
import { cn } from "@/lib/utils";
import { LocalTime } from "@/components/providers/time-zone-provider";
import { activityParamsSchema, toActivityFilter, toActivityQuery } from "@/lib/validation/activity";
import { summaryInZone } from "@/lib/time-zones";

export const metadata: Metadata = { title: "Activity log" };

export default async function ActivityLogPage({
  searchParams,
}: {
  searchParams: Promise<Record<string, string | undefined>>;
}) {
  const user = await requirePageAccess("/dashboard/tenant/activity");
  await requireVerifiedAllPermissions("tenant:activity");
  const [tenant, permissions] = await Promise.all([getActiveTenant(user), getPermissions(user)]);

  const search = await searchParams;
  const { before, after } = search;
  const params = activityParamsSchema.parse(search);
  const query = toActivityQuery(params);
  const isFiltered = Object.keys(query).length > 0;
  const pageLink = (cursor: Record<string, string>) => `?${new URLSearchParams({ ...query, ...cursor })}`;
  const [{ items, olderCursor, newerCursor }, retention] = await Promise.all([
    listActivity(tenant.id, { before, after }, toActivityFilter(params, undefined, tenant.timeZone)),
    readLogRetention(tenant.id),
  ]);

  const copyErrors = await readCopyErrors(tenant.id, items.flatMap((entry) => entry.recordingId ?? []));

  return (
    <Page
      width="full"
      title="Recordings & logs"
      description={`Who connected where and who changed what in ${tenant.name}. Entries are kept for ${retention} days.`}
      actions={items.length > 0 && <a className={cn(buttonVariants({ variant: "outline", size: "sm" }))} href={`/api/activity/export?${new URLSearchParams(query)}`} download><Download />Export CSV</a>}
    >
      <ActivityTabs current="/dashboard/tenant/activity/log" canWatch={permissions.includes("sessions:watch")} />
      <ActivityFilters key={JSON.stringify(params)} params={params} />
      {items.length === 0 ? (
        isFiltered ? (
          <EmptyState icon={History} title="Nothing matches" description="Choose another period or show everything." />
        ) : (
          <EmptyState icon={History} title="Nothing yet" description="Connections and changes show up here." />
        )
      ) : (
        <Table stacked>
          <TableHeader>
            <TableRow>
              <TableHead>When</TableHead>
              <TableHead>Who</TableHead>
              <TableHead>What</TableHead>
              <TableHead>Notes</TableHead>
            </TableRow>
          </TableHeader>
          <TableBody>
            {items.map((entry) => (
              <TableRow key={entry.id}>
                <TableCell label="When" className="whitespace-nowrap text-muted-foreground">
                  <LocalTime value={entry.createdAt} />
                </TableCell>
                <TableCell label="Who" className="font-medium wrap-anywhere">
                  {entry.actor}
                </TableCell>
                <TableCell label="What" className="wrap-anywhere">
                  {summaryInZone(entry.summary, tenant.timeZone)}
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
