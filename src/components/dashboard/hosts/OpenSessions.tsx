"use client";

import { useState } from "react";
import { usePathname, useSearchParams } from "next/navigation";
import { ContextMenu } from "@base-ui/react/context-menu";
import { Pin, X } from "lucide-react";
import { Button, ConfirmDialog, DropdownMenuContent, DropdownMenuItem } from "@/components/ui";
import type { HostInfo } from "@/lib/types";
import { cn } from "@/lib/utils";
import { closeAndShowNext, endSession, hostOf, keepSession, showInAddress, tabName, useSessions } from "./session-store";
import { SESSION_DOTS } from "./SessionTabs";

/** The open sessions, at the top of the sidebar. They live on the Hosts page, so there are none elsewhere. */
export function OpenSessions({ hosts, collapsed }: { hosts: readonly HostInfo[]; collapsed: boolean }) {
  const sessions = useSessions();
  const isOnHosts = usePathname() === "/dashboard/hosts";
  const activeId = useSearchParams().get("host") ?? undefined;
  const [closing, setClosing] = useState<string>();
  if (!isOnHosts || sessions.size === 0) return null;

  const close = (id: string) => {
    endSession(id);
    closeAndShowNext(id, activeId);
  };

  return (
    <section aria-label="Open sessions" className="border-b border-border py-1">
      {!collapsed && <h2 className="px-2 py-1 text-xs font-semibold text-muted-foreground uppercase">Open sessions</h2>}
      <ul className="space-y-px">
        {[...sessions].map(([id, { state, isKept }]) => {
          const host = hosts.find((one) => one.id === hostOf(id));
          const label = tabName(hosts, id);
          const isCurrent = id === activeId;
          return (
            <ContextMenu.Root key={id}>
            <ContextMenu.Trigger render={<li />} className={cn("flex items-center rounded-md hover:bg-accent", isCurrent && "bg-primary-soft shadow-[inset_2px_0_0_var(--primary)]")}>
              <button
                type="button"
                title={label}
                aria-current={isCurrent || undefined}
                onClick={() => showInAddress(id)}
                className="flex h-6 min-w-0 flex-1 cursor-pointer items-center gap-2 rounded-md px-2 text-left text-xs outline-none focus-visible:ring-2 focus-visible:ring-ring"
              >
                <span aria-hidden="true" className={cn("size-2 shrink-0 rounded-full", SESSION_DOTS[state].className)} />
                <span className={collapsed ? "sr-only" : "truncate"}>{label}</span>
                <span className="sr-only">{SESSION_DOTS[state].text}</span>
                {isKept && !collapsed && <Pin role="img" aria-label="Always-on" className="ml-auto size-3 shrink-0 text-primary" />}
              </button>
              {!collapsed && (
                <Button variant="ghost" size="icon-xs" aria-label={`Close ${label}`} onClick={() => (state === "connected" ? setClosing(id) : close(id))}>
                  <X />
                </Button>
              )}
            </ContextMenu.Trigger>
            <DropdownMenuContent className="w-52">
              {(host?.type === "ssh" || host?.type === "telnet") && (
                <DropdownMenuItem disabled={state !== "connected"} onClick={() => keepSession(id, !isKept)}>
                  {isKept ? "Disable always-on" : "Enable always-on"}
                </DropdownMenuItem>
              )}
              <DropdownMenuItem variant="destructive" onClick={() => (state === "connected" ? setClosing(id) : close(id))}>End session</DropdownMenuItem>
            </DropdownMenuContent>
            </ContextMenu.Root>
          );
        })}
      </ul>
      <ConfirmDialog
        open={closing !== undefined}
        onOpenChange={(open) => { if (!open) setClosing(undefined); }}
        title="End this session?"
        description="Unsaved work on the host may be lost."
        confirmLabel="End session"
        onConfirm={() => { if (closing) close(closing); }}
      />
    </section>
  );
}
