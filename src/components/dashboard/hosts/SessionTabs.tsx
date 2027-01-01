"use client";

import { useCallback, useState } from "react";
import { LayoutList, X } from "lucide-react";
import { SPLITS, type Split } from "./split";
import { Button, ConfirmDialog } from "@/components/ui";
import type { HostInfo } from "@/lib/types";
import { cn } from "@/lib/utils";
import { tabName, type SessionState, type SessionTab } from "./session-store";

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
  /** How many sessions stand side by side. */
  split: Split;
  onSplit: (split: Split) => void;
}

/** The open sessions above the session, and from a tablet on how many of them stand side by side. */
export function SessionTabs({ hosts, sessions, activeId, onShow, onClose, split, onSplit }: SessionTabsProps) {
  const [closing, setClosing] = useState<string>();
  // With more tabs than fit, as on a phone, the one on show comes into view. jsdom cannot scroll.
  const reveal = useCallback((tab: HTMLLIElement | null) => tab?.scrollIntoView?.({ block: "nearest", inline: "nearest" }), []);

  return (
    <nav aria-label="Open sessions" className="flex shrink-0 items-center border-b border-border bg-muted">
      <ul className="flex h-7 min-w-0 flex-1 overflow-x-auto text-xs pointer-coarse:h-10">
        <li className={cn(tabClass, !activeId && currentClass)}>
          <Button variant="ghost" size="sm" className="h-full rounded-none font-[inherit] hover:bg-transparent" aria-current={!activeId || undefined} onClick={() => onShow(undefined)}>
            <LayoutList />All hosts
          </Button>
        </li>
        {[...sessions].map(([id, { state }]) => {
          const label = tabName(hosts, id);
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
      {sessions.size > 1 && (
        <div role="group" aria-label="Sessions side by side" className="flex shrink-0 items-center gap-px px-1 max-md:hidden">
          {SPLITS.map((count) => (
            <Button key={count} variant={split === count ? "secondary" : "ghost"} size="icon-xs" aria-pressed={split === count} aria-label={count === 1 ? "One session" : `${count} sessions side by side`} title={count === 1 ? "One session" : `${count} side by side`} onClick={() => onSplit(count)}>
              {count}
            </Button>
          ))}
        </div>
      )}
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
