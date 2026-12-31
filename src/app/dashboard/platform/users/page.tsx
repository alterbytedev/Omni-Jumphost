import type { Metadata } from "next";
import { AddUser } from "@/components/dashboard/platform/AddUser";
import { UserTable } from "@/components/dashboard/platform/UserTable";
import { Page } from "@/components/layout/Page";
import { ButtonLink } from "@/components/ui/button-link";
import { requirePageAccess } from "@/lib/server/auth";

export const metadata: Metadata = { title: "Users" };

export default async function UsersPage() {
  const user = await requirePageAccess("/dashboard/platform/users");

  return (
    <Page
      width="full"
      title="Users"
      description="Everyone with an account. Open one to change their role or make them a super admin."
      actions={
        <>
          <ButtonLink variant="outline" href="/dashboard/tenant/groups">
            Groups
          </ButtonLink>
          <AddUser />
        </>
      }
    >
      <UserTable currentUserId={user.id} />
    </Page>
  );
}
