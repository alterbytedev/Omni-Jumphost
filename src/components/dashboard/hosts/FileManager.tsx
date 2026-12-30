"use client";

import { useEffect, useRef, useState } from "react";
import { ArrowLeft, ArrowRight, ArrowUp, Download, FolderUp, HardDriveDownload, RefreshCw, Trash2, Upload, X } from "lucide-react";
import { Button, ConfirmDialog, Input } from "@/components/ui";
import { FileList, FileSide } from "./FileList";
import {
  addFiles, dropped, fetchFromHost, FILE_DRAG, picked, HOST_DRAG, keepFile, listFiles, listHost, PLACES, removeFile, saveFile, sendToHost,
  type HostListing, type Place, type StoredFile, type Upload as Added,
} from "./files-api";

interface FileManagerProps {
  isDesktop: boolean;
  /** The id of the open session: its host can be browsed, and files copied to and from it. */
  sessionId: string | undefined;
  /** The folder of the host on show, and where a file dropped on a terminal goes. Empty: where it starts. */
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
export function FileManager({ isDesktop, sessionId, hostPath, onHostPathChange, onClose }: FileManagerProps) {
  const picker = useRef<HTMLInputElement>(null);
  const folderPicker = useRef<HTMLInputElement>(null);
  const [place, setPlace] = useState<Place>("temporary");
  /** The folder of the jump host that is on show. */
  const [dir, setDir] = useState("");
  const [version, setVersion] = useState(0);
  const [mine, setMine] = useState(none);
  const [theirs, setTheirs] = useState(none);
  const [typed, setTyped] = useState<string>();
  const [wanted, setWanted] = useState("");
  const [isDeleting, setIsDeleting] = useState(false);
  const refresh = () => setVersion((old) => old + 1);

  const jump = useList<StoredFile[]>(`${place}/${dir}`, version, () => listFiles(place, dir));
  const host = useList<HostListing>(sessionId && `${sessionId}:${hostPath}`, version, () => listHost(sessionId ?? "", hostPath));
  // Only what is in the list: a deleted or renamed file is not selected any more.
  const chosen = (jump.data ?? []).map((file) => file.name).filter((name) => mine.has(name));
  const chosenThere = (host.data?.entries ?? []).map((entry) => entry.name).filter((name) => theirs.has(name));
  const folder = host.data?.path ?? hostPath;

  function go(path: string) {
    setTheirs(none);
    setTyped(undefined);
    onHostPathChange(path);
    refresh();
  }

  /** Where the ticked ones are, from the top of the place. */
  const chosenPaths = chosen.map((name) => join(dir, name));

  function open(where: Place, path: string) {
    setPlace(where);
    setDir(path);
    setMine(none);
  }

  /** Reloads after each file, so the list shows how far it is. */
  const each = <T,>(items: T[], work: (item: T) => Promise<boolean>) => inTurn(items, async (item) => { if (await work(item)) refresh(); });
  const addToJump = async (uploads: Promise<Added[]> | Added[]) => {
    await addFiles(place, dir, await uploads);
    refresh();
  };
  const download = (paths: string[]) => each(paths, (path) => fetchFromHost(sessionId ?? "", path, place, dir));
  const send = (from: Place, paths: string[]) => each(paths, (path) => sendToHost(sessionId ?? "", from, path, folder));
  /** What comes from the computer for the host goes through Temporary files. */
  const sendFromComputer = async (uploads: Promise<Added[]>) => {
    const names = await addFiles("temporary", "", await uploads);
    await send("temporary", names);
  };

  return (
    <div role="group" aria-label="Files" className="absolute inset-0 z-10 flex flex-col overflow-y-auto bg-background md:flex-row md:overflow-hidden">
      <FileSide
        title="Jump host"
        accepts={["Files", HOST_DRAG]}
        onDrop={(data) => {
          const paths = data.getData(HOST_DRAG);
          if (paths) void download(JSON.parse(paths) as string[]);
          else void addToJump(dropped(data));
        }}
        head={
          <>
            {(["temporary", "persistent"] as const).map((one) => (
              <Button key={one} size="sm" variant={place === one ? "secondary" : "ghost"} aria-pressed={place === one} onClick={() => open(one, "")}>{PLACES[one].title}</Button>
            ))}
            <span className="text-xs text-muted-foreground max-2xl:hidden">{PLACES[place].note}</span>
            <Button variant="ghost" size="icon-sm" className="ml-auto" aria-label="Refresh" title="Refresh" onClick={refresh}><RefreshCw /></Button>
            <Button variant="ghost" size="icon-sm" aria-label="Close files" title="Close" onClick={onClose}><X /></Button>
          </>
        }
        actions={
          <>
            <Button size="sm" variant="outline" onClick={() => picker.current?.click()}><Upload />Upload files</Button>
            <Button size="sm" variant="outline" onClick={() => folderPicker.current?.click()}><FolderUp />Upload folder</Button>
            <Button size="sm" variant="outline" disabled={!chosen.length} onClick={() => void inTurn(chosenPaths, (path) => saveFile(place, path))}><Download />Download to computer</Button>
            <Button size="sm" disabled={!chosen.length || !sessionId} onClick={() => void send(place, chosenPaths)}>To host<ArrowRight /></Button>
            {place === "temporary" && <Button size="sm" variant="ghost" disabled={!chosen.length} onClick={() => void each(chosenPaths, keepFile)}><HardDriveDownload />Keep</Button>}
            <Button size="sm" variant="ghost" disabled={!chosen.length} onClick={() => setIsDeleting(true)}><Trash2 />Delete</Button>
            <input
              ref={picker}
              type="file"
              multiple
              hidden
              aria-label="Files to upload"
              onChange={(event) => {
                const uploads = picked(event.target.files);
                event.target.value = "";
                void addToJump(uploads);
              }}
            />
            <input
              ref={folderPicker}
              type="file"
              // Picks a folder instead of files. React does not know the attribute by name.
              {...{ webkitdirectory: "" }}
              hidden
              aria-label="Folder to upload"
              onChange={(event) => {
                const uploads = picked(event.target.files);
                event.target.value = "";
                void addToJump(uploads);
              }}
            />
          </>
        }
      >
        {isDesktop && (
          <p className="border-b border-border bg-muted px-3 py-1 text-xs">In Windows, these files are on the drive <strong>Jumphost</strong>, in the folders Temporary and Persistent.</p>
        )}
        {dir && (
          <div className="flex items-center gap-2 border-b border-border px-3 py-0.5 text-sm">
            <Button variant="ghost" size="icon-sm" aria-label="Back to the folder above on the jump host" title="Folder above" onClick={() => open(place, dir.split("/").slice(0, -1).join("/"))}><ArrowUp /></Button>
            <span className="truncate" title={dir}>{dir}</span>
          </div>
        )}
        {jump.data?.length
          ? <FileList label="Files on the jump host" rows={jump.data} selected={mine} onSelect={setMine} onOpen={(name) => open(place, join(dir, name))} drag={{ type: FILE_DRAG, data: (names) => JSON.stringify({ place, names: names.map((name) => join(dir, name)) }) }} />
          : <Note error={jump.error} isLoading={!jump.data} isEmpty="No files yet. Drop files or folders here." />}
      </FileSide>

      <FileSide
          title="Host"
          accepts={sessionId ? ["Files", FILE_DRAG] : []}
          onDrop={(data) => {
            const dragged = data.getData(FILE_DRAG);
            if (!dragged) return void sendFromComputer(dropped(data));
            const { place: from, names } = JSON.parse(dragged) as { place: Place; names: string[] };
            void send(from, names);
          }}
          head={sessionId && (
            <>
              <Button variant="ghost" size="icon-sm" aria-label="Folder above" title="Folder above" disabled={!host.data || host.data.path === "/"} onClick={() => go(parent(folder))}><ArrowUp /></Button>
              <Input aria-label="Folder on the host" className="h-6 min-w-40 flex-1" value={typed ?? folder} placeholder={isDesktop ? "Drives and shares" : "Home folder"} onChange={(event) => setTyped(event.target.value)} onKeyDown={(event) => { if (event.key === "Enter") go(event.currentTarget.value.trim()); }} />
            </>
          )}
          actions={
            <>
              <Button size="sm" disabled={!chosenThere.length} onClick={() => void download(chosenThere.map((name) => join(folder, name)))}><ArrowLeft />To jump host</Button>
              {host.error && (
                <>
                  <Input aria-label="File on the host" className="h-6 min-w-40 flex-1" value={wanted} placeholder="/path/to/file" onChange={(event) => setWanted(event.target.value)} />
                  <Button size="sm" variant="outline" disabled={!wanted.trim()} onClick={() => void download([wanted.trim()])}>Download this file</Button>
                </>
              )}
            </>
          }
        >
          {!sessionId ? (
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

      <ConfirmDialog
        open={isDeleting}
        onOpenChange={setIsDeleting}
        title={chosen.length === 1 ? `Delete ${chosen[0]}?` : `Delete ${chosen.length} items?`}
        description="A folder goes with all that is in it. This cannot be undone."
        confirmLabel="Delete"
        variant="destructive"
        onConfirm={() => void each(chosenPaths, (path) => removeFile(place, path))}
      />
    </div>
  );
}
