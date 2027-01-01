import type { ReactNode } from "react";
import { redirect } from "next/navigation";
import { WELCOME_PATH } from "@/config/auth-paths";
import { isImpersonated, requireVerifiedAuth } from "@/lib/server/auth";
import { getPermissions } from "@/lib/server/permissions";
import { Breadcrumb, Navbar, SettingsTabs, Sidebar } from "@/components/layout";
import { QueryProvider } from "@/components/providers/query-provider";
import { TimeZoneProvider } from "@/components/providers/time-zone-provider";
import { TenantWordsProvider } from "@/components/providers/tenant-words-provider";
import { InvitesForMe } from "@/components/dashboard/tenant/InvitesForMe";
import { listNotifications } from "@/lib/server/services/notification.service";
import { listInvitesFor } from "@/lib/server/services/tenant.service";
import { markRunning } from "@/lib/server/browser-runner";
import { seesAllHosts } from "@/lib/server/services/grant.service";
import { listFolders, markHosts } from "@/lib/server/services/host-folder.service";
import { addOwnUse } from "@/lib/server/services/host-use.service";
import { listHosts } from "@/lib/server/services/host.service";
import { isMultiTenant } from "@/lib/server/site-config";
import { findTenant } from "@/lib/server/tenant";
import { KeepPushDevice } from "@/components/dashboard/PushSettings";
import { getPushPublicKey } from "@/lib/server/services/push.service";
import { DashboardToasts } from "@/components/dashboard/DashboardToasts";
import { Suspense } from "react";
import { ImpersonationBanner } from "@/components/dashboard/ImpersonationBanner";

export default async function DashboardLayout({
  children,
}: {
  children: ReactNode;
}) {
  const user = await requireVerifiedAuth();
  // At the same time: every page of the dashboard waits for this.
  const [tenant, userPermissions, invites, notifications, multiTenant, impersonated, pushKey] = await Promise.all([
    findTenant(user.id),
    getPermissions(user),
    listInvitesFor(user.email),
    listNotifications(user.id),
    isMultiTenant(),
    isImpersonated(),
    getPushPublicKey(),
  ]);
  if (!tenant && !user.superAdmin) redirect(WELCOME_PATH);
  const visible = tenant && userPermissions.includes("hosts:connect")
    ? await markRunning(await listHosts(tenant.id, { userId: user.id, seesAll: seesAllHosts(userPermissions) }), { tenantId: tenant.id, userId: user.id, canManage: userPermissions.includes("hosts:manage") })
    : [];
  const { hosts, marks } = tenant ? await markHosts(tenant.id, visible, userPermissions.includes("hosts:manage")) : { hosts: visible, marks: {} };
  const used = tenant ? await addOwnUse(tenant.id, user.id, hosts) : hosts;
  // Empty folders are for who fills them.
  const folders = tenant && userPermissions.includes("hosts:manage") ? await listFolders(tenant.id) : [];

  return (
    <TenantWordsProvider multiTenant={multiTenant}>
      <TimeZoneProvider timeZone={tenant?.timeZone}>
      {/* Another tenant starts all of it again: nothing fetched or typed for the old one stays.
          Around the bell too, so a page can tell it that there is news. */}
      <QueryProvider key={tenant?.id ?? "none"}>
        {/* A page with `data-fill` fills the window and scrolls inside itself. */}
        <div className="group/app flex min-h-screen flex-col has-data-fill:h-dvh md:flex-row">
          <Suspense>
            <DashboardToasts />
          </Suspense>
          {pushKey && !impersonated && <KeepPushDevice publicKey={pushKey} />}
          <Sidebar
            userPermissions={userPermissions}
            hosts={used}
            folders={folders}
            marks={marks}
            header={
              <Navbar
                user={user}
                userPermissions={userPermissions}
                hosts={used}
                folders={folders}
                marks={marks}
                tenant={tenant}
                // Dates as text, the same as from the API.
                notifications={notifications.map((row) => ({ ...row, createdAt: row.createdAt.toISOString() }))}
              />
            }
          />
          <div className="flex min-w-0 flex-1 flex-col group-has-data-fill/app:min-h-0">
            <Breadcrumb />
            <SettingsTabs userPermissions={userPermissions} />
            <main className="w-full flex-1 p-3 group-has-data-fill/app:flex group-has-data-fill/app:min-h-0 group-has-data-fill/app:flex-col group-has-data-fill/app:p-0 md:p-4 md:group-has-data-fill/app:p-0 print:p-0">
              {impersonated && <ImpersonationBanner email={user.email} />}
              <InvitesForMe invites={invites} current={tenant?.name} />
              {children}
            </main>
          </div>
        </div>
      </QueryProvider>
      </TimeZoneProvider>
    </TenantWordsProvider>
  );
}
