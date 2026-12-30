"use client";

import { useEffect, useRef, useState, type DragEvent, type ReactNode } from "react";
import { FolderTree, Pin, PinOff, Plug, SlidersHorizontal, SquareArrowOutUpRight, SquareTerminal, Unplug } from "lucide-react";
import { toast } from "sonner";
import { Button, Callout, ConfirmDialog, Status } from "@/components/ui";
import { apiFetch } from "@/lib/api";
import type { HostInfo } from "@/lib/types";
import type { StartSession } from "@/lib/validation/session";
import { cn } from "@/lib/utils";
import { FileManager } from "./FileManager";
import { addFiles, dropped, sendToHost } from "./files-api";
import { HostSettings } from "./HostSettings";
import { openDesktop } from "./open-desktop";
import { openSession, type OpenSession } from "./open-session";
import { connectSession, keepSession, openWindow, setSessionControls, setSessionKept, setSessionState, useSessions } from "./session-store";

type State =
  | { name: "connecting" }
  | { name: "connected"; milliseconds: number; old: string[]; id?: string }
  | { name: "closed"; reason: string };

const STATUS = {
  connecting: { tone: "neutral", text: "Connecting" },
  connected: { tone: "success", text: "Connected" },
  closed: { tone: "destructive", text: "Not connected" },
} as const;

/** One fact of the line above the screen. Its name is for screen readers, and shows on hover. */
function Fact({ label, children, className }: { label: string; children: ReactNode; className?: string }) {
  return (
    <div className={cn("flex items-center gap-1", className)} title={label}>
      <dt className="sr-only">{label}:</dt>
      <dd className="tabular-nums">{children}</dd>
    </div>
  );
}

/**
 * One session with one host, in its tab or window. It connects by itself, and ends when that is closed.
 * With `onMoved` it can move to a window of its own.
 */
