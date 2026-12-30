"use client";

import { useCallback, useState } from "react";
import { LayoutList, X } from "lucide-react";
import { Button, ConfirmDialog } from "@/components/ui";
import type { HostInfo } from "@/lib/types";
import { cn } from "@/lib/utils";
import type { SessionState, SessionTab } from "./session-store";

export const SESSION_DOTS: Record<SessionState, { className: string; text: string }> = {
  connecting: { className: "animate-pulse bg-muted-foreground", text: "connecting" },
  connected: { className: "bg-success", text: "connected" },
  closed: { className: "bg-destructive", text: "not connected" },
};

const tabClass = "relative flex h-full shrink-0 items-center border-r border-border hover:bg-accent";
const currentClass = "bg-background hover:bg-background font-semibold shadow-[inset_0_2px_0_var(--primary)]";

interface SessionTabsProps {
  hosts: readonly HostInfo[];
  sessions: ReadonlyMap<string, SessionTab>;
  /** The host on show. Undefined: the list of all hosts. */
  activeId: string | undefined;
  onShow: (id: string | undefined) => void;
  onClose: (id: string) => void;
}

/** The open sessions above the session, on a phone. */
export function SessionTabs({ hosts, sessions, activeId, onShow, onClose }: SessionTabsProps) {
  const [closing, setClosing] = useState<string>();
  // With more tabs than fit, as on a phone, the one on show comes into view. jsdom cannot scroll.
  const reveal = useCallback((tab: HTMLLIElement | null) => tab?.scrollIntoView?.({ block: "nearest", inline: "nearest" }), []);

  return (
    // From a tablet on, the sidebar lists the sessions.
    <nav aria-label="Open sessions" className="shrink-0 border-b border-border bg-muted md:hidden">
      <ul className="flex h-7 overflow-x-auto text-xs pointer-coarse:h-10">
        <li className={cn(tabClass, !activeId && currentClass)}>
          <Button variant="ghost" size="sm" className="h-full rounded-none font-[inherit] hover:bg-transparent" aria-current={!activeId || undefined} onClick={() => onShow(undefined)}>
            <LayoutList />All hosts
          </Button>
        </li>
        {[...sessions].map(([id, { state }]) => {
          const label = hosts.find((host) => host.id === id)?.label ?? id;
          const isCurrent = id === activeId;
          return (
            <li key={id} ref={isCurrent ? reveal : undefined} className={cn(tabClass, "pr-1", isCurrent && currentClass)}>
              <Button variant="ghost" size="sm" className="h-full max-w-56 gap-2 rounded-none font-[inherit] hover:bg-transparent" aria-current={isCurrent || undefined} onClick={() => onShow(id)}>
                <span aria-hidden="true" className={cn("size-2 shrink-0 rounded-full", SESSION_DOTS[state].className)} />
                <span className="truncate">{label}</span>
                <span className="sr-only">{SESSION_DOTS[state].text}</span>
              </Button>
              <Button variant="ghost" size="icon-sm" aria-label={`Close ${label}`} onClick={() => (state === "connected" ? setClosing(id) : onClose(id))}>
                <X />
              </Button>
            </li>
          );
        })}
      </ul>
      <ConfirmDialog
        open={closing !== undefined}
        onOpenChange={(open) => { if (!open) setClosing(undefined); }}
        title="End this session?"
        description="Unsaved work on the host may be lost."
        confirmLabel="End session"
        onConfirm={() => { if (closing) onClose(closing); }}
      />
    </nav>
  );
}
