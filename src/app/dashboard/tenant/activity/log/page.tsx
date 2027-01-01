import type { Metadata } from "next";
import { Link } from "@/components/ui/link";
import { ActivityList } from "@/components/dashboard/activity/ActivityList";
import { ActivityFilters } from "@/components/dashboard/activity/ActivityFilters";
import { ActivityTabs } from "@/components/dashboard/activity/ActivityTabs";
import { Page } from "@/components/layout/Page";
import { ButtonLink, EmptyState } from "@/components/ui";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { Download, History } from "lucide-react";
import { requirePageAccess, requireVerifiedAllPermissions } from "@/lib/server/auth";
import { readLogTotal } from "@/lib/server/services/cleanup.service";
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

  const total = await readLogTotal(tenant.id);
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
      <ActivityList
        items={items}
        total={total}
        copyErrors={copyErrors}
        matching={query}
        canDelete={permissions.includes("records:delete") && !user.impersonated}
      />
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
