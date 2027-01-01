import type { Metadata } from "next";
import { ActivityTabs } from "@/components/dashboard/activity/ActivityTabs";
import { RecordingFilters } from "@/components/dashboard/activity/RecordingFilters";
import { RecordingList } from "@/components/dashboard/activity/RecordingList";
import { RunningSessions } from "@/components/dashboard/activity/RunningSessions";
import { Page } from "@/components/layout/Page";
import { ButtonLink } from "@/components/ui";
import { requirePageAccess, requireVerifiedAllPermissions } from "@/lib/server/auth";
import { getPermissions } from "@/lib/server/permissions";
import { readLogRetention } from "@/lib/server/services/activity.service";
import { readRecordingSizes, readRecordingTotal } from "@/lib/server/services/cleanup.service";
import { listRunning } from "@/lib/server/services/live-session.service";
import { readCopyErrors } from "@/lib/server/services/recording-copy.service";
import { listRecordings } from "@/lib/server/services/session-log.service";
import { getActiveTenant } from "@/lib/server/tenant";
import { recordingParamsSchema, toRecordingQuery } from "@/lib/validation/activity";

export const metadata: Metadata = { title: "Recordings & logs" };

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
  const ids = items.map(({ id }) => id);
  const [copyErrors, sizes, total] = await Promise.all([readCopyErrors(tenant.id, ids), readRecordingSizes(tenant.id, ids), readRecordingTotal(tenant.id)]);

  return (
    <Page width="full" title="Recordings & logs" description={`The recorded sessions of ${tenant.name}. They are kept for ${retention} days.`}>
      <ActivityTabs current="/dashboard/tenant/activity" canWatch={permissions.includes("sessions:watch")} />
      <RunningSessions sessions={running} canEnd={permissions.includes("sessions:end")} />
      <RecordingFilters key={JSON.stringify(params)} params={params} />
      <RecordingList
        items={items}
        sizes={sizes}
        total={total}
        copyErrors={copyErrors}
        matching={query}
        canDelete={permissions.includes("records:delete") && !user.impersonated}
      />
      {(olderCursor || newerCursor) && (
        <div className="flex justify-end gap-2">
          {newerCursor && <ButtonLink variant="outline" size="sm" href={pageLink({ after: newerCursor })}>Newer</ButtonLink>}
          {olderCursor && <ButtonLink variant="outline" size="sm" href={pageLink({ before: olderCursor })}>Older</ButtonLink>}
        </div>
      )}
    </Page>
  );
}
