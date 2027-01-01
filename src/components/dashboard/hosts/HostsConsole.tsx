"use client";

import { useEffect, useEffectEvent, type ReactNode } from "react";
import { useSearchParams } from "next/navigation";
import { toast } from "sonner";
import type { HostInfo } from "@/lib/types";
import { cn } from "@/lib/utils";
import { HostSession } from "./HostSession";
import { SessionTabs } from "./SessionTabs";
import { listKept } from "./files-api";
import { closeAllSessions, closeAndShowNext, endSession, hostOf, showInAddress, showSession, useSessions } from "./session-store";

/**
 * The Hosts page: the list of hosts, and a tab for each open session. A session that is not on show keeps running
 * and keeps its size. Leaving the page ends all of them.
 */
export function HostsConsole({ hosts, overview }: { hosts: readonly HostInfo[]; overview: ReactNode }) {
  const wanted = useSearchParams().get("host");
  // A tab of a host that is there. Only a private browser has more than one.
  const activeId = wanted && hosts.some(({ id, type }) => id === wanted || (type === "browser-private" && id === hostOf(wanted))) ? wanted : undefined;
  const sessions = useSessions();
  const hasLive = [...sessions.values()].some(({ state, isKept }) => state === "connected" && !isKept);

  useEffect(() => closeAllSessions, []);
  // Not the ones of a host that this person may not see any more.
  const restore = useEffectEvent((ids: string[]) => ids.filter((id) => hosts.some((host) => host.id === id)).forEach(showSession));
  // Always-on sessions come back into the list, also after the browser was closed.
  useEffect(() => {
    let hasLeft = false;
    listKept()
      .then((ids) => { if (!hasLeft) restore(ids); })
      .catch(() => toast.error("The always-on sessions could not be listed."));
    return () => { hasLeft = true; };
  }, []);
  useEffect(() => { if (activeId) showSession(activeId); }, [activeId]);

  useEffect(() => {
    if (!hasLive) return;
    const ask = (event: BeforeUnloadEvent) => event.preventDefault();
    window.addEventListener("beforeunload", ask);
    return () => window.removeEventListener("beforeunload", ask);
  }, [hasLive]);

  if (sessions.size === 0 && !activeId) return overview;

  const move = (id: string) => closeAndShowNext(id, activeId);
  const close = (id: string) => {
    endSession(id);
    move(id);
  };

  return (
    <div data-fill className="flex min-h-0 flex-1 flex-col overflow-hidden">
      <SessionTabs hosts={hosts} sessions={sessions} activeId={activeId} onShow={showInAddress} onClose={close} />
      <div className="relative min-h-80 flex-1">
        {!activeId && <div className="absolute inset-0 overflow-y-auto p-3 md:p-4">{overview}</div>}
        {[...sessions].map(([id, { attempt }]) => {
          const host = hosts.find((one) => one.id === hostOf(id));
          const isActive = id === activeId;
          return host ? (
            <div key={id} data-pane={isActive ? "active" : "hidden"} className={cn("absolute inset-0 flex flex-col", !isActive && "invisible")}>
              <HostSession key={attempt} tab={id} host={host} isActive={isActive} onMoved={() => move(id)} />
            </div>
          ) : null;
        })}
      </div>
    </div>
  );
}
