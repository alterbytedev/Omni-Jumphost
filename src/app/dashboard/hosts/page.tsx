import type { Metadata } from "next";
import { Server } from "lucide-react";
import { ImportHostsButton } from "@/components/dashboard/hosts/HostForms";
import { HostExplorer } from "@/components/dashboard/hosts/HostExplorer";
import { HostsConsole } from "@/components/dashboard/hosts/HostsConsole";
import { SshKeyList } from "@/components/dashboard/hosts/SshKeys";
import { Page } from "@/components/layout/Page";
import { ButtonLink, EmptyState, Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui";
import { env } from "@/config/env";
import { requirePageAccess } from "@/lib/server/auth";
import { markRunning } from "@/lib/server/browser-runner";
import { getPermissions } from "@/lib/server/permissions";
import { seesAllHosts } from "@/lib/server/services/grant.service";
import { markRecorded } from "@/lib/server/services/recording-settings.service";
import { listFolders, markHosts } from "@/lib/server/services/host-folder.service";
import { addOwnUse, readLastUses } from "@/lib/server/services/host-use.service";
import { listHosts, readAddresses } from "@/lib/server/services/host.service";
import { listSshKeys } from "@/lib/server/services/ssh-key.service";
import { getActiveTenant } from "@/lib/server/tenant";

export const metadata: Metadata = { title: "All Hosts" };

export default async function HostsPage() {
  const user = await requirePageAccess("/dashboard/hosts");
  const [tenant, permissions] = await Promise.all([getActiveTenant(user), getPermissions(user)]);
  const canManage = permissions.includes("hosts:manage");
  const canGrant = permissions.includes("hosts:grant");
  const visible = await listHosts(tenant.id, { userId: user.id, seesAll: seesAllHosts(permissions) });
  const { hosts: marked, marks } = await markHosts(tenant.id, await markRecorded(await markRunning(visible, { tenantId: tenant.id, userId: user.id, canManage })), canManage);
  const hosts = await addOwnUse(tenant.id, user.id, marked);

  // Empty folders are for who fills them.
  const [folders, sshKeys] = canManage ? await Promise.all([listFolders(tenant.id), listSshKeys(tenant.id)]) : [[], []];

  // The address only for who manages hosts. Else the time is the own one.
  const [addresses, lastUses] = canManage ? await Promise.all([readAddresses(tenant.id), readLastUses(tenant.id)]) : [undefined, undefined];

  const tree = (
    <>
      {hosts.length === 0 && env.targets.length > 0 && canManage && <div><ImportHostsButton count={env.targets.length} /></div>}
      <HostExplorer hosts={hosts} addresses={addresses} lastUses={lastUses} folders={folders} marks={marks} canManage={canManage} canGrant={canGrant} />
    </>
  );

  return (
    <HostsConsole
      hosts={hosts}
      overview={
        <Page width="full" title="All Hosts" description="Click a name to connect. Your browser never gets the password of a host." actions={
          canGrant && <ButtonLink variant="outline" href="/dashboard/tenant/groups">Groups</ButtonLink>
        }>
          {hosts.length === 0 && folders.length === 0 && !canManage ? (
            <EmptyState icon={Server} title="No hosts" description="An admin of your tenant can give you access to hosts." />
          ) : canManage ? (
            <Tabs defaultValue="hosts">
              <TabsList variant="line" className="w-full justify-start gap-0 border-b border-border p-0">
                <TabsTrigger value="hosts" className="flex-none px-3 after:!bottom-0 data-active:text-primary data-active:after:bg-primary dark:data-active:text-primary">Hosts</TabsTrigger>
                <TabsTrigger value="keys" className="flex-none px-3 after:!bottom-0 data-active:text-primary data-active:after:bg-primary dark:data-active:text-primary">SSH keys ({sshKeys.length})</TabsTrigger>
              </TabsList>
              <TabsContent value="hosts" className="space-y-2">{tree}</TabsContent>
              <TabsContent value="keys"><SshKeyList keys={sshKeys} /></TabsContent>
            </Tabs>
          ) : (
            tree
          )}
        </Page>
      }
    />
  );
}
