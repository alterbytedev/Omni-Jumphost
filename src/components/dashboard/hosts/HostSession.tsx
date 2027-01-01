"use client";

import { useEffect, useRef, useState, type DragEvent, type ReactNode, useEffectEvent } from "react";
import { FolderTree, Pin, PinOff, Plug, PowerOff, SlidersHorizontal, SquareArrowOutUpRight, SquareTerminal, Unplug } from "lucide-react";
import { useRouter } from "next/navigation";
import { toast } from "sonner";
import { Badge, Button, Callout, ConfirmDialog, Form, FormField, Input, PasswordInput, Status, SubmitButton, Textarea } from "@/components/ui";
import { apiFetch } from "@/lib/api";
import { diagnose } from "@/lib/diagnosis";
import { parseForm } from "@/lib/forms";
import type { HostInfo } from "@/lib/types";
import { PROTOCOL_NAMES, isBrowser, type HostProtocol } from "@/lib/validation/host";
import { connectSchema, type StartSession } from "@/lib/validation/session";
import { cn } from "@/lib/utils";
import { DisableBrowserDialog } from "./DisableBrowserDialog";
import { FileManager } from "./FileManager";
import { addFiles, dropped, sendToHost } from "./files-api";
import { ColorDot, FOLDER_COLOR_CLASSES } from "./FolderMarks";
import { HostSettings } from "./HostSettings";
import { openDesktop } from "./open-desktop";
import { openSession, type OpenSession } from "./open-session";
import { TerminalViewMenu } from "./TerminalViewMenu";
import { useTerminalPrefs } from "./terminal-prefs";
import { connectSession, keepSession, openWindow, setSessionControls, setSessionKept, setSessionState, tabName, useSessions } from "./session-store";

type State =
  | { name: "asking" }
  | { name: "connecting" }
  | { name: "connected"; milliseconds: number; old: string[]; id?: string; isRecorded?: boolean }
  | { name: "closed"; reason: string };

const STATUS = {
  asking: { tone: "neutral", text: "Not connected" },
  connecting: { tone: "neutral", text: "Connecting" },
  connected: { tone: "success", text: "Connected" },
  closed: { tone: "destructive", text: "Not connected" },
} as const;

/** The notes of the last connect, offered again: Enter connects. */
let lastNotes = "";

type Login = Pick<StartSession, "username" | "password">;

/** Asked before every connect, in the middle of the empty screen. It goes into the activity log with the session. */
function ConnectForm({ name, isRecorded, asks, onConnect }: { name: string; isRecorded?: boolean; asks?: HostInfo["asksLogin"]; onConnect: (notes: string, login: Login) => void }) {
  const schema = connectSchema(asks);
  return (
    <div className="absolute inset-0 z-10 flex overflow-y-auto bg-background p-4">
      <section aria-label={`Connect to ${name}`} className="m-auto w-full space-y-3 rounded-lg border border-border bg-card p-4 shadow-sm sm:w-2xl">
        <h3 className="text-center text-sm font-semibold wrap-anywhere">Connect to {name}</h3>
        {isRecorded && <Callout variant="warning">This session is recorded.</Callout>}
        <Form
          schema={schema}
          action={async (form) => {
            const parsed = parseForm(schema, form);
            if (!parsed.success) return parsed;
            const { notes = "", username, password } = parsed.data;
            onConnect(notes, { username, password });
          }}
          className="space-y-3"
        >
          {asks === "both" && (
            <FormField name="username" label="Username">
              <Input autoFocus autoComplete="off" />
            </FormField>
          )}
          {asks && (
            <FormField name="password" label="Password" hint="Not saved">
              {/* "off" does not stop a browser from filling in a saved password. */}
              <PasswordInput autoFocus={asks === "password"} autoComplete="one-time-code" />
            </FormField>
          )}
          <FormField name="notes" label="Notes" hint="Ticket number or what you are doing. Saved in the activity log">
            {/* A browser and a password manager fill in one-line fields, never this one. */}
            <Textarea
              rows={3}
              defaultValue={lastNotes}
              autoFocus={!asks}
              autoComplete="off"
              data-1p-ignore
              data-lpignore="true"
              data-bwignore
              placeholder="e.g. Database migration, or INC-1234"
              onKeyDown={(event) => {
                // Enter connects, Shift+Enter starts a new line.
                if (event.key !== "Enter" || event.shiftKey || event.nativeEvent.isComposing) return;
                event.preventDefault();
                event.currentTarget.form?.requestSubmit();
              }}
            />
          </FormField>
          <SubmitButton className="w-full"><Plug />Connect</SubmitButton>
        </Form>
      </section>
    </div>
  );
}

/** One fact of the line above the screen. Its name is for screen readers, and shows on hover. */
function Fact({ label, children, className }: { label: string; children: ReactNode; className?: string }) {
  return (
    <div className={cn("flex items-center gap-1", className)} title={label}>
      <dt className="sr-only">{label}:</dt>
      <dd className="tabular-nums">{children}</dd>
    </div>
  );
}

