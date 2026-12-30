import type { Metadata } from "next";
import { Server } from "lucide-react";
import { AddHostButton, ImportHostsButton } from "@/components/dashboard/hosts/HostForms";
import { HostGrid } from "@/components/dashboard/hosts/HostGrid";
import { HostsConsole } from "@/components/dashboard/hosts/HostsConsole";
import { Page } from "@/components/layout/Page";
import { ButtonLink, EmptyState } from "@/components/ui";
import { env } from "@/config/env";
import { requirePageAccess } from "@/lib/server/auth";
import { markRunning } from "@/lib/server/browser-runner";
import { getPermissions } from "@/lib/server/permissions";
import { seesAllHosts } from "@/lib/server/services/grant.service";
import { listHosts } from "@/lib/server/services/host.service";
import { getActiveTenant } from "@/lib/server/tenant";

export const metadata: Metadata = { title: "All Hosts" };

export default async function HostsPage() {
  const user = await requirePageAccess("/dashboard/hosts");
  const [tenant, permissions] = await Promise.all([getActiveTenant(user), getPermissions(user)]);
  const canManage = permissions.includes("hosts:manage");
  const canGrant = permissions.includes("hosts:grant");
  const hosts = await markRunning(await listHosts(tenant.id, { userId: user.id, seesAll: seesAllHosts(permissions) }), { tenantId: tenant.id, userId: user.id, canManage });

  return (
    <HostsConsole
      hosts={hosts}
      overview={
        <Page width="full" title="All Hosts" description="Click a name to connect. Your browser never gets the password of a host." actions={
          <>
            {canGrant && <ButtonLink variant="outline" href="/dashboard/tenant/groups">Groups</ButtonLink>}
            {canManage && <AddHostButton />}
          </>
        }>
          {hosts.length === 0 ? (
            <EmptyState
              icon={Server}
              title="No hosts"
              description={canManage ? "Add the first one." : "An admin of your tenant can give you access to hosts."}
              action={canManage && env.targets.length > 0 && <ImportHostsButton count={env.targets.length} />}
            />
          ) : (
            <HostGrid hosts={hosts} canManage={canManage} canGrant={canGrant} />
          )}
        </Page>
      }
    />
  );
}
