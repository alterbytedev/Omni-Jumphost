"use client";

import { useState } from "react";
import { useSearchParams } from "next/navigation";
import { toast } from "sonner";
import { ChevronRight, Folder, FolderPlus, KeyRound, Pencil, Plug, Plus, Search, SlidersHorizontal, Trash2, Users, Upload } from "lucide-react";
import { Button, ConfirmDialog, Form, FormField, Input, Modal, ModalActions, Status, SubmitButton } from "@/components/ui";
import { ButtonLink } from "@/components/ui/button-link";
import { Link } from "@/components/ui/link";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { allFolders, folderName, inFolder, parentFolder } from "@/lib/host-folders";
import { addFolder, deleteFolder, renameFolder } from "@/lib/server/host-actions";
import type { HostInfo, SshKeyInfo } from "@/lib/types";
import type { GrantTarget } from "@/lib/validation/grant";
import { PROTOCOL_NAMES, folderSchema, type HostProtocol } from "@/lib/validation/host";
import { AccessPanel } from "../access/AccessPanel";
import { HostForms } from "./HostForms";
import { ImportCsvDialog } from "./ImportCsv";
import { HostSettings } from "./HostSettings";
import { PROTOCOL_ICONS } from "./protocol-icons";
import { connectSession, useSessions } from "./session-store";
import { SshKeysDialog } from "./SshKeys";

const address = (id: string) => `/dashboard/hosts?host=${id}`;

/** The folder on show is in the address, so Back goes up again. Without the server: all is here already. */
const openFolder = (path: string) => window.history.pushState(null, "", path ? `/dashboard/hosts?folder=${encodeURIComponent(path)}` : "/dashboard/hosts");

/** Makes a folder in `parent`, or gives `path` another name. */
function FolderDialog({ change, onClose }: { change?: { parent: string } | { path: string }; onClose: () => void }) {
  const isNew = change !== undefined && "parent" in change;
  return (
    <Modal open={change !== undefined} onOpenChange={(open) => { if (!open) onClose(); }} title={isNew ? "New folder" : "Rename folder"} size="sm">
      {change && (
        <Form
          schema={folderSchema}
          action={"parent" in change ? addFolder.bind(null, change.parent) : renameFolder.bind(null, change.path)}
          onSuccess={() => {
            toast.success(isNew ? "Folder made" : "Folder renamed");
            // The one on show has another path now.
            if ("path" in change && new URLSearchParams(window.location.search).has("folder")) openFolder("");
            onClose();
          }}
          className="space-y-4"
        >
          <FormField name="name" label="Name">
            <Input autoFocus autoComplete="off" defaultValue={"path" in change ? folderName(change.path) : ""} />
          </FormField>
          <ModalActions>
            <Button variant="outline" onClick={onClose}>Cancel</Button>
            <SubmitButton>{isNew ? "Make folder" : "Save"}</SubmitButton>
          </ModalActions>
        </Form>
      )}
    </Modal>
  );
}

