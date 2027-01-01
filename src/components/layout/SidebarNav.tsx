"use client";

import type { FolderMark } from "@/lib/host-folders";
import type { ReactNode } from "react";
import { Settings } from "lucide-react";
import { usePathname } from "next/navigation";
import { HostTree } from "@/components/dashboard/hosts/HostTree";
import { OpenSessions } from "@/components/dashboard/hosts/OpenSessions";
import { useTenantWords } from "@/components/providers/tenant-words-provider";
import { Link } from "@/components/ui/link";
import { dashboardNav, getCurrentNav, getSettingsItems, getVisibleNav, type NavItem, type NavSection } from "@/config/nav";
import type { Permission } from "@/lib/rbac";
import type { HostInfo } from "@/lib/types";
import { getPageName } from "@/lib/tenant-words";
import { cn } from "@/lib/utils";

interface SidebarNavProps {
  userPermissions: readonly Permission[];
  /** The hosts this person can open, as a tree of folders. */
  hosts?: readonly HostInfo[];
  /** All folders, also empty ones, for who manages hosts. */
  folders?: readonly string[];
  /** The color and production marks of folders, by path. */
  marks?: Readonly<Record<string, FolderMark>>;
  /** Icons only. Labels stay available to screen readers and as tooltips. */
  collapsed?: boolean;
  /** Lists the open sessions. On a phone the tabs above the session do that. */
  withSessions?: boolean;
  /** Stands beside Settings, in the last row. Under it when collapsed. */
  footer?: ReactNode;
}

const rowClass =
  "flex h-7 items-center gap-2 rounded-md px-2.5 outline-none focus-visible:ring-2 focus-visible:ring-ring pointer-coarse:h-11";

/** Dashboard menu list, shared by the desktop sidebar and the mobile menu. */
export function SidebarNav({
  userPermissions,
  hosts = [],
  folders,
  marks,
  collapsed = false,
  withSessions = false,
  footer,
}: SidebarNavProps) {
  const words = useTenantWords();
  const pathname = usePathname();
  const sections = getVisibleNav(dashboardNav, userPermissions);
  const currentHref = getCurrentNav(sections, pathname)?.item.href;

  // The settings pages are one entry here; their tabs are above the page.
  const settings = getSettingsItems(sections, words.multiTenant);
  const target = settings[0];
  const settingsLink = target && { ...target, label: "Settings", icon: Settings, permission: undefined };

  const renderItem = (item: NavItem, current: boolean) => {
    const { href, icon: Icon } = item;
    const itemLabel = getPageName(item, words);
    return (
      <li key={item.label}>
        <Link
          href={href}
          title={collapsed ? itemLabel : undefined}
          aria-current={current ? "page" : undefined}
          className={cn(rowClass, current ? "bg-primary-soft font-medium text-primary" : "hover:bg-accent")}
        >
          <Icon className="size-4 shrink-0" aria-hidden="true" />
          <span className={collapsed ? "sr-only" : "truncate"}>{itemLabel}</span>
        </Link>
      </li>
    );
  };

  const renderSection = ({ label, items }: NavSection, divided: boolean) => (
    <div
      key={label ?? items[0].href}
      className={cn(collapsed && divided && "mt-2 border-t border-border pt-2")}
    >
      {label && (
        <p
          className={cn(
            "px-2.5 pt-3 pb-1 text-xs font-semibold text-muted-foreground uppercase",
            collapsed && "sr-only"
          )}
        >
          {label}
        </p>
      )}
      <ul className="space-y-px">
        {items.map((item) => renderItem(item, item.href === currentHref))}
      </ul>
    </div>
  );

  return (
    <nav aria-label="Dashboard" className="flex min-h-0 flex-1 flex-col">
      <div className="min-h-24 flex-1 overflow-y-auto p-2">
        {sections.map((section, index) => !section.settings && renderSection(section, index > 0))}
        {withSessions && <OpenSessions hosts={hosts} collapsed={collapsed} />}
        {!collapsed && (hosts.length > 0 || userPermissions.includes("hosts:manage")) && (
          <HostTree hosts={hosts} folders={folders} marks={marks} canManage={userPermissions.includes("hosts:manage")} canGrant={userPermissions.includes("hosts:grant")} />
        )}
      </div>
      {(settingsLink || footer) && (
        <div className={cn("flex shrink-0 items-center gap-1 border-t border-border p-2", collapsed && "flex-col")}>
          <ul className={cn("min-w-0", !collapsed && "flex-1")}>{settingsLink && renderItem(settingsLink, settings.some(({ href }) => href === currentHref))}</ul>
          {footer}
        </div>
      )}
    </nav>
  );
}
