import type { Metadata } from "next";
import { ActivityTabs } from "@/components/dashboard/activity/ActivityTabs";
import { SessionWall } from "@/components/dashboard/activity/SessionWall";
import { Page } from "@/components/layout/Page";
import { Callout } from "@/components/ui";
import { requirePageAccess, requireVerifiedAllPermissions } from "@/lib/server/auth";
import { getPermissions } from "@/lib/server/permissions";
import { listRunning, logWallView } from "@/lib/server/services/live-session.service";
import { getActiveTenant } from "@/lib/server/tenant";

export const metadata: Metadata = { title: "Live sessions" };

export default async function LiveSessionsPage() {
  const user = await requirePageAccess("/dashboard/tenant/activity");
  await requireVerifiedAllPermissions("sessions:watch");
  const [tenant, permissions] = await Promise.all([getActiveTenant(user), getPermissions(user)]);
  // Who looks as someone else sees no screen: the log would name the wrong person.
  const sessions = user.impersonated ? null : await listRunning(tenant.id, true);
  if (sessions?.length) await logWallView({ tenant, user });
  // The time of this answer: how long each runs is counted up to it.
  const now = new Date().getTime();

  return (
    <Page width="full" title="Live sessions" description={`What runs in ${tenant.name} now. It renews every few seconds, and looking is in the activity log.`}>
      <ActivityTabs current="/dashboard/tenant/activity/live" canWatch />
      {user.impersonated ? (
        <Callout variant="warning">Screens are not shown while you look as someone else.</Callout>
      ) : (
        <SessionWall sessions={sessions} canEnd={permissions.includes("sessions:end")} now={now} />
      )}
    </Page>
  );
}