/** The hosts like files: folders first, then the hosts of the folder on show. A search looks through all of them. */
export function HostExplorer({ hosts, folders, sshKeys, canManage, canGrant }: { hosts: HostInfo[]; folders: string[]; sshKeys: SshKeyInfo[]; canManage: boolean; canGrant: boolean }) {
  const [query, setQuery] = useState("");
  const [access, setAccess] = useState<{ target: GrantTarget; name: string }>();
  const [folderChange, setFolderChange] = useState<{ parent: string } | { path: string }>();
  const [emptied, setEmptied] = useState<string>();
  const [settingsOf, setSettingsOf] = useState<HostInfo>();
  const [change, setChange] = useState<HostInfo | "new">();
  const [remove, setRemove] = useState<HostInfo>();
  const [isKeysOpen, setIsKeysOpen] = useState(false);
  const [isImporting, setIsImporting] = useState(false);
  const sessions = useSessions();

  const all = allFolders([...folders, ...hosts.map(({ folder }) => folder)]);
  const wanted = useSearchParams().get("folder") ?? "";
  const current = all.includes(wanted) ? wanted : "";
  const word = query.trim().toLowerCase();
  const shownFolders = all.filter((path) => (word ? folderName(path).toLowerCase().includes(word) : parentFolder(path) === current));
  const shownHosts = hosts.filter((host) => (word ? host.label.toLowerCase().includes(word) : host.folder === current));
  const steps = current ? current.split("/").map((name, at, names) => ({ name, path: names.slice(0, at + 1).join("/") })) : [];

  return (
    <div className="space-y-2">
      <div className="flex flex-wrap items-center gap-2">
        <nav aria-label="Folder" className="min-w-0 flex-1 basis-48">
          <ol className="flex flex-wrap items-center gap-1">
            <li><Button variant="ghost" size="xs" aria-current={current ? undefined : "page"} onClick={() => openFolder("")}>All Hosts</Button></li>
            {steps.map(({ name, path }) => (
              <li key={path} className="flex items-center gap-1">
                <ChevronRight className="size-3.5 text-muted-foreground" aria-hidden="true" />
                <Button variant="ghost" size="xs" aria-current={path === current ? "page" : undefined} onClick={() => openFolder(path)}>{name}</Button>
              </li>
            ))}
          </ol>
        </nav>
        <div className="relative basis-56">
          <Search className="pointer-events-none absolute top-1/2 left-2 size-3.5 -translate-y-1/2 text-muted-foreground" aria-hidden="true" />
          <Input type="search" aria-label="Search all folders" placeholder="Search all folders" value={query} onChange={(event) => setQuery(event.target.value)} className="pl-7" />
        </div>
        {canManage && (
          <>
            <Button variant="outline" onClick={() => setIsKeysOpen(true)}><KeyRound />SSH keys</Button>
            <Button variant="outline" onClick={() => setIsImporting(true)}><Upload />Import CSV</Button>
            <Button variant="outline" onClick={() => setFolderChange({ parent: current })}><FolderPlus />New folder</Button>
            <Button onClick={() => setChange("new")}><Plus />Add host</Button>
          </>
        )}
      </div>

      {shownFolders.length + shownHosts.length === 0 ? (
        <p className="rounded-md border border-dashed border-border p-6 text-center text-muted-foreground">{word ? "Nothing matches your search." : current ? "This folder is empty." : "No hosts yet. Add the first one."}</p>
      ) : (
        <Table stacked>
          <TableHeader>
            <TableRow>
              <TableHead className="w-full">Name</TableHead>
              <TableHead>Type</TableHead>
              <TableHead><span className="sr-only">Actions</span></TableHead>
            </TableRow>
          </TableHeader>
          <TableBody>
            {shownFolders.map((path) => {
              const count = hosts.filter(({ folder }) => inFolder(folder, path)).length;
              const isEmpty = count === 0 && !all.some((other) => other.startsWith(`${path}/`));
              return (
                <TableRow key={`folder ${path}`}>
                  <TableCell label="Name">
                    <button type="button" onClick={() => { setQuery(""); openFolder(path); }} className="flex items-center gap-2 text-left font-medium hover:underline">
                      <Folder className="size-4 shrink-0 text-primary" aria-hidden="true" />
                      {word ? path.replaceAll("/", " / ") : folderName(path)}
                    </button>
                  </TableCell>
                  <TableCell label="Type" className="whitespace-nowrap text-muted-foreground">{count === 1 ? "1 host" : `${count} hosts`}</TableCell>
                  <TableCell label="Actions">
                    <div className="flex justify-end gap-1">
                      {canGrant && <Button variant="ghost" size="icon-xs" aria-label={`Access to the folder ${path}`} title="Access" onClick={() => setAccess({ target: { folder: path }, name: path })}><Users /></Button>}
                      {canManage && <Button variant="ghost" size="icon-xs" aria-label={`Rename the folder ${path}`} title="Rename" onClick={() => setFolderChange({ path })}><Pencil /></Button>}
                      {canManage && <Button variant="ghost" size="icon-xs" className="text-destructive" aria-label={`Delete the folder ${path}`} title={isEmpty ? "Delete" : "Empty it before you delete it"} disabled={!isEmpty} onClick={() => setEmptied(path)}><Trash2 /></Button>}
                    </div>
                  </TableCell>
                </TableRow>
              );
            })}
            {shownHosts.map((host) => {
              const Icon = PROTOCOL_ICONS[host.type as HostProtocol];
              return (
                <TableRow key={host.id}>
                  <TableCell label="Name">
                    <span className="flex flex-wrap items-center gap-2">
                      <Icon className="size-4 shrink-0 text-muted-foreground" aria-hidden="true" />
                      <Link href={address(host.id)} onClick={() => connectSession(host.id)} className="truncate font-medium text-primary hover:underline">{host.label}</Link>
                      {word && host.folder && <span className="text-xs text-muted-foreground">{host.folder.replaceAll("/", " / ")}</span>}
                      {sessions.get(host.id)?.state === "connected" && <Status tone="success">Connected</Status>}
                      {host.running && <Status tone="success">Public browser on</Status>}
                      {host.oldAlgorithms && <Status tone="warning">Old algorithms</Status>}
                    </span>
                  </TableCell>
                  <TableCell label="Type" className="whitespace-nowrap text-muted-foreground">{PROTOCOL_NAMES[host.type as HostProtocol]}</TableCell>
                  <TableCell label="Actions">
                    <div className="flex justify-end gap-1">
                      <ButtonLink href={address(host.id)} onClick={() => connectSession(host.id)} variant="outline" size="xs" aria-label={`Connect to ${host.label}`}><Plug />Connect</ButtonLink>
                      {canGrant && <Button variant="ghost" size="icon-xs" aria-label={`Access to ${host.label}`} title="Access" onClick={() => setAccess({ target: { hostId: host.id }, name: host.label })}><Users /></Button>}
                      {canManage ? (
                        <>
                          <Button variant="ghost" size="icon-xs" aria-label={`Edit ${host.label}`} title="Edit" onClick={() => setChange(host)}><Pencil /></Button>
                          <Button variant="ghost" size="icon-xs" className="text-destructive" aria-label={`Delete ${host.label}`} title="Delete" onClick={() => setRemove(host)}><Trash2 /></Button>
                        </>
                      ) : (
                        <Button variant="ghost" size="icon-xs" aria-label={`Settings of ${host.label}`} title="Settings" onClick={() => setSettingsOf(host)}><SlidersHorizontal /></Button>
                      )}
                    </div>
                  </TableCell>
                </TableRow>
              );
            })}
          </TableBody>
        </Table>
      )}

      <FolderDialog change={folderChange} onClose={() => setFolderChange(undefined)} />
      <ConfirmDialog
        open={emptied !== undefined}
        onOpenChange={(open) => { if (!open) setEmptied(undefined); }}
        title="Delete folder"
        description={`Delete the empty folder ${emptied ?? ""}? Access given on it goes too.`}
        confirmLabel="Delete"
        variant="destructive"
        onConfirm={async () => {
          if (!emptied) return;
          const result = await deleteFolder(emptied);
          if (!result?.error) toast.success("Folder deleted");
          return result;
        }}
      />
      {canManage && <SshKeysDialog keys={sshKeys} open={isKeysOpen} onClose={() => setIsKeysOpen(false)} />}
      {canManage && <ImportCsvDialog open={isImporting} onClose={() => setIsImporting(false)} />}
      <AccessPanel target={access?.target} name={access?.name ?? ""} onClose={() => setAccess(undefined)} />
      <HostSettings host={settingsOf} onClose={() => setSettingsOf(undefined)} />
      <HostForms change={change} remove={remove} folder={current} onClose={() => { setChange(undefined); setRemove(undefined); }} />
    </div>
  );
}
