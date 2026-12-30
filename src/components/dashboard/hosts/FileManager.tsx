"use client";

import { useEffect, useRef, useState } from "react";
import { ArrowLeft, ArrowRight, ArrowUp, Download, HardDriveDownload, RefreshCw, Trash2, Upload, X } from "lucide-react";
import { Button, ConfirmDialog, Input } from "@/components/ui";
import { FileList, FileSide } from "./FileList";
import {
  addFile, fetchFromHost, FILE_DRAG, HOST_DRAG, keepFile, listFiles, listHost, PLACES, removeFile, saveFile, sendToHost,
  type HostListing, type Place, type StoredFile,
} from "./files-api";

interface FileManagerProps {
  isDesktop: boolean;
  /** The id of an open terminal: its host can be browsed, and files copied to and from it. */
  terminalId: string | undefined;
  /** The folder of the host on show, and where a file dropped on the terminal goes. Empty: the home folder. */
  hostPath: string;
  onHostPathChange: (path: string) => void;
  onClose: () => void;
}

type Loaded<T> = { of: string; data?: T; error?: string };

/** Loads again when `of` or `version` changes, and shows nothing of another place meanwhile. */
function useList<T>(of: string | undefined, version: number, load: () => Promise<T>): Loaded<T> {
  const [loaded, setLoaded] = useState<Loaded<T>>({ of: "" });
  const latest = useRef(load);
  useEffect(() => { latest.current = load; });
  useEffect(() => {
    if (of === undefined) return;
    let hasLeft = false;
    latest.current().then(
      (data) => { if (!hasLeft) setLoaded({ of, data }); },
      (failed: Error) => { if (!hasLeft) setLoaded({ of, error: failed.message }); },
    );
    return () => { hasLeft = true; };
  }, [of, version]);
  return loaded.of === of ? loaded : { of: of ?? "" };
}

const none: ReadonlySet<string> = new Set();
const join = (folder: string, name: string) => (folder ? `${folder.replace(/\/$/, "")}/${name}` : name);
const parent = (path: string) => path.replace(/\/[^/]*\/?$/, "") || "/";

/** One after the other: a switch may take one copy at a time. */
const inTurn = <T,>(items: T[], work: (item: T) => Promise<unknown>) => items.reduce<Promise<unknown>>((before, item) => before.then(() => work(item)), Promise.resolve());

function Note({ error, isLoading, isEmpty }: { error?: string; isLoading: boolean; isEmpty: string }) {
  if (error) return <p role="alert" className="p-3 text-sm text-destructive">{error}</p>;
  return <p role="status" className="p-3 text-sm text-muted-foreground">{isLoading ? "Loading" : isEmpty}</p>;
}

