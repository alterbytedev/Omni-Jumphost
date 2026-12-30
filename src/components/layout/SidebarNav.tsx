"use client";

import { useState, type ReactNode } from "react";
import { ChevronRight } from "lucide-react";
import { usePathname } from "next/navigation";
import { HostTree } from "@/components/dashboard/hosts/HostTree";
import { OpenSessions } from "@/components/dashboard/hosts/OpenSessions";
import { useTenantWords } from "@/components/providers/tenant-words-provider";
import { Link } from "@/components/ui/link";
import { dashboardNav, getCurrentNav, getVisibleNav, type NavSection } from "@/config/nav";
import type { Permission } from "@/lib/rbac";
import type { HostInfo } from "@/lib/types";
import { getPageName } from "@/lib/tenant-words";
import { cn } from "@/lib/utils";

interface SidebarNavProps {
  userPermissions: readonly Permission[];
  /** The hosts this person can open, as a tree of folders. */
  hosts?: readonly HostInfo[];
  /** Icons only. Labels stay available to screen readers and as tooltips. */
  collapsed?: boolean;
  /** Lists the open sessions. On a phone the tabs above the session do that. */
  withSessions?: boolean;
}

const rowClass =
  "flex h-7 items-center gap-2 rounded-md px-2.5 outline-none focus-visible:ring-2 focus-visible:ring-ring pointer-coarse:h-11";

/** Dashboard menu list, shared by the desktop sidebar and the mobile menu. */
export function SidebarNav({
  userPermissions,
  hosts = [],
  collapsed = false,
  withSessions = false,
}: SidebarNavProps) {
  const words = useTenantWords();
  const pathname = usePathname();
  const sections = getVisibleNav(dashboardNav, userPermissions);
  const currentHref = getCurrentNav(sections, pathname)?.item.href;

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
        {items.map((item) => {
          const { href, icon: Icon } = item;
          const itemLabel = getPageName(item, words);
          const current = href === currentHref;
          return (
            <li key={href}>
              <Link
                href={href}
                title={collapsed ? itemLabel : undefined}
                aria-current={current ? "page" : undefined}
                className={cn(
                  rowClass,
                  current
                    ? "bg-primary-soft font-medium text-primary"
                    : "hover:bg-accent"
                )}
              >
                <Icon className="size-4 shrink-0" aria-hidden="true" />
                <span className={collapsed ? "sr-only" : "truncate"}>
                  {itemLabel}
                </span>
              </Link>
            </li>
          );
        })}
      </ul>
    </div>
  );

  return (
    <nav aria-label="Dashboard" className="flex min-h-0 flex-1 flex-col">
      <div className="min-h-24 flex-1 overflow-y-auto p-2">
        {sections.map((section, index) => !section.group && renderSection(section, index > 0))}
        {withSessions && <OpenSessions hosts={hosts} collapsed={collapsed} />}
        {!collapsed && (hosts.length > 0 || userPermissions.includes("hosts:manage")) && (
          <HostTree hosts={hosts} canManage={userPermissions.includes("hosts:manage")} canGrant={userPermissions.includes("hosts:grant")} />
        )}
      </div>
      {/* The hosts keep a part of the height, also when everything here is open. */}
      <div className="max-h-3/5 shrink-0 space-y-px overflow-y-auto border-t border-border p-2">
      {sections.map((section, index) => {
        const { group } = section;
        if (!group) return null;
        // The first section of a group draws all of it.
        if (sections[index - 1]?.group === group) return null;
        const members = sections.filter((other) => other.group === group);
        return (
          <NavGroup
            key={group.label}
            group={group}
            collapsed={collapsed}
            hasCurrent={members.some(({ items }) => items.some(({ href }) => href === currentHref))}
          >
            {members.map((member, position) => renderSection(member, position > 0))}
          </NavGroup>
        );
      })}
      </div>
    </nav>
  );
}

/** One menu entry that opens on click. It is open by itself on one of its own pages. */
function NavGroup({
  group: { label, icon: Icon },
  collapsed,
  hasCurrent,
  children,
}: {
  group: NonNullable<NavSection["group"]>;
  collapsed: boolean;
  hasCurrent: boolean;
  children: ReactNode;
}) {
  const [chosen, setChosen] = useState<boolean>();
  const open = chosen ?? hasCurrent;

  return (
    <div>
      <button
        type="button"
        onClick={() => setChosen(!open)}
        aria-expanded={open}
        title={collapsed ? label : undefined}
        className={cn(rowClass, "w-full cursor-pointer hover:bg-accent", hasCurrent && !open && "text-primary")}
      >
        <Icon className="size-4 shrink-0" aria-hidden="true" />
        <span className={collapsed ? "sr-only" : "flex-1 truncate text-left"}>{label}</span>
        {!collapsed && (
          <ChevronRight
            className={cn("size-4 shrink-0 text-muted-foreground transition-transform", open && "rotate-90")}
            aria-hidden="true"
          />
        )}
      </button>
      {open && (
        <div className={cn(!collapsed && "ml-4 border-l border-border pl-1.5")}>{children}</div>
      )}
    </div>
  );
}
