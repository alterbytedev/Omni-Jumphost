"use client";

import { useState } from "react";
import { PanelLeftClose, PanelLeftOpen } from "lucide-react";
import { Button } from "@/components/ui";
import type { Permission } from "@/lib/rbac";
import type { HostInfo } from "@/lib/types";
import { cn } from "@/lib/utils";
import { SidebarNav } from "./SidebarNav";

interface SidebarProps {
  hosts: readonly HostInfo[];
  userPermissions: readonly Permission[];
}

/** Desktop sidebar. Below `md` the Navbar shows the same menu in a panel. */
export function Sidebar({ userPermissions, hosts }: SidebarProps) {
  const [collapsed, setCollapsed] = useState(false);

  return (
    <aside
      aria-label="Sidebar"
      className={cn(
        // Between the top bar and the status bar, which stay in place.
        "sticky top-12 hidden h-[calc(100dvh-5.25rem)] shrink-0 group-has-data-fill/app:static group-has-data-fill/app:h-auto flex-col overflow-hidden rounded-lg border border-border bg-sidebar transition-[width] duration-200 md:flex print:hidden",
        collapsed ? "w-11" : "w-60"
      )}
    >
      <div
        data-slot="bar"
        className={cn("dark flex h-8 shrink-0 items-center bg-bar pr-1 pl-3 text-foreground", collapsed ? "justify-center px-0" : "justify-between")}
      >
        {!collapsed && <p className="text-xs font-semibold uppercase">Inventory</p>}
        <Button
          variant="ghost"
          size="icon-sm"
          onClick={() => setCollapsed(!collapsed)}
          aria-label={collapsed ? "Expand sidebar" : "Collapse sidebar"}
        >
          {collapsed ? <PanelLeftOpen /> : <PanelLeftClose />}
        </Button>
      </div>
      <SidebarNav userPermissions={userPermissions} hosts={hosts} collapsed={collapsed} />
    </aside>
  );
}
