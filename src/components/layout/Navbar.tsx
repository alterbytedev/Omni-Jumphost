"use client";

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

interface NavbarProps {
  user: { id: string; email: string; superAdmin: boolean };
  userPermissions: readonly Permission[];
  hosts: readonly HostInfo[];
  /** Missing for a super admin who is in no tenant. */
  tenant: ActiveTenant | null;
  notifications: NotificationsProps["initial"];
}

export function Navbar({ user, userPermissions, hosts, tenant, notifications }: NavbarProps) {
  const { signOut, isPending } = useSignOut();
  const { multiTenant, roles } = useTenantWords();
  const appName = useAppName();

  const initials = user.email
    .split("@")[0]
    .slice(0, 2)
    .toUpperCase();

  return (
    <>
      <header
        data-slot="bar"
        // The colours of the dark theme, so buttons on it can be read.
        className="dark sticky top-0 z-30 flex h-14 shrink-0 items-center justify-between gap-3 border-b-3 border-bar-line bg-bar px-2 text-foreground md:px-4 print:hidden"
      >
        {isPending && <LoadingBar />}
        <div className="flex min-w-0 items-center gap-1">
          <MobileMenu title={appName}>
            <SidebarNav userPermissions={userPermissions} hosts={hosts} />
          </MobileMenu>
          <Brand href="/dashboard" />
        </div>
        <QuickSearch userPermissions={userPermissions} />
        <div className="flex shrink-0 items-center gap-1">
          {multiTenant && tenant && userPermissions.includes("tenant:read") && (
            <ButtonLink
              href="/dashboard/tenant"
              variant="ghost"
              // On a phone the status bar shows it.
              className="min-w-0 gap-1.5 px-2 max-sm:hidden sm:max-w-48"
              aria-label={`Tenant: ${tenant.name}`}
            >
              <Building2 className="text-muted-foreground" />
              <span className="truncate">{tenant.name}</span>
            </ButtonLink>
          )}
          <p className="px-2 text-right text-xs leading-4 max-lg:hidden">
            <span className="block max-w-56 truncate font-medium">{user.email}</span>
            <span className="block text-muted-foreground uppercase">{tenant ? roles[tenant.rank] : "Super admin"}</span>
          </p>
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
