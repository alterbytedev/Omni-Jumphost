"use client";

import { useState } from "react";
import { toast } from "sonner";
import { ChevronDown, ChevronRight, ChevronsDownUp, ChevronsUpDown, Download, Folder, FolderOpen, FolderPlus, MoreHorizontal, Plug, Plus, Search, Star, Upload } from "lucide-react";
import { useTimeZone } from "@/components/providers/time-zone-provider";
import { Badge, Button, Callout, ConfirmDialog, DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuTrigger, Form, FormField, Input, Modal, ModalActions, PasswordInput, Status, SubmitButton } from "@/components/ui";
import { ButtonLink } from "@/components/ui/button-link";
import { Link } from "@/components/ui/link";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { allFolders, folderName, folderRows, inFolder, markOf, type FolderMark } from "@/lib/host-folders";
import { addFolder, deleteFolder, renameFolder } from "@/lib/server/host-actions";
import type { HostInfo } from "@/lib/types";
import type { GrantTarget } from "@/lib/validation/grant";
import { PROTOCOL_NAMES, folderSchema, isBrowser, type HostProtocol } from "@/lib/validation/host";
import { cn, formatDateTime } from "@/lib/utils";
import { passwordConfirmSchema } from "@/lib/validation/user";
import { AccessPanel } from "../access/AccessPanel";
import { DisableBrowserDialog } from "./DisableBrowserDialog";
import { ColorDot, FOLDER_COLOR_CLASSES, FolderMarkDialog } from "./FolderMarks";
import { HostForms } from "./HostForms";
import { HostMenuItems, RowMenu, type HostActions } from "./HostMenu";
import { ImportCsvDialog } from "./ImportCsv";
import { HostSettings } from "./HostSettings";
import { PROTOCOL_ICONS } from "./protocol-icons";
import { useReach } from "./use-reach";
import { connectSession, openAnother, showInAddress, useSessions } from "./session-store";

const address = (id: string) => `/dashboard/hosts?host=${id}`;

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

/** A folder goes with all in it. With hosts in it, the password of the person says that they mean it. */
function DeleteFolderDialog({ path, hosts, folders, onClose }: { path?: string; hosts: number; folders: number; onClose: () => void }) {
  const inside = [hosts === 1 ? "1 host" : `${hosts} hosts`, ...(folders ? [folders === 1 ? "1 folder" : `${folders} folders`] : [])].join(" and ");
  if (path !== undefined && hosts === 0) {
    return (
      <ConfirmDialog
        open
        onOpenChange={(open) => { if (!open) onClose(); }}
        title="Delete folder"
        description={`Delete the folder ${path}${folders ? " and the empty folders in it" : ""}? Access given on it goes too.`}
        confirmLabel="Delete"
        variant="destructive"
        onConfirm={async () => {
          const result = await deleteFolder(path, new FormData());
          if (!result?.error) toast.success("Folder deleted");
          return result;
        }}
      />
    );
  }
  return (
    <Modal open={path !== undefined} onOpenChange={(open) => { if (!open) onClose(); }} title="Delete folder and all in it" size="sm">
      {path !== undefined && (
        <Form
          schema={passwordConfirmSchema}
          action={deleteFolder.bind(null, path)}
          onSuccess={() => {
            toast.success("Folder deleted");
            onClose();
          }}
          className="space-y-4"
        >
          <Callout variant="warning">The folder <strong>{path}</strong> holds {inside}. All of it is deleted, with the saved passwords and the access given on it. This cannot be undone.</Callout>
          <FormField name="password" label="Your password">
            <PasswordInput autoFocus autoComplete="current-password" />
          </FormField>
          <ModalActions>
            <Button variant="outline" onClick={onClose}>Cancel</Button>
            <SubmitButton variant="destructive">Delete all</SubmitButton>
          </ModalActions>
        </Form>
      )}
    </Modal>
  );
}

/** Space left of a row: one step for each folder that it is in. */
const indent = (depth: number) => ({ paddingLeft: `${depth * 1.25}rem` });

