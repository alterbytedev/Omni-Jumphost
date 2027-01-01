"use client";

import type { FolderMark } from "@/lib/host-folders";
import { useState, type ReactNode } from "react";
import { PanelLeftClose, PanelLeftOpen } from "lucide-react";
import { Button } from "@/components/ui";
import type { Permission } from "@/lib/rbac";
import type { HostInfo } from "@/lib/types";
import { SidebarNav } from "./SidebarNav";

interface SidebarProps {
  /** Brand, search and the user. On a phone only this shows, with the menu behind a button. */
  header: ReactNode;
  hosts: readonly HostInfo[];
  folders: readonly string[];
  /** The color and production marks of folders, by path. */
  marks?: Readonly<Record<string, FolderMark>>;
  userPermissions: readonly Permission[];
}

/** The column left of every page. It holds all that leads somewhere: the dashboard has no other bar. */
export function Sidebar({ userPermissions, hosts, folders, marks, header }: SidebarProps) {
  const [collapsed, setCollapsed] = useState(false);

  return (
    <aside
      aria-label="Sidebar"
      data-collapsed={collapsed || undefined}
      className="group/side z-30 flex shrink-0 flex-col border-border bg-sidebar transition-[width] duration-200 max-md:sticky max-md:top-0 max-md:border-b md:sticky md:top-0 md:h-dvh md:w-60 md:border-r md:data-collapsed:w-11 print:hidden"
    >
      {header}
      <div className="flex min-h-0 flex-1 flex-col max-md:hidden">
        <SidebarNav
          userPermissions={userPermissions}
          hosts={hosts}
          folders={folders}
          marks={marks}
          collapsed={collapsed}
          withSessions
          footer={
            <Button variant="ghost" size="icon-sm" onClick={() => setCollapsed(!collapsed)} aria-label={collapsed ? "Expand sidebar" : "Collapse sidebar"}>
              {collapsed ? <PanelLeftOpen /> : <PanelLeftClose />}
            </Button>
          }
        />
      </div>
    </aside>
  );
}
