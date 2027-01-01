"use client";

import type { FolderMark } from "@/lib/host-folders";
import {
  Button,
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger,
  Avatar,
  AvatarFallback,
  Link,
  LoadingBar,
} from "@/components/ui";
import { Building2, LogOut, UserRound } from "lucide-react";
import { useAppName } from "@/components/providers/app-name-provider";
import { useTenantWords } from "@/components/providers/tenant-words-provider";
import { ButtonLink } from "@/components/ui/button-link";
import type { Permission } from "@/lib/rbac";
import type { ActiveTenant, HostInfo } from "@/lib/types";
import { useSignOut } from "@/hooks/use-sign-out";
import { Brand } from "./Brand";
import { MobileMenu } from "./MobileMenu";
import { Notifications, type NotificationsProps } from "./Notifications";
import { QuickSearch } from "./QuickSearch";
import { SidebarNav } from "./SidebarNav";
import { ThemeSwitch } from "./ThemeSwitch";

interface NavbarProps {
  user: { id: string; email: string; superAdmin: boolean };
  userPermissions: readonly Permission[];
  hosts: readonly HostInfo[];
  folders: readonly string[];
  /** The color and production marks of folders, by path. */
  marks?: Readonly<Record<string, FolderMark>>;
  /** Missing for a super admin who is in no tenant. */
  tenant: ActiveTenant | null;
  notifications: NotificationsProps["initial"];
}

export function Navbar({ user, userPermissions, hosts, folders, marks, tenant, notifications }: NavbarProps) {
  const { signOut, isPending } = useSignOut();
  const { multiTenant, roles } = useTenantWords();
  const appName = useAppName();

  const initials = user.email
    .split("@")[0]
    .slice(0, 2)
    .toUpperCase();

  return (
    <>
      <header className="flex shrink-0 items-center gap-1 px-2 py-1 max-md:h-10 md:flex-wrap md:border-b md:border-border md:group-data-collapsed/side:flex-col print:hidden">
        {isPending && <LoadingBar />}
        <div className="flex min-w-0 items-center gap-1 md:flex-1 md:group-data-collapsed/side:[&_span]:sr-only">
          <MobileMenu title={appName}>
            <SidebarNav userPermissions={userPermissions} hosts={hosts} folders={folders} marks={marks} />
          </MobileMenu>
          <Brand href="/dashboard" />
        </div>
        <QuickSearch userPermissions={userPermissions} hosts={hosts} />
        <div className="flex shrink-0 items-center gap-1 md:group-data-collapsed/side:flex-col">
          {multiTenant && tenant && userPermissions.includes("tenant:read") && (
            <ButtonLink href="/dashboard/tenant" variant="ghost" size="icon" className="max-sm:hidden" aria-label={`Tenant: ${tenant.name}`} title={tenant.name}>
              <Building2 className="text-muted-foreground" />
            </ButtonLink>
          )}
          <ThemeSwitch />
          <Notifications userId={user.id} initial={notifications} />
          <DropdownMenu>
            <DropdownMenuTrigger
              id="user-menu-trigger"
              render={(props) => (
                <Button
                  variant="ghost"
                  size="icon"
                  className="rounded-full"
                  aria-label={`${initials}, user menu`}
                  data-testid="user-menu-trigger"
                  {...props}
                >
                  <Avatar className="size-7">
                    <AvatarFallback className="bg-accent text-xs font-medium text-foreground">
                      {initials}
                    </AvatarFallback>
                  </Avatar>
                </Button>
              )}
            />
            <DropdownMenuContent align="end" className="w-56">
              <div className="px-2 py-2">
                <p className="text-sm font-medium wrap-anywhere">{user.email}</p>
                {tenant && (
                  <p className="text-xs wrap-anywhere text-muted-foreground">
                    {roles[tenant.rank]}
                    {multiTenant && ` in ${tenant.name}`}
                  </p>
                )}
                {!tenant && user.superAdmin && <p className="text-xs text-muted-foreground">Super admin</p>}
              </div>
              <DropdownMenuItem render={<Link href="/dashboard/settings" />}>
                <UserRound className="mr-2 size-4" />
                Account settings
              </DropdownMenuItem>
              <DropdownMenuItem onClick={signOut} disabled={isPending}>
                <LogOut className="mr-2 size-4" />
                Sign out
              </DropdownMenuItem>
            </DropdownMenuContent>
          </DropdownMenu>
        </div>
      </header>
    </>
  );
}