export function HostSession({ host, isActive, onMoved }: { host: HostInfo; isActive: boolean; onMoved?: () => void }) {
  const screen = useRef<HTMLDivElement>(null);
  const session = useRef<OpenSession>(null);
  const isDesktop = host.type === "rdp";
  // Telnet has no way to copy files.
  const hasFiles = host.type !== "telnet";
  const [isSettingsOpen, setIsSettingsOpen] = useState(false);
  const [isAsking, setIsAsking] = useState(false);
  const [state, setState] = useState<State>({ name: "connecting" });
  const [isShowingFiles, setIsShowingFiles] = useState(false);
  const isKept = Boolean(useSessions().get(host.id)?.isKept);
  const [hostPath, setHostPath] = useState("");
  const sessionId = state.name === "connected" ? state.id : undefined;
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
          onConnected: (old, id) => show({ name: "connected", milliseconds: Math.round(performance.now() - startedAt), old, id }),
          onClosed: (reason) => show({ name: "closed", reason }),
          onKept: (on, reason) => {
            if (hasLeft) return;
            setSessionKept(host.id, on);
            if (reason) toast.error(reason);
          },
        });
        if (hasLeft) opened.dispose();
        else {
          session.current = opened;
          setSessionControls(host.id, opened);
        }
      } catch (error) {
        show({ name: "closed", reason: error instanceof Error ? error.message : "The session could not start" });
      }
    }
    void start(element);

    return () => {
      hasLeft = true;
      setSessionControls(host.id, undefined);
      opened?.dispose();
    };
  }, [host.id, isDesktop]);

  useEffect(() => setSessionState(host.id, state.name), [host.id, state.name]);
  // The keys go to the session that people look at.
  useEffect(() => { if (isActive && state.name === "connected") session.current?.focus(); }, [isActive, state.name]);

  const { tone, text } = STATUS[state.name];

  function move() {
    if (openWindow(host.id)) onMoved?.();
    else toast.error("Your browser blocked the window. Allow pop-ups for this site.");
  }

  function closeFiles() {
    setIsShowingFiles(false);
    session.current?.focus();
  }

  /**
   * Files and folders of the computer dropped on the screen go into Temporary files first: a desktop finds them on
   * its drive, a terminal gets them over SCP, in the folder that the file manager showed last.
   */
  async function dropOnScreen(event: DragEvent) {
    event.preventDefault();
    if (!hasFiles) return void toast.error("Telnet cannot copy files.");
    if (state.name !== "connected") return void toast.error("Connect first, then drop the file.");
    const names = await addFiles("temporary", "", await dropped(event.dataTransfer));
    if (!names.length) return;
    // A desktop finds them on its drive. A terminal gets them over SCP.
    if (isDesktop || !sessionId) return void toast.info(`${names.join(", ")}: in the folder Temporary of the drive Jumphost`);
    // One after the other: a switch may take one copy at a time.
    await names.reduce<Promise<unknown>>((before, name) => before.then(() => sendToHost(sessionId, "temporary", name, hostPath)), Promise.resolve());
  }

  return (
    <>
      <div className="flex shrink-0 flex-wrap items-center gap-x-3 border-b border-border py-px pr-1 pl-2">
        <h2 className="truncate text-sm font-semibold">{host.label}</h2>
        <div role="status">
          <dl className="flex flex-wrap items-center gap-x-3 text-xs text-muted-foreground">
            <Fact label="Status"><Status tone={tone}>{text}</Status></Fact>
            <Fact label="Protocol">{host.type.toUpperCase()}</Fact>
            {host.type === "telnet" && <Fact label="Less safe"><span className="font-semibold text-warning">Not encrypted</span></Fact>}
            {host.folder && <Fact label="Folder" className="max-lg:hidden">{host.folder}</Fact>}
            {state.name === "connected" && <Fact label="Time to connect" className="max-sm:hidden">{state.milliseconds} ms</Fact>}
            {state.name === "connected" && state.old.length > 0 && (
              <Fact label="Less safe, old algorithms"><span className="font-semibold text-warning">Old: {state.old.join(", ")}</span></Fact>
            )}
          </dl>
        </div>
        <div className="ml-auto flex items-center gap-1">
          {isActive && hasFiles && (
            <Button variant={isShowingFiles ? "secondary" : "ghost"} size="sm" onClick={() => (isShowingFiles ? closeFiles() : setIsShowingFiles(true))}>
              {isShowingFiles ? <SquareTerminal /> : <FolderTree />}<span className="max-sm:sr-only">{isShowingFiles ? "Back to Console" : "File Explorer"}</span>
            </Button>
          )}
          {!isDesktop && state.name === "connected" && (
            <Button variant={isKept ? "secondary" : "ghost"} size="sm" aria-pressed={isKept} title="Keeps running when you close the browser" onClick={() => keepSession(host.id, !isKept)}>
              {isKept ? <PinOff /> : <Pin />}<span className="max-sm:sr-only">{isKept ? "Disable always-on" : "Always-on"}</span>
            </Button>
          )}
          <Button variant="ghost" size="sm" onClick={() => setIsSettingsOpen(true)}><SlidersHorizontal /><span className="max-sm:sr-only">Settings</span></Button>
          {onMoved && (
            <Button variant="ghost" size="sm" onClick={() => (state.name === "connected" ? setIsAsking(true) : move())}><SquareArrowOutUpRight /><span className="max-sm:sr-only">New window</span></Button>
          )}
          {state.name === "closed" ? (
            <Button size="sm" onClick={() => connectSession(host.id)}><Plug />Connect again</Button>
          ) : (
            <Button variant="destructive" size="sm" disabled={state.name === "connecting"} onClick={() => session.current?.close()}><Unplug /><span className="max-sm:sr-only">Disconnect</span></Button>
          )}
          <HostSettings host={isSettingsOpen ? host : undefined} onClose={() => setIsSettingsOpen(false)} />
          <ConfirmDialog
            open={isAsking}
            onOpenChange={setIsAsking}
            title="Move to a new window?"
            description={`It signs in again. ${isDesktop ? "A Windows server usually keeps your desktop." : "What runs in this terminal stops."}`}
            confirmLabel="Move"
            onConfirm={move}
          />
        </div>
      </div>
      {state.name === "closed" && <div role="alert" className="shrink-0 p-2"><Callout variant="warning">{state.reason}</Callout></div>}
      <div className="relative flex min-h-0 flex-1 flex-col">
        <div
          ref={screen}
          role="application"
          aria-label="Remote screen"
          className={cn("min-h-0 w-full flex-1 overflow-hidden bg-background outline-none focus-within:ring-2 focus-within:ring-ring focus-within:ring-inset", !isDesktop && "p-1 font-mono")}
          onDragOver={(event) => { if (event.dataTransfer.types.includes("Files")) event.preventDefault(); }}
          onDrop={(event) => void dropOnScreen(event)}
        />
        {isActive && isShowingFiles && (
          <FileManager
            isDesktop={isDesktop}
            sessionId={sessionId}
            hostPath={hostPath}
            onHostPathChange={setHostPath}
            onClose={closeFiles}
          />
        )}
      </div>
    </>
  );
}