const RESULTS = { passed: "success", failed: "destructive", "not tried": "neutral" } as const;

/** Why the session is closed, and for a failed connect: how far it got. */
function ClosedNote({ reason, type }: { reason: string; type: string }) {
  const found = diagnose(reason, type);
  return (
    <div role="alert" className="shrink-0 p-2">
      <Callout variant="warning">
        <p>{reason}</p>
        {found && (
          <>
            <ul aria-label="Steps of the connection" className="mt-2 flex flex-wrap gap-x-4 gap-y-1">
              {found.steps.map(({ label, result }) => <li key={label}><Status tone={RESULTS[result]}>{label}: {result}</Status></li>)}
            </ul>
            <p className="mt-1">{found.hint}</p>
          </>
        )}
      </Callout>
    </div>
  );
}

/**
 * One session with one host, in its tab or window. It asks for notes, connects, and ends when that is closed.
 * With `onMoved` it can move to a window of its own.
 */
export function HostSession({ tab, host, isActive, onMoved }: { tab: string; host: HostInfo; isActive: boolean; onMoved?: () => void }) {
  const screen = useRef<HTMLDivElement>(null);
  const session = useRef<OpenSession>(null);
  const browser = isBrowser(host.type);
  /** Shown as a picture, not as a terminal. */
  const isDesktop = host.type === "rdp" || browser;
  // Telnet has no way to copy files, and a browser none yet.
  const hasFiles = host.type !== "telnet" && !browser;
  const [isSettingsOpen, setIsSettingsOpen] = useState(false);
  const [isAsking, setIsAsking] = useState(false);
  const [isDisabling, setIsDisabling] = useState(false);
  /** A dangerous command that waits for a yes. */
  const [held, setHeld] = useState<{ command: string; send: () => void }>();
  /** Only a production host asks. Read when it happens: a new mark starts no session anew. */
  const askBefore = useEffectEvent((command: string, send: () => void) => (host.isProduction ? setHeld({ command, send }) : send()));
  const router = useRouter();
  const [state, setState] = useState<State>({ name: "asking" });
  /** Undefined until the person asks to connect. */
  const [notes, setNotes] = useState<string>();
  /** Typed for this connect only, and dropped as soon as the ticket is there. */
  const login = useRef<Login>({});
  const [isShowingFiles, setIsShowingFiles] = useState(false);
  const isKept = Boolean(useSessions().get(tab)?.isKept);
  const [hostPath, setHostPath] = useState("");
  const prefs = useTerminalPrefs();
  const sessionId = state.name === "connected" ? state.id : undefined;
  useEffect(() => {
    const element = screen.current;
    if (!element || notes === undefined) return;
    const startedAt = performance.now();
    let hasLeft = false;
    let opened: OpenSession | undefined;
    const show = (next: State) => { if (!hasLeft) setState(next); };

    async function start(room: HTMLElement) {
      try {
        const { ticket, isRecorded } = await apiFetch<{ ticket: string; isRecorded?: boolean }>("/api/sessions", {
          method: "POST",
          body: JSON.stringify({
            target: host.id,
            notes,
            ...login.current,
            ...(isDesktop && { width: Math.max(100, room.clientWidth), height: Math.max(100, room.clientHeight) }),
          } satisfies StartSession),
        });
        if (hasLeft) return;
        login.current = {};
        opened = await (isDesktop ? openDesktop : openSession)(room, ticket, {
          onConnected: (old, id, recorded = isRecorded) => show({ name: "connected", milliseconds: Math.round(performance.now() - startedAt), old, id, isRecorded: recorded }),
          onClosed: (reason) => show({ name: "closed", reason }),
          onDangerous: (command, send) => askBefore(command, send),
          onKept: (on, reason) => {
            if (hasLeft) return;
            setSessionKept(tab, on);
            if (reason) toast.error(reason);
          },
        });
        if (hasLeft) opened.dispose();
        else {
          session.current = opened;
          setSessionControls(tab, opened);
        }
      } catch (error) {
        show({ name: "closed", reason: error instanceof Error ? error.message : "The session could not start" });
      }
    }
    void start(element);

    return () => {
      hasLeft = true;
      setSessionControls(tab, undefined);
      opened?.dispose();
    };
  }, [tab, host.id, isDesktop, notes]);

  // To the list of sessions, a tab that asks is one that is about to connect.
  useEffect(() => setSessionState(tab, state.name === "asking" ? "connecting" : state.name), [tab, state.name]);
  // The list then marks the public browser that this session started.
  useEffect(() => { if (host.type === "browser-public" && state.name === "connected") router.refresh(); }, [host.type, state.name, router]);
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
    if (!hasFiles) return void toast.error(browser ? "A browser cannot copy files yet." : "Telnet cannot copy files.");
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
      <div className={cn("flex shrink-0 flex-wrap items-center gap-x-3 border-b border-border py-px pr-1 pl-2", host.color && `border-t-4 ${FOLDER_COLOR_CLASSES[host.color].border}`)}>
        <h2 className="truncate text-sm font-semibold">{tabName([host], tab)}</h2>
        <ColorDot color={host.color} />
        {host.isProduction && <Badge variant="destructive">Production</Badge>}
        <div role="status">
          <dl className="flex flex-wrap items-center gap-x-3 text-xs text-muted-foreground">
            <Fact label="Status"><Status tone={tone}>{text}</Status></Fact>
            {state.name === "connected" && state.isRecorded && (
              <Fact label="Recording"><span className="flex items-center gap-1 font-semibold text-destructive"><span className="size-2 animate-pulse rounded-full bg-destructive motion-reduce:animate-none" aria-hidden="true" />REC</span></Fact>
            )}
            <Fact label="Protocol">{PROTOCOL_NAMES[host.type as HostProtocol]}</Fact>
            {host.type === "browser-private" && <Fact label="Privacy">All is removed when you close it</Fact>}
            {host.type === "browser-public" && <Fact label="Shared"><span className="font-semibold text-warning">Everyone who may connect sees this screen and uses its logins</span></Fact>}
            {host.type === "telnet" && <Fact label="Less safe"><span className="font-semibold text-warning">Not encrypted</span></Fact>}
            {notes && <Fact label="Notes" className="max-w-64 min-w-0"><span className="block truncate" title={notes}>{notes}</span></Fact>}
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
            <Button variant={isKept ? "secondary" : "ghost"} size="sm" aria-pressed={isKept} title="Keeps running when you close the browser" onClick={() => keepSession(tab, !isKept)}>
              {isKept ? <PinOff /> : <Pin />}<span className="max-sm:sr-only">{isKept ? "Disable always-on" : "Always-on"}</span>
            </Button>
          )}
          {!isDesktop && <TerminalViewMenu prefs={prefs} />}
          {host.running?.canDisable && (
            <Button variant="ghost" size="sm" className="text-destructive" onClick={() => setIsDisabling(true)}><PowerOff /><span className="max-sm:sr-only">Disable public browser</span></Button>
          )}
          <Button variant="ghost" size="sm" onClick={() => setIsSettingsOpen(true)}><SlidersHorizontal /><span className="max-sm:sr-only">Settings</span></Button>
          {onMoved && (
            <Button variant="ghost" size="sm" onClick={() => (state.name === "connected" ? setIsAsking(true) : move())}><SquareArrowOutUpRight /><span className="max-sm:sr-only">New window</span></Button>
          )}
          {state.name === "closed" ? (
            <Button size="sm" onClick={() => connectSession(tab)}><Plug />Connect again</Button>
          ) : state.name === "asking" ? null : (
            <Button variant="destructive" size="sm" disabled={state.name === "connecting"} onClick={() => session.current?.close()}><Unplug /><span className="max-sm:sr-only">Disconnect</span></Button>
          )}
          <ConfirmDialog
            open={held !== undefined}
            onOpenChange={(open) => { if (!open) setHeld(undefined); }}
            title="Send this to production?"
            description={held && `On ${host.label}: ${held.command.slice(-200)}`}
            confirmLabel="Send"
            variant="destructive"
            onConfirm={async () => held?.send()}
          />
          <DisableBrowserDialog host={isDisabling ? host : undefined} onClose={() => setIsDisabling(false)} />
          <HostSettings host={isSettingsOpen ? host : undefined} onClose={() => setIsSettingsOpen(false)} />
          <ConfirmDialog
            open={isAsking}
            onOpenChange={setIsAsking}
            title="Move to a new window?"
            description={host.type === "browser-public" ? "The window shows the same browser." : host.type === "browser-private" ? "A new browser opens, and this one is removed with all in it." : `It signs in again. ${isDesktop ? "A Windows server usually keeps your desktop." : "What runs in this terminal stops."}`}
            confirmLabel="Move"
            onConfirm={move}
          />
        </div>
      </div>
      {state.name === "closed" && <ClosedNote reason={state.reason} type={host.type} />}
      <div className="relative flex min-h-0 flex-1 flex-col">
        <div
          ref={screen}
          role="application"
          aria-label="Remote screen"
          className={cn("dark min-h-0 w-full flex-1 overflow-hidden bg-background text-foreground outline-none", !isDesktop && "p-1 font-mono")}
          onDragOver={(event) => { if (event.dataTransfer.types.includes("Files")) event.preventDefault(); }}
          onDrop={(event) => void dropOnScreen(event)}
        />
        {state.name === "asking" && (
          <ConnectForm
            name={tabName([host], tab)}
            isRecorded={host.isRecorded}
            asks={host.asksLogin}
            onConnect={(text, typed) => {
              lastNotes = text;
              login.current = typed;
              setNotes(text);
              setState({ name: "connecting" });
            }}
          />
        )}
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
