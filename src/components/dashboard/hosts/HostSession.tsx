"use client";

import { useEffect, useRef, useState } from "react";
import { Page } from "@/components/layout/Page";
import { Button, Callout, Status } from "@/components/ui";
import { apiFetch } from "@/lib/api";
import type { HostInfo } from "@/lib/types";
import type { StartSession } from "@/lib/validation/session";
import { openSession, type OpenSession } from "./open-session";

type State =
  | { name: "connecting" }
  | { name: "connected"; milliseconds: number; old: string[] }
  | { name: "closed"; reason: string };

/** One session with one host. It connects by itself, and ends when people leave the page. */
export function HostSession({ host }: { host: HostInfo }) {
  const screen = useRef<HTMLDivElement>(null);
  const session = useRef<OpenSession>(null);
  const [attempt, setAttempt] = useState(1);
  const [state, setState] = useState<State>({ name: "connecting" });

  useEffect(() => {
    const element = screen.current;
    if (!element) return;
    const startedAt = performance.now();
    let hasLeft = false;
    let opened: OpenSession | undefined;
    const show = (next: State) => { if (!hasLeft) setState(next); };

    async function start(room: HTMLElement) {
      try {
        const { ticket } = await apiFetch<{ ticket: string }>("/api/sessions", {
          method: "POST",
          body: JSON.stringify({ target: host.id } satisfies StartSession),
        });
        if (hasLeft) return;
        opened = await openSession(room, ticket, {
          onConnected: (old) => show({ name: "connected", milliseconds: Math.round(performance.now() - startedAt), old }),
          onClosed: (reason) => show({ name: "closed", reason }),
        });
        if (hasLeft) opened.dispose();
        else session.current = opened;
      } catch (error) {
        show({ name: "closed", reason: error instanceof Error ? error.message : "The session could not start" });
      }
    }
    void start(element);

    return () => {
      hasLeft = true;
      opened?.dispose();
    };
  }, [host.id, attempt]);

  function connectAgain() {
    setState({ name: "connecting" });
    setAttempt(attempt + 1);
  }

  return (
    <Page
      width="full"
      title={host.label}
      description={
        <span role="status" className="flex flex-wrap gap-x-4">
          {state.name === "connecting" && <Status tone="neutral">Connecting…</Status>}
          {state.name === "connected" && <Status tone="success">Connected in {state.milliseconds} ms</Status>}
          {state.name === "connected" && state.old.length > 0 && (
            <Status tone="warning"><span className="whitespace-normal">Less safe, old algorithms: {state.old.join(", ")}</span></Status>
          )}
          {state.name === "closed" && <Status tone="neutral">Not connected</Status>}
        </span>
      }
      actions={
        state.name === "closed" ? (
          <Button onClick={connectAgain}>Connect again</Button>
        ) : (
          <Button variant="outline" disabled={state.name === "connecting"} onClick={() => session.current?.close()}>Disconnect</Button>
        )
      }
    >
      {state.name === "closed" && <div role="alert"><Callout variant="warning">{state.reason}</Callout></div>}
      {/* The rest of the window: all but the top bar, the title and the space around them. */}
      <div
        ref={screen}
        role="application"
        aria-label="Remote screen"
        data-session-open={state.name === "connected" || undefined}
        className="h-[calc(100dvh-9.5rem)] min-h-80 w-full overflow-hidden rounded-lg border border-border bg-black p-2 font-mono focus-within:ring-2 focus-within:ring-ring"
      />
    </Page>
  );
}
