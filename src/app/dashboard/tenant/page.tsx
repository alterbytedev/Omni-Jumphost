import type { Metadata } from "next";
import { AddMember, LogSettings, TenantSettings } from "@/components/dashboard/tenant/TenantForms";
import { InviteList, MemberTable } from "@/components/dashboard/tenant/MemberTable";
import { RoleGuide } from "@/components/dashboard/tenant/RoleGuide";
import { ButtonLink } from "@/components/ui";
import { ContentSection } from "@/components/layout/ContentSection";
import { Page } from "@/components/layout/Page";
import { requirePageAccess } from "@/lib/server/auth";
import { getPermissions } from "@/lib/server/permissions";
import { readLogRetention } from "@/lib/server/services/activity.service";
import { readRoleLevels } from "@/lib/server/services/role.service";
import { listInvites, listMembers } from "@/lib/server/services/tenant.service";
import { readTenantWords } from "@/lib/server/site-config";
import { getActiveTenant } from "@/lib/server/tenant";
import { getRolesBelow } from "@/lib/rbac";

export async function generateMetadata(): Promise<Metadata> {
  return { title: (await readTenantWords()).page };
}

export default async function TenantPage() {
  const user = await requirePageAccess("/dashboard/tenant");
  const [tenant, permissions, levels, words] = await Promise.all([
    getActiveTenant(user),
    getPermissions(user),
    readRoleLevels(),
    readTenantWords(),
  ]);
  const canManage = permissions.includes("tenant:manage");
  const below = canManage ? getRolesBelow(tenant.rank) : [];
  const [members, invites, retention] = await Promise.all([
    listMembers(tenant.id),
    canManage ? listInvites(tenant.id) : [],
    canManage ? readLogRetention(tenant.id) : undefined,
  ]);

  return (
    <Page
      title={words.multiTenant ? tenant.name : words.page}
      description={`Your role here: ${words.roles[tenant.rank]}`}
      actions={
        <>
          {permissions.includes("tenant:activity") && (
            <ButtonLink variant="outline" href="/dashboard/tenant/activity">
              Activity
            </ButtonLink>
          )}
          {permissions.includes("hosts:grant") && (
            <ButtonLink variant="outline" href="/dashboard/tenant/groups">
              Groups
            </ButtonLink>
          )}
          {below.length > 0 && <AddMember below={below} />}
        </>
      }
    >
      <ContentSection title="Members">
        <MemberTable members={members} currentUserId={user.id} below={below} />
      </ContentSection>
      {invites.length > 0 && (
        <ContentSection title="Open invitations">
          <InviteList invites={invites} below={below} />
        </ContentSection>
      )}
      <ContentSection
        title="What each role can do"
        description="Everyone manages only the people below them."
      >
        <RoleGuide words={words} levels={levels} current={tenant.rank} />
      </ContentSection>
      {retention !== undefined && <LogSettings days={retention} />}
      {words.multiTenant && <TenantSettings name={tenant.name} canRename={canManage} />}
    </Page>
  );
}
