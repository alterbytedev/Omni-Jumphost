"use client";

import { useEffect } from "react";
import type { HostInfo } from "@/lib/types";
import { HostSession } from "./HostSession";
import { closeAllSessions, connectSession, useSessions } from "./session-store";

/** One session that fills its window. The terminal or desktop follows the size of the window. */
export function ConsoleWindow({ host }: { host: HostInfo }) {
  const session = useSessions().get(host.id);
  const isLive = session?.state === "connected";

  useEffect(() => {
    connectSession(host.id);
    return closeAllSessions;
  }, [host.id]);

  // Closing the window ends the session, so the browser asks first.
  useEffect(() => {
    if (!isLive) return;
    const ask = (event: BeforeUnloadEvent) => event.preventDefault();
    window.addEventListener("beforeunload", ask);
    return () => window.removeEventListener("beforeunload", ask);
  }, [isLive]);

  return (
    <main className="flex h-dvh flex-col">
      <div data-pane="active" className="flex min-h-0 flex-1 flex-col">
        {session && <HostSession key={session.attempt} tab={host.id} host={host} isActive />}
      </div>
    </main>
  );
}