/** All hosts as one tree of folders. A search shows what matches, with the folders that it is in. */
export function HostExplorer({ hosts, addresses, lastUses, folders, marks = {}, canManage, canGrant }: { hosts: HostInfo[]; /** By id. Only given to who manages hosts. */ addresses?: Record<string, string>; lastUses?: Record<string, Date>; folders: string[]; marks?: Readonly<Record<string, FolderMark>>; canManage: boolean; canGrant: boolean }) {
  const [query, setQuery] = useState("");
  const [closed, setClosed] = useState<ReadonlySet<string>>(new Set());
  const [access, setAccess] = useState<{ target: GrantTarget; name: string }>();
  const [folderChange, setFolderChange] = useState<{ parent: string } | { path: string }>();
  const [doomed, setDoomed] = useState<string>();
  const [marking, setMarking] = useState<string>();
  const [settingsOf, setSettingsOf] = useState<HostInfo>();
  const [change, setChange] = useState<HostInfo | "new">();
  const [addIn, setAddIn] = useState("");
  const [remove, setRemove] = useState<HostInfo>();
  const [isImporting, setIsImporting] = useState(false);
  const [disable, setDisable] = useState<HostInfo>();
  const sessions = useSessions();
  const timeZone = useTimeZone();
  const up = useReach(hosts.some(({ type }) => !isBrowser(type)));

  const all = allFolders([...folders, ...hosts.map(({ folder }) => folder)]);
  const word = query.trim().toLowerCase();
  const rows = folderRows(all, hosts, word ? new Set<string>() : closed, word);
  const hostsIn = (path: string) => hosts.filter(({ folder }) => inFolder(folder, path)).length;

  const toggle = (path: string) =>
    setClosed((was) => {
      const next = new Set(was);
      if (!next.delete(path)) next.add(path);
      return next;
    });

  const actions: HostActions = {
    canManage,
    canGrant,
    another: (id) => showInAddress(openAnother(id)),
    access: ({ id, label }) => setAccess({ target: { hostId: id }, name: label }),
    disable: setDisable,
    settings: setSettingsOf,
    edit: setChange,
    remove: setRemove,
  };

  function addHostIn(folder: string) {
    setAddIn(folder);
    setChange("new");
  }

  return (
    <div className="space-y-2">
      <div className="flex flex-wrap items-center gap-2">
        <div className="relative min-w-0 flex-1 basis-56">
          <Search className="pointer-events-none absolute top-1/2 left-2 size-3.5 -translate-y-1/2 text-muted-foreground" aria-hidden="true" />
          <Input type="search" aria-label="Search hosts and folders" placeholder="Search hosts and folders" value={query} onChange={(event) => setQuery(event.target.value)} className="pl-7" />
        </div>
        {canManage && <Button variant="outline" onClick={() => setFolderChange({ parent: "" })}><FolderPlus />New folder</Button>}
        {/* What is needed now and then, in one place. */}
        {(canManage || all.length > 0) && (
          <DropdownMenu>
            <DropdownMenuTrigger render={<Button variant="outline" size="icon" aria-label="More for the list" title="More" />}>
              <MoreHorizontal />
            </DropdownMenuTrigger>
            <DropdownMenuContent align="end" className="w-auto min-w-44">
              {all.length > 0 && (
                <>
                  <DropdownMenuItem onClick={() => setClosed(new Set())}><ChevronsUpDown />Expand all</DropdownMenuItem>
                  <DropdownMenuItem onClick={() => setClosed(new Set(all))}><ChevronsDownUp />Collapse all</DropdownMenuItem>
                </>
              )}
              {canManage && <DropdownMenuItem onClick={() => setIsImporting(true)}><Upload />Import CSV</DropdownMenuItem>}
              {canManage && hosts.length > 0 && <DropdownMenuItem render={<a href="/api/hosts/export" download />}><Download />Export CSV</DropdownMenuItem>}
            </DropdownMenuContent>
          </DropdownMenu>
        )}
        {canManage && <Button onClick={() => addHostIn("")}><Plus />Add host</Button>}
      </div>

      {rows.length === 0 ? (
        <p className="rounded-md border border-dashed border-border p-6 text-center text-muted-foreground">{word ? "Nothing matches your search." : "No hosts yet. Add the first one."}</p>
      ) : (
        // On a phone the tree stays a tree: name and actions, and no type.
        <Table className="max-sm:block max-sm:[&_tbody]:block max-sm:[&_thead]:sr-only max-sm:[&_tr]:flex max-sm:[&_tr]:flex-wrap max-sm:[&_tr]:items-center max-sm:[&_td:last-child]:ml-auto">
          <TableHeader>
            <TableRow>
              <TableHead className="w-full">Name</TableHead>
              {addresses && <TableHead className="max-md:hidden">Address</TableHead>}
              <TableHead className="max-sm:hidden">Type</TableHead>
              <TableHead className="max-lg:hidden">Last opened</TableHead>
              <TableHead><span className="sr-only">Actions</span></TableHead>
            </TableRow>
          </TableHeader>
          <TableBody>
            {rows.map(({ depth, folder: path, host }) => {
              if (path !== undefined) {
                const count = hostsIn(path);
                const isOpen = Boolean(word) || !closed.has(path);
                const { color, isProduction } = markOf(path, marks);
                const tint = color ? FOLDER_COLOR_CLASSES[color].text : "text-primary";
                return (
                  <TableRow key={`folder ${path}`} className="bg-muted/40">
                    <TableCell>
                      <button type="button" aria-expanded={isOpen} onClick={() => toggle(path)} style={indent(depth)} className="inline-flex items-center gap-1.5 align-middle text-left font-semibold hover:underline">
                        {isOpen ? <ChevronDown className="size-3.5 shrink-0 text-muted-foreground" aria-hidden="true" /> : <ChevronRight className="size-3.5 shrink-0 text-muted-foreground" aria-hidden="true" />}
                        {isOpen ? <FolderOpen className={cn("size-4 shrink-0", tint)} aria-hidden="true" /> : <Folder className={cn("size-4 shrink-0", tint)} aria-hidden="true" />}
                        {folderName(path)}
                        <ColorDot color={color} />
                      </button>
                      {isProduction && <Badge variant="outline" className="ml-2 align-middle">Production</Badge>}
                    </TableCell>
                    {addresses && <TableCell className="max-md:hidden" />}
                    <TableCell className="whitespace-nowrap text-muted-foreground max-sm:hidden">{count === 1 ? "1 host" : `${count} hosts`}</TableCell>
                    <TableCell className="max-lg:hidden" />
                    <TableCell>
                      <div className="flex justify-end gap-1">
                        {(canManage || canGrant) && (
                          <RowMenu label={`More for the folder ${path}`}>
                            {canManage && <DropdownMenuItem onClick={() => addHostIn(path)}>Add host here</DropdownMenuItem>}
                            {canManage && <DropdownMenuItem onClick={() => setFolderChange({ parent: path })}>New folder inside</DropdownMenuItem>}
                            {canGrant && <DropdownMenuItem onClick={() => setAccess({ target: { folder: path }, name: path })}>Access</DropdownMenuItem>}
                            {canManage && <DropdownMenuItem onClick={() => setFolderChange({ path })}>Rename</DropdownMenuItem>}
                            {canManage && <DropdownMenuItem onClick={() => setMarking(path)}>Color and production</DropdownMenuItem>}
                            {canManage && <DropdownMenuItem variant="destructive" onClick={() => setDoomed(path)}>Delete with all in it</DropdownMenuItem>}
                          </RowMenu>
                        )}
                      </div>
                    </TableCell>
                  </TableRow>
                );
              }
              const Icon = PROTOCOL_ICONS[host.type as HostProtocol];
              const openedAt = lastUses ? lastUses[host.id] : host.lastOpenedAt;
              return (
                <TableRow key={host.id}>
                  <TableCell>
                    {/* Past the arrow of the folders, so the icons stand in one line. */}
                    <span className="flex flex-wrap items-center gap-2" style={indent(depth + 1)}>
                      <Icon className="size-4 shrink-0 text-muted-foreground" aria-hidden="true" />
                      <Link href={address(host.id)} onClick={() => connectSession(host.id)} className="truncate font-medium text-primary hover:underline">{host.label}</Link>
                      {host.isFavorite && <Star role="img" aria-label="Favorite" className="size-3.5 shrink-0 fill-current text-warning" />}
                      {Object.hasOwn(up, host.id) && (
                        <span role="img" aria-label={up[host.id] ? "Answers" : "Does not answer"} title={up[host.id] ? "The port of this host answers" : "The port of this host does not answer"} className={cn("size-2 shrink-0 rounded-full", up[host.id] ? "bg-success" : "bg-destructive")} />
                      )}
                      {sessions.get(host.id)?.state === "connected" && <Status tone="success">Connected</Status>}
                      {host.running && <Status tone="success">Public browser on</Status>}
                      {host.oldAlgorithms && <Status tone="warning">Old algorithms</Status>}
                    </span>
                  </TableCell>
                  {addresses && <TableCell className="max-w-56 truncate font-mono text-muted-foreground max-md:hidden" title={addresses[host.id]}>{addresses[host.id]}</TableCell>}
                  <TableCell className="whitespace-nowrap text-muted-foreground max-sm:hidden">{PROTOCOL_NAMES[host.type as HostProtocol]}</TableCell>
                  <TableCell className="whitespace-nowrap text-muted-foreground tabular-nums max-lg:hidden">{openedAt ? formatDateTime(openedAt, timeZone) : "Never"}</TableCell>
                  <TableCell>
                    <div className="flex justify-end gap-1">
                      <ButtonLink href={address(host.id)} onClick={() => connectSession(host.id)} variant="outline" size="xs" aria-label={`Connect to ${host.label}`}><Plug />Connect</ButtonLink>
                      <RowMenu label={`More for ${host.label}`}>
                        <HostMenuItems host={host} actions={actions} />
                      </RowMenu>
                    </div>
                  </TableCell>
                </TableRow>
              );
            })}
          </TableBody>
        </Table>
      )}

      <FolderMarkDialog path={marking} mark={marking ? marks[marking] : undefined} onClose={() => setMarking(undefined)} />
      <FolderDialog change={folderChange} onClose={() => setFolderChange(undefined)} />
      <DeleteFolderDialog
        path={doomed}
        hosts={doomed ? hostsIn(doomed) : 0}
        folders={doomed ? all.filter((path) => path !== doomed && inFolder(path, doomed)).length : 0}
        onClose={() => setDoomed(undefined)}
      />
      {canManage && <ImportCsvDialog open={isImporting} onClose={() => setIsImporting(false)} />}
      <AccessPanel target={access?.target} name={access?.name ?? ""} onClose={() => setAccess(undefined)} />
      <DisableBrowserDialog host={disable} onClose={() => setDisable(undefined)} />
      <HostSettings host={settingsOf} onClose={() => setSettingsOf(undefined)} />
      <HostForms change={change} remove={remove} folder={addIn} onClose={() => { setChange(undefined); setRemove(undefined); }} />
    </div>
  );
}