/** The files on the jump host beside the files of the host, as in WinSCP. */
export function FileManager({ isDesktop, terminalId, hostPath, onHostPathChange, onClose }: FileManagerProps) {
  const picker = useRef<HTMLInputElement>(null);
  const [place, setPlace] = useState<Place>("temporary");
  const [version, setVersion] = useState(0);
  const [mine, setMine] = useState(none);
  const [theirs, setTheirs] = useState(none);
  const [typed, setTyped] = useState<string>();
  const [wanted, setWanted] = useState("");
  const [isDeleting, setIsDeleting] = useState(false);
  const refresh = () => setVersion((old) => old + 1);

  const jump = useList<StoredFile[]>(place, version, () => listFiles(place));
  const host = useList<HostListing>(terminalId && `${terminalId}:${hostPath}`, version, () => listHost(terminalId ?? "", hostPath));
  // Only what is in the list: a deleted or renamed file is not selected any more.
  const chosen = (jump.data ?? []).map((file) => file.name).filter((name) => mine.has(name));
  const chosenThere = (host.data?.entries ?? []).filter((entry) => !entry.isFolder && theirs.has(entry.name)).map((entry) => entry.name);
  const folder = host.data?.path ?? hostPath;

  function go(path: string) {
    setTheirs(none);
    setTyped(undefined);
    onHostPathChange(path);
    refresh();
  }

  /** Reloads after each file, so the list shows how far it is. */
  const each = <T,>(items: T[], work: (item: T) => Promise<boolean>) => inTurn(items, async (item) => { if (await work(item)) refresh(); });
  const addToJump = (files: File[]) => each(files, (file) => addFile(place, file));
  const download = (paths: string[]) => each(paths, (path) => fetchFromHost(terminalId ?? "", path, place));
  const send = (from: Place, names: string[]) => each(names, (name) => sendToHost(terminalId ?? "", from, name, folder));
  /** A file of the computer for the host goes through Temporary files. */
  const sendFromComputer = (files: File[]) => each(files, async (file) => (await addFile("temporary", file)) && sendToHost(terminalId ?? "", "temporary", file.name, folder));

  return (
    <div role="group" aria-label="Files" className="absolute inset-0 z-10 flex flex-col overflow-y-auto bg-background md:flex-row md:overflow-hidden">
      <FileSide
        title="Jump host"
        accepts={["Files", HOST_DRAG]}
        onDrop={(data) => {
          const paths = data.getData(HOST_DRAG);
          if (paths) void download(JSON.parse(paths) as string[]);
          else void addToJump([...data.files]);
        }}
        head={
          <>
            {(["temporary", "persistent"] as const).map((one) => (
              <Button key={one} size="sm" variant={place === one ? "secondary" : "ghost"} aria-pressed={place === one} onClick={() => { setPlace(one); setMine(none); }}>{PLACES[one].title}</Button>
            ))}
            <span className="text-xs text-muted-foreground max-2xl:hidden">{PLACES[place].note}</span>
            <Button variant="ghost" size="icon-sm" className="ml-auto" aria-label="Refresh" title="Refresh" onClick={refresh}><RefreshCw /></Button>
            <Button variant="ghost" size="icon-sm" aria-label="Close files" title="Close" onClick={onClose}><X /></Button>
          </>
        }
        actions={
          <>
            <Button size="sm" variant="outline" onClick={() => picker.current?.click()}><Upload />Upload from computer</Button>
            <Button size="sm" variant="outline" disabled={!chosen.length} onClick={() => void inTurn(chosen, (name) => saveFile(place, name))}><Download />Download to computer</Button>
            {!isDesktop && <Button size="sm" disabled={!chosen.length || !terminalId} onClick={() => void send(place, chosen)}>To host<ArrowRight /></Button>}
            {place === "temporary" && <Button size="sm" variant="ghost" disabled={!chosen.length} onClick={() => void each(chosen, keepFile)}><HardDriveDownload />Keep</Button>}
            <Button size="sm" variant="ghost" disabled={!chosen.length} onClick={() => setIsDeleting(true)}><Trash2 />Delete</Button>
            <input
              ref={picker}
              type="file"
              multiple
              hidden
              aria-label="Files to upload"
              onChange={(event) => {
                const files = [...(event.target.files ?? [])];
                event.target.value = "";
                void addToJump(files);
              }}
            />
          </>
        }
      >
        {isDesktop && (
          <p className="border-b border-border bg-muted px-3 py-1 text-xs">In Windows, these files are on the drive <strong>Jumphost</strong>, in the folders Temporary and Persistent.</p>
        )}
        {jump.data?.length
          ? <FileList label="Files on the jump host" rows={jump.data} selected={mine} onSelect={setMine} drag={isDesktop ? undefined : { type: FILE_DRAG, data: (names) => JSON.stringify({ place, names }) }} />
          : <Note error={jump.error} isLoading={!jump.data} isEmpty="No files yet. Drop one here." />}
      </FileSide>

      {!isDesktop && (
        <FileSide
          title="Host"
          accepts={terminalId ? ["Files", FILE_DRAG] : []}
          onDrop={(data) => {
            const dragged = data.getData(FILE_DRAG);
            if (!dragged) return void sendFromComputer([...data.files]);
            const { place: from, names } = JSON.parse(dragged) as { place: Place; names: string[] };
            void send(from, names);
          }}
          head={terminalId && (
            <>
              <Button variant="ghost" size="icon-sm" aria-label="Folder above" title="Folder above" disabled={!host.data || host.data.path === "/"} onClick={() => go(parent(folder))}><ArrowUp /></Button>
              <Input aria-label="Folder on the host" className="h-7 min-w-40 flex-1" value={typed ?? folder} placeholder="Home folder" onChange={(event) => setTyped(event.target.value)} onKeyDown={(event) => { if (event.key === "Enter") go(event.currentTarget.value.trim()); }} />
            </>
          )}
          actions={
            <>
              <Button size="sm" disabled={!chosenThere.length} onClick={() => void download(chosenThere.map((name) => join(folder, name)))}><ArrowLeft />To jump host</Button>
              {host.error && (
                <>
                  <Input aria-label="File on the host" className="h-7 min-w-40 flex-1" value={wanted} placeholder="/path/to/file" onChange={(event) => setWanted(event.target.value)} />
                  <Button size="sm" variant="outline" disabled={!wanted.trim()} onClick={() => void download([wanted.trim()])}>Download this file</Button>
                </>
              )}
            </>
          }
        >
          {!terminalId ? (
            <Note isLoading={false} isEmpty="Connect to see the files of the host." />
          ) : host.data ? (
            <>
              <FileList label="Files on the host" rows={host.data.entries} selected={theirs} onSelect={setTheirs} onOpen={(name) => go(join(folder, name))} drag={{ type: HOST_DRAG, data: (names) => JSON.stringify(names.map((name) => join(folder, name))) }} />
              {!host.data.entries.length && <Note isLoading={false} isEmpty="This folder is empty." />}
              {host.data.isCut && <Note isLoading={false} isEmpty="The folder has more files than are shown." />}
            </>
          ) : (
            <Note error={host.error} isLoading isEmpty="" />
          )}
        </FileSide>
      )}

      <ConfirmDialog
        open={isDeleting}
        onOpenChange={setIsDeleting}
        title={chosen.length === 1 ? `Delete ${chosen[0]}?` : `Delete ${chosen.length} files?`}
        description="This cannot be undone."
        confirmLabel="Delete"
        variant="destructive"
        onConfirm={() => void each(chosen, (name) => removeFile(place, name))}
      />
    </div>
  );
}
