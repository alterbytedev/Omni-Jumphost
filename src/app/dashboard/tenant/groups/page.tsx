import type { Metadata } from "next";
import { GroupList } from "@/components/dashboard/access/GroupList";
import { Page } from "@/components/layout/Page";
import { requirePageAccess, requireVerifiedAllPermissions } from "@/lib/server/auth";
import { listGroups, listPeople } from "@/lib/server/services/grant.service";
import { getActiveTenant } from "@/lib/server/tenant";

export const metadata: Metadata = { title: "Groups" };

/** A page below `/dashboard/tenant` passes the same address, and asks for its own permission too. */
export default async function GroupsPage() {
  const user = await requirePageAccess("/dashboard/tenant");
  await requireVerifiedAllPermissions("hosts:grant");
  const tenant = await getActiveTenant(user);
  const [groups, people] = await Promise.all([listGroups(tenant.id), listPeople(tenant.id)]);

  return (
    <Page title="Groups" backHref="/dashboard/tenant" description="People who get the same access. Give it on a host or a folder, with Access.">
      <GroupList groups={groups} people={people} />
    </Page>
  );
}
