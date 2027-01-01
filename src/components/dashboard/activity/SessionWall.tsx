"use client";

import { useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import { Eye, MonitorPlay, Unplug } from "lucide-react";
import { Badge, Button, EmptyState } from "@/components/ui";
import type { RunningSession } from "@/lib/types";
import { durationText, idleText } from "@/lib/utils";
import { PROTOCOL_NAMES, type HostProtocol } from "@/lib/validation/host";
import { EndSessionDialog } from "./EndSessionDialog";
import { WatchDialog } from "./WatchDialog";

const REFRESH_MS = 5000;

/** A tile for each running session, which renews itself. `sessions` is null when the jump host does not answer. */
export function SessionWall({ sessions, canEnd, now }: { sessions: RunningSession[] | null; canEnd: boolean; now: number }) {
  const router = useRouter();
  const [watching, setWatching] = useState<RunningSession | null>(null);
  const [ending, setEnding] = useState<RunningSession | null>(null);

  useEffect(() => {
    // Not for a tab that nobody looks at, and not under a dialog that is open.
    if (watching || ending) return;
    const timer = setInterval(() => { if (document.visibilityState === "visible") router.refresh(); }, REFRESH_MS);
    return () => clearInterval(timer);
  }, [router, watching, ending]);

  return (
    <>
      {!sessions?.length ? (
        <EmptyState icon={MonitorPlay} title={sessions ? "No session is running" : "The jump host does not answer"} description="Every session that runs shows here." />
      ) : (
        <ul aria-label="Running sessions" className="grid gap-2 md:grid-cols-2 2xl:grid-cols-3">
          {sessions.map((session) => (
            <li key={session.id} className="flex flex-col overflow-hidden rounded-lg border border-border bg-card">
              <div className="flex items-center gap-2 border-b border-border px-2 py-1">
                <span className="min-w-0 flex-1">
                  <span className="block truncate font-semibold">{session.host}</span>
                  <span className="block truncate text-xs text-muted-foreground">{session.who}</span>
                </span>
                <Badge variant="secondary">{PROTOCOL_NAMES[session.type as HostProtocol] ?? session.type}</Badge>
              </div>
              {session.preview ? (
                // The lines as they end: the newest at the bottom.
                <pre aria-label={`Last lines of ${session.host}`} className="dark flex h-40 flex-col justify-end overflow-hidden bg-background p-2 font-mono text-[0.6875rem] leading-4 text-foreground">{session.preview}</pre>
              ) : (
                <p className="dark flex h-40 items-center justify-center bg-background p-2 text-xs text-muted-foreground">
                  {session.type === "ssh" || session.type === "telnet" ? "Nothing on the screen yet" : "No preview of a screen. Use Watch."}
                </p>
              )}
              {session.notes && <p className="truncate border-t border-border px-2 py-1 text-xs" title={session.notes}>{session.notes}</p>}
              <div className="flex items-center gap-2 border-t border-border px-2 py-1">
                <span className="min-w-0 flex-1 truncate text-xs text-muted-foreground tabular-nums">
                  {durationText(now - session.since.getTime())}, {idleText(session.idleSeconds)}{session.kept && ", always-on"}
                </span>
                <Button variant="outline" size="xs" aria-label={`Watch the session of ${session.who} with ${session.host}`} onClick={() => setWatching(session)}><Eye />Watch</Button>
                {canEnd && <Button variant="ghost" size="xs" className="text-destructive" aria-label={`End the session of ${session.who} with ${session.host}`} onClick={() => setEnding(session)}><Unplug />End</Button>}
              </div>
            </li>
          ))}
        </ul>
      )}
      <WatchDialog session={watching} onClose={() => setWatching(null)} />
      <EndSessionDialog session={ending} onClose={() => setEnding(null)} />
    </>
  );
}
