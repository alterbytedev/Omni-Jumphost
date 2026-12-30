import type { ReactNode } from "react";
import { redirect } from "next/navigation";
import { WELCOME_PATH } from "@/config/auth-paths";
import { isImpersonated, requireVerifiedAuth } from "@/lib/server/auth";
import { getPermissions } from "@/lib/server/permissions";
import { needsSecondStep } from "@/lib/server/second-step";
import { Callout } from "@/components/ui";
import { Link } from "@/components/ui/link";
import { Breadcrumb, Navbar, Sidebar, StatusBar } from "@/components/layout";
import { QueryProvider } from "@/components/providers/query-provider";
import { TenantWordsProvider } from "@/components/providers/tenant-words-provider";
import { InvitesForMe } from "@/components/dashboard/tenant/InvitesForMe";
import { listNotifications } from "@/lib/server/services/notification.service";
import { listInvitesFor } from "@/lib/server/services/tenant.service";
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
  const hosts = tenant && userPermissions.includes("hosts:connect") ? await listHosts(tenant.id) : [];

  return (
    <TenantWordsProvider multiTenant={multiTenant}>
      {/* Another tenant starts all of it again: nothing fetched or typed for the old one stays.
          Around the bell too, so a page can tell it that there is news. */}
      <QueryProvider key={tenant?.id ?? "none"}>
        {/* A page with `data-fill` fills the window and scrolls inside itself. */}
        <div className="group/app flex min-h-screen flex-col bg-desk has-data-fill:h-dvh print:bg-background">
          <Suspense>
            <DashboardToasts />
          </Suspense>
          {pushKey && !impersonated && <KeepPushDevice publicKey={pushKey} />}
          <Navbar
            user={user}
            userPermissions={userPermissions}
            hosts={hosts}
            tenant={tenant}
            // Dates as text, the same as from the API.
            notifications={notifications.map((row) => ({ ...row, createdAt: row.createdAt.toISOString() }))}
          />
          <div className="flex flex-1 gap-3 p-2 group-has-data-fill/app:min-h-0 md:p-3 print:p-0">
            <Sidebar userPermissions={userPermissions} hosts={hosts} />
            <div className="flex min-w-0 flex-1 flex-col rounded-lg border border-border bg-background group-has-data-fill/app:min-h-0 print:border-0">
              <Breadcrumb />
              <main className="w-full flex-1 p-3 group-has-data-fill/app:flex group-has-data-fill/app:min-h-0 group-has-data-fill/app:flex-col group-has-data-fill/app:p-0 md:p-4 md:group-has-data-fill/app:p-0 print:p-0">
                {impersonated && <ImpersonationBanner email={user.email} />}
                {needsSecondStep(user) && (
                  <Callout variant="warning"
                    // Above a page that fills the window it is a thin line, so the screen of a host keeps its room.
                    className="mb-4 group-has-data-fill/app:mb-0 group-has-data-fill/app:rounded-none group-has-data-fill/app:border-x-0 group-has-data-fill/app:border-t-0 group-has-data-fill/app:py-1 group-has-data-fill/app:text-xs">
                    Turn on two-factor sign-in under <Link href="/dashboard/settings" className="underline underline-offset-4">Account settings</Link>. Until then the
                    platform pages are closed for you.
                  </Callout>
                )}
                <InvitesForMe invites={invites} current={tenant?.name} />
                {children}
              </main>
            </div>
          </div>
          <StatusBar
            facts={[
              ...(tenant && multiTenant ? [{ label: "Tenant", value: tenant.name }] : []),
              ...(hosts.length > 0 ? [{ label: "Hosts", value: String(hosts.length) }] : []),
            ]}
          />
        </div>
      </QueryProvider>
    </TenantWordsProvider>
  );
}
