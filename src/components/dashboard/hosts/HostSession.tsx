"use client";

import { useEffect, useRef, useState } from "react";
import { Plug, SlidersHorizontal, SquareArrowOutUpRight, Unplug, Upload } from "lucide-react";
import { toast } from "sonner";
import { Page } from "@/components/layout/Page";
import { Button, Callout, Status } from "@/components/ui";
import { apiFetch } from "@/lib/api";
import type { HostInfo } from "@/lib/types";
import type { StartSession } from "@/lib/validation/session";
import { cn } from "@/lib/utils";
import { FactStrip } from "./FactStrip";
import { HostSettings } from "./HostSettings";
import { openDesktop } from "./open-desktop";
import { openSession, type OpenSession } from "./open-session";

type State =
  | { name: "connecting" }
  | { name: "connected"; milliseconds: number; old: string[] }
  | { name: "closed"; reason: string };

const STATUS = {
  connecting: { tone: "neutral", text: "Connecting" },
  connected: { tone: "success", text: "Connected" },
  closed: { tone: "destructive", text: "Not connected" },
} as const;

function getFacts(host: HostInfo, state: State) {
  const { tone, text } = STATUS[state.name];
  return [
    { label: "Status", value: <Status tone={tone}>{text}</Status> },
    { label: "Protocol", value: host.type.toUpperCase() },
    ...(host.folder ? [{ label: "Folder", value: host.folder }] : []),
    ...(state.name === "connected" ? [{ label: "Time to connect", value: `${state.milliseconds} ms` }] : []),
    ...(state.name === "connected" && state.old.length > 0
      ? [{ label: "Less safe, old algorithms", value: <span className="text-warning">{state.old.join(", ")}</span> }]
      : []),
  ];
}

/** One session with one host. It connects by itself, and ends when people leave the page. */
export function HostSession({ host }: { host: HostInfo }) {
  const screen = useRef<HTMLDivElement>(null);
  const session = useRef<OpenSession>(null);
  const picker = useRef<HTMLInputElement>(null);
  const isDesktop = host.type === "rdp";
  const [attempt, setAttempt] = useState(1);
  const [isSettingsOpen, setIsSettingsOpen] = useState(false);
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
          body: JSON.stringify({
            target: host.id,
            ...(isDesktop && { width: Math.max(100, room.clientWidth), height: Math.max(100, room.clientHeight) }),
          } satisfies StartSession),
        });
        if (hasLeft) return;
        opened = await (isDesktop ? openDesktop : openSession)(room, ticket, {
          onConnected: (old) => show({ name: "connected", milliseconds: Math.round(performance.now() - startedAt), old }),
          onClosed: (reason) => show({ name: "closed", reason }),
          onFile: (text, isDone) => (isDone ? toast.success(text) : toast.error(text)),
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
  }, [host.id, isDesktop, attempt]);

  function connectAgain() {
    setState({ name: "connecting" });
    setAttempt(attempt + 1);
  }

  return (
    <Page
      width="full"
      title={host.label}
      actions={
        <>
          <Button variant="outline" className="uppercase" onClick={() => setIsSettingsOpen(true)}><SlidersHorizontal />Settings</Button>
          <Button variant="outline" className="uppercase" onClick={() => window.open(`/dashboard/hosts?host=${host.id}`, "_blank", "noopener")}><SquareArrowOutUpRight />New tab</Button>
          {isDesktop && (
            <>
              <Button variant="outline" className="uppercase" disabled={state.name !== "connected"} onClick={() => picker.current?.click()}><Upload />Upload</Button>
              <input
                ref={picker}
                type="file"
                hidden
                aria-label="File to upload"
                onChange={(event) => {
                  const file = event.target.files?.[0];
                  if (file) session.current?.upload?.(file);
                  event.target.value = "";
                }}
              />
            </>
          )}
          {state.name === "closed" ? (
            <Button className="uppercase" onClick={connectAgain}><Plug />Connect again</Button>
          ) : (
            <Button variant="destructive" className="uppercase" disabled={state.name === "connecting"} onClick={() => session.current?.close()}><Unplug />Disconnect</Button>
          )}
          <HostSettings host={isSettingsOpen ? host : undefined} onClose={() => setIsSettingsOpen(false)} />
        </>
      }
    >
      <div className="space-y-3">
        <div role="status">
          <FactStrip facts={getFacts(host, state)} />
        </div>
        {state.name === "closed" && <div role="alert"><Callout variant="warning">{state.reason}</Callout></div>}
        {/* The rest of the window: all but the bars, the title and the space around them. */}
        <div
          ref={screen}
          role="application"
          aria-label="Remote screen"
          data-session-open={state.name === "connected" || undefined}
          className={cn("h-[calc(100dvh-17.25rem)] min-h-80 w-full overflow-hidden rounded-lg border border-input bg-black outline-none focus-within:ring-2 focus-within:ring-ring", !isDesktop && "p-2 font-mono")}
        />
      </div>
    </Page>
  );
}
