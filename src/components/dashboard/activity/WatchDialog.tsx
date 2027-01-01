"use client";

import { useEffect, useRef, useState } from "react";
import { openDesktop } from "@/components/dashboard/hosts/open-desktop";
import { Callout, Modal } from "@/components/ui";
import { watchSession } from "@/lib/server/session-actions";
import type { RunningSession } from "@/lib/types";
import { cn } from "@/lib/utils";
import { watchTerminal } from "./watch-terminal";

function Screen({ session }: { session: RunningSession }) {
  const room = useRef<HTMLDivElement>(null);
  const [ended, setEnded] = useState("");
  const isDesktop = session.type === "rdp" || session.type.startsWith("browser-");

  useEffect(() => {
    const element = room.current!;
    let hasLeft = false;
    let stop: (() => void) | undefined;
    const end = (reason: string) => { if (!hasLeft) setEnded(reason); };

    async function start() {
      try {
        const result = await watchSession(session.id);
        if (hasLeft) return;
        if (!result?.data) return end(result?.error ?? "The session cannot be watched");
        const { ticket } = result.data;
        if (isDesktop) {
          const opened = await openDesktop(element, ticket, { onConnected: () => {}, onClosed: end }, true);
          stop = opened.dispose;
        } else stop = await watchTerminal(element, ticket, end);
        if (hasLeft) stop();
      } catch (error) {
        end(error instanceof Error ? error.message : "The session cannot be watched");
      }
    }
    void start();
    return () => {
      hasLeft = true;
      stop?.();
    };
  }, [session.id, isDesktop]);

  return (
    <>
      {ended && <Callout variant="warning">{ended}</Callout>}
      {/* Only to look at: a desktop takes no clicks. */}
      <div ref={room} className={cn("dark h-[65vh] w-full overflow-auto rounded-md bg-background p-1 text-foreground", isDesktop ? "pointer-events-none" : "font-mono")} />
    </>
  );
}

/** Looks along with a running session. */
export function WatchDialog({ session, onClose }: { session: RunningSession | null; onClose: () => void }) {
  return (
    <Modal open={Boolean(session)} onOpenChange={(open) => !open && onClose()} size="xl" title={session ? `Watching ${session.who} on ${session.host}` : "Watching"} description="You only look. What you type goes nowhere. This is in the activity log.">
      {session && <Screen key={session.id} session={session} />}
    </Modal>
  );
}
