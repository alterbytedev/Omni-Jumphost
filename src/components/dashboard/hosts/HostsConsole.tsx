"use client";

import { useEffect, type ReactNode } from "react";
import { useSearchParams } from "next/navigation";
import type { HostInfo } from "@/lib/types";
import { cn } from "@/lib/utils";
import { HostSession } from "./HostSession";
import { SessionTabs } from "./SessionTabs";
import { closeAllSessions, closeSession, showInAddress, showSession, useSessions } from "./session-store";

/**
 * The Hosts page: the list of hosts, and a tab for each open session. A session that is not on show keeps running
 * and keeps its size. Leaving the page ends all of them.
 */
export function HostsConsole({ hosts, overview }: { hosts: readonly HostInfo[]; overview: ReactNode }) {
  const wanted = useSearchParams().get("host");
  const activeId = hosts.find(({ id }) => id === wanted)?.id;
  const sessions = useSessions();
  const hasLive = [...sessions.values()].some(({ state }) => state === "connected");

  useEffect(() => closeAllSessions, []);
  useEffect(() => { if (activeId) showSession(activeId); }, [activeId]);

  useEffect(() => {
    if (!hasLive) return;
    const ask = (event: BeforeUnloadEvent) => event.preventDefault();
    window.addEventListener("beforeunload", ask);
    return () => window.removeEventListener("beforeunload", ask);
  }, [hasLive]);

  if (sessions.size === 0 && !activeId) return overview;

  function close(id: string) {
    const ids = [...sessions.keys()];
    const at = ids.indexOf(id);
    closeSession(id);
    if (id === activeId) showInAddress(ids[at + 1] ?? ids[at - 1]);
  }

  return (
    <div data-fill className="flex min-h-0 flex-1 flex-col overflow-hidden rounded-lg">
      <SessionTabs hosts={hosts} sessions={sessions} activeId={activeId} onShow={showInAddress} onClose={close} />
      <div className="relative min-h-80 flex-1">
        {!activeId && <div className="absolute inset-0 overflow-y-auto p-3 md:p-4">{overview}</div>}
        {[...sessions].map(([id, { attempt }]) => {
          const host = hosts.find((one) => one.id === id);
          const isActive = id === activeId;
          return host ? (
            <div key={id} data-pane={isActive ? "active" : "hidden"} className={cn("absolute inset-0 flex flex-col", !isActive && "invisible")}>
              <HostSession key={attempt} host={host} isActive={isActive} onMoved={() => close(id)} />
            </div>
          ) : null;
        })}
      </div>
    </div>
  );
}
