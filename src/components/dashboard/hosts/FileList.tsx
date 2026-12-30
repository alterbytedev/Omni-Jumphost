"use client";

import { useState, type DragEvent, type ReactNode } from "react";
import { File, Folder } from "lucide-react";
import { Button, Checkbox, Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui";
import { formatBytes } from "@/lib/files";
import { cn, formatDateTime } from "@/lib/utils";
import type { HostEntry } from "./files-api";

export type Row = Omit<HostEntry, "isFolder"> & { isFolder?: boolean };

interface FileListProps {
  /** The name of the side, for screen readers. */
  label: string;
  rows: readonly Row[];
  selected: ReadonlySet<string>;
  onSelect: (selected: ReadonlySet<string>) => void;
  onOpen?: (name: string) => void;
  /** The type and content of dragged rows. None: they cannot be dragged. */
  drag?: { type: string; data: (names: string[]) => string };
}

/** The files of one side: names to tick, folders to open, rows to drag to the other side. */
export function FileList({ label, rows, selected, onSelect, onOpen, drag }: FileListProps) {
  const files = rows.filter((row) => !row.isFolder);
  const ticked = files.filter((row) => selected.has(row.name)).length;

  const toggle = (name: string) => {
    const next = new Set(selected);
    if (!next.delete(name)) next.add(name);
    onSelect(next);
  };

  return (
    <Table aria-label={label}>
      <TableHeader>
        <TableRow>
          <TableHead className="w-8">
            <Checkbox aria-label={`Select all of ${label}`} disabled={!files.length} checked={ticked > 0 && ticked === files.length} indeterminate={ticked > 0 && ticked < files.length} onChange={() => onSelect(new Set(ticked === files.length ? [] : files.map((row) => row.name)))} />
          </TableHead>
          <TableHead>Name</TableHead>
          <TableHead className="text-right">Size</TableHead>
          <TableHead className="max-xl:hidden">Changed</TableHead>
        </TableRow>
      </TableHeader>
      <TableBody>
        {rows.map(({ name, size, time, isFolder }) => (
          <TableRow
            key={name}
            data-state={selected.has(name) ? "selected" : undefined}
            draggable={Boolean(drag) && !isFolder}
            onDragStart={(event) => drag && event.dataTransfer.setData(drag.type, drag.data(selected.has(name) ? [...selected] : [name]))}
            onDoubleClick={() => (isFolder ? onOpen?.(name) : toggle(name))}
          >
            <TableCell>{!isFolder && <Checkbox aria-label={`Select ${name}`} checked={selected.has(name)} onChange={() => toggle(name)} />}</TableCell>
            <TableCell className="w-full max-w-0">
              <div className="flex items-center gap-2" title={name}>
                {isFolder ? (
                  <Button variant="link" size="sm" className="h-auto min-w-0 justify-start gap-2 p-0 font-semibold" onClick={() => onOpen?.(name)}>
                    <Folder className="shrink-0" /><span className="truncate">{name}</span>
                  </Button>
                ) : (
                  <><File className="size-4 shrink-0 text-muted-foreground" aria-hidden="true" /><span className="truncate">{name}</span></>
                )}
              </div>
            </TableCell>
            <TableCell className="text-right tabular-nums">{isFolder ? "" : formatBytes(size)}</TableCell>
            <TableCell className="text-muted-foreground tabular-nums max-xl:hidden">{formatDateTime(new Date(time))}</TableCell>
          </TableRow>
        ))}
      </TableBody>
    </Table>
  );
}

interface FileSideProps {
  title: string;
  /** Beside the title: where on this side. */
  head: ReactNode;
  /** The buttons for this side. */
  actions: ReactNode;
  /** What can be dropped here. */
  accepts: string[];
  onDrop: (data: DataTransfer) => void;
  children: ReactNode;
}

/** One side of the file manager: its title, its buttons, and a list that takes dropped files. */
export function FileSide({ title, head, actions, accepts, onDrop, children }: FileSideProps) {
  const [isOver, setIsOver] = useState(false);
  const takes = (event: DragEvent) => accepts.some((type) => event.dataTransfer.types.includes(type));

  return (
    <section
      aria-label={title}
      className={cn("flex min-h-64 min-w-0 flex-1 flex-col border-border not-first:border-t md:min-h-0 md:not-first:border-t-0 md:not-first:border-l", isOver && "ring-2 ring-ring ring-inset")}
      onDragOver={(event) => {
        if (!takes(event)) return;
        event.preventDefault();
        setIsOver(true);
      }}
      onDragLeave={(event) => { if (!event.currentTarget.contains(event.relatedTarget as Node | null)) setIsOver(false); }}
      onDrop={(event) => {
        event.preventDefault();
        setIsOver(false);
        if (takes(event)) onDrop(event.dataTransfer);
      }}
    >
      <div className="flex min-h-10 flex-wrap items-center gap-2 border-b border-border px-3 py-1">
        <h3 className="text-sm font-semibold">{title}</h3>
        {head}
      </div>
      <div className="flex flex-wrap items-center gap-1 border-b border-border px-3 py-1">{actions}</div>
      <div className="min-h-0 flex-1 overflow-y-auto">{children}</div>
    </section>
  );
}
