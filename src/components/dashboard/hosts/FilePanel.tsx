"use client";

import { useEffect, useRef, useState, type DragEvent } from "react";
import { Download, HardDriveDownload, Plus, RefreshCw, Send, Trash2, X } from "lucide-react";
import { Button, ConfirmDialog, Input, Label } from "@/components/ui";
import { formatBytes } from "@/lib/files";
import { cn, formatDateTime } from "@/lib/utils";
import { addFile, fetchFromHost, FILE_DRAG, keepFile, listFiles, PLACES, removeFile, saveFile, sendToHost, type Place, type StoredFile } from "./files-api";

interface FilePanelProps {
  place: Place;
  /** Goes up when the files changed outside the panel. */
  version: number;
  /** An open terminal: files can be copied to and from its host. */
  terminal?: { id: string; path: string; onPathChange: (path: string) => void };
  onChanged: () => void;
  onClose: () => void;
}

/** The files of this person on the jump host, beside the screen of a session. */
export function FilePanel({ place, version, terminal, onChanged, onClose }: FilePanelProps) {
  const picker = useRef<HTMLInputElement>(null);
  const [list, setList] = useState<{ place: Place; files?: StoredFile[]; error?: string }>({ place });
  const [isOver, setIsOver] = useState(false);
  const [deleting, setDeleting] = useState<string>();
  const [wanted, setWanted] = useState("");
  const { title, note } = PLACES[place];
  const { files, error } = list.place === place ? list : { files: undefined, error: undefined };

  useEffect(() => {
    let hasLeft = false;
    listFiles(place).then(
      (found) => { if (!hasLeft) setList({ place, files: found }); },
      (failed: Error) => { if (!hasLeft) setList({ place, error: failed.message }); },
    );
    return () => { hasLeft = true; };
  }, [place, version]);

  const then = async (work: Promise<boolean>) => { if (await work) onChanged(); };
  /** One after the other. */
  const add = (added: FileList) => [...added].reduce((before, file) => before.then(() => then(addFile(place, file))), Promise.resolve());

  function drop(event: DragEvent) {
    event.preventDefault();
    setIsOver(false);
    void add(event.dataTransfer.files);
  }

  const fetchWanted = () => {
    if (terminal && wanted.trim()) void then(fetchFromHost(terminal.id, wanted.trim()));
  };

  return (
    <aside
      aria-label={title}
      className={cn("flex max-h-1/2 shrink-0 flex-col border-t border-border bg-background text-sm md:max-h-none md:w-80 md:border-t-0 md:border-l", isOver && "ring-2 ring-ring ring-inset")}
      onDragOver={(event) => {
        if (!event.dataTransfer.types.includes("Files")) return;
        event.preventDefault();
        setIsOver(true);
      }}
      onDragLeave={(event) => { if (!event.currentTarget.contains(event.relatedTarget as Node | null)) setIsOver(false); }}
      onDrop={drop}
    >
      <div className="flex items-center gap-1 border-b border-border px-3 py-1">
        <div className="min-w-0">
          <h3 className="font-semibold">{title}</h3>
          <p className="truncate text-xs text-muted-foreground">{note}</p>
        </div>
        <Button variant="ghost" size="icon-sm" className="ml-auto" aria-label="Add file" title="Add file" onClick={() => picker.current?.click()}><Plus /></Button>
        <Button variant="ghost" size="icon-sm" aria-label="Refresh" title="Refresh" onClick={onChanged}><RefreshCw /></Button>
        <Button variant="ghost" size="icon-sm" aria-label="Close files" title="Close" onClick={onClose}><X /></Button>
        <input
          ref={picker}
          type="file"
          multiple
          hidden
          aria-label="File to add"
          onChange={(event) => {
            if (event.target.files) void add(event.target.files).then(() => { if (picker.current) picker.current.value = ""; });
          }}
        />
      </div>

      <div className="min-h-0 flex-1 overflow-y-auto">
        {error ? (
          <p role="alert" className="p-3 text-destructive">{error}</p>
        ) : !files ? (
          <p role="status" className="p-3 text-muted-foreground">Loading</p>
        ) : files.length === 0 ? (
          <p className="p-3 text-muted-foreground">No files yet. Drop one here.</p>
        ) : (
          <ul>
            {files.map(({ name, size, time }) => (
              <li
                key={name}
                draggable={Boolean(terminal)}
                onDragStart={(event) => event.dataTransfer.setData(FILE_DRAG, JSON.stringify({ place, name }))}
                className={cn("border-b border-border px-3 py-1", terminal && "cursor-grab")}
              >
                <p className="truncate font-medium" title={name}>{name}</p>
                <div className="flex items-center gap-1">
                  <p className="min-w-0 flex-1 truncate text-xs text-muted-foreground tabular-nums">{formatBytes(size)} · {formatDateTime(new Date(time))}</p>
                  {terminal && (
                    <Button variant="ghost" size="icon-sm" aria-label={`Send ${name} to the host`} title="Send to the host" onClick={() => void sendToHost(terminal.id, place, name, terminal.path)}><Send /></Button>
                  )}
                  <Button variant="ghost" size="icon-sm" aria-label={`Save ${name}`} title="Save to this computer" onClick={() => void saveFile(place, name)}><Download /></Button>
                  {place === "temporary" && (
                    <Button variant="ghost" size="icon-sm" aria-label={`Keep ${name}`} title="Keep in Persistent files" onClick={() => void then(keepFile(name))}><HardDriveDownload /></Button>
                  )}
                  <Button variant="ghost" size="icon-sm" aria-label={`Delete ${name}`} title="Delete" onClick={() => setDeleting(name)}><Trash2 /></Button>
                </div>
              </li>
            ))}
          </ul>
        )}
      </div>

      {terminal && (
        <div className="space-y-2 border-t border-border p-3">
          <div className="space-y-1">
            <Label htmlFor={`path-${terminal.id}`}>Folder on the host</Label>
            <Input id={`path-${terminal.id}`} value={terminal.path} placeholder="Home folder" onChange={(event) => terminal.onPathChange(event.target.value)} />
          </div>
          <div className="space-y-1">
            <Label htmlFor={`fetch-${terminal.id}`}>File on the host</Label>
            <div className="flex gap-1">
              <Input id={`fetch-${terminal.id}`} value={wanted} placeholder="/path/to/file" onChange={(event) => setWanted(event.target.value)} onKeyDown={(event) => { if (event.key === "Enter") fetchWanted(); }} />
              <Button size="sm" variant="outline" disabled={!wanted.trim()} onClick={fetchWanted}>Fetch</Button>
            </div>
          </div>
        </div>
      )}

      <ConfirmDialog
        open={deleting !== undefined}
        onOpenChange={(open) => { if (!open) setDeleting(undefined); }}
        title={`Delete ${deleting}?`}
        description="It cannot be brought back."
        confirmLabel="Delete"
        variant="destructive"
        onConfirm={() => { if (deleting) void then(removeFile(place, deleting)); }}
      />
    </aside>
  );
}
