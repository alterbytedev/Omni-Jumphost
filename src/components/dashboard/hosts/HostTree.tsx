"use client";

import { useState } from "react";
import { Plus, Search } from "lucide-react";
import { usePathname, useRouter, useSearchParams } from "next/navigation";
import { Button, DropdownMenuItem, Input, Tree, type TreeNode } from "@/components/ui";
import type { HostInfo } from "@/lib/types";
import type { GrantTarget } from "@/lib/validation/grant";
import type { HostProtocol } from "@/lib/validation/host";
import { AccessPanel } from "../access/AccessPanel";
import { DisableBrowserDialog } from "./DisableBrowserDialog";
import { HostForms } from "./HostForms";
import { HostSettings } from "./HostSettings";
import { PROTOCOL_ICONS } from "./protocol-icons";
import { connectSession, hostOf, openAnother, openWindow, showInAddress, useSessions } from "./session-store";

const HOSTS_PATH = "/dashboard/hosts";
/** Apart from the ids of hosts, which have no slash. */
const folderId = (path: string) => `folder/${path}`;

/** Folders first, then hosts, both in the order of the settings. Works through each host once. */
function toTree(hosts: readonly HostInfo[], empty: readonly string[], isLive: (id: string) => boolean) {
  const top: TreeNode[] = [];
  const folders = new Map<string, TreeNode[]>([["", top]]);
  const open = (path: string): TreeNode[] => {
    const found = folders.get(path);
    if (found) return found;
    const cut = path.lastIndexOf("/");
    const children: TreeNode[] = [];
    folders.set(path, children);
    const parent = open(cut === -1 ? "" : path.slice(0, cut));
    // Before the hosts that are there already.
    const firstHost = parent.findIndex((node) => !node.children);
    parent.splice(firstHost === -1 ? parent.length : firstHost, 0, { id: folderId(path), label: path.slice(cut + 1), children });
    return children;
  };
  for (const path of empty) open(path);
  for (const { id, label, folder, type, running } of hosts) {
    const end = running ? (
      <span role="img" aria-label="Public browser on" title="Public browser on" className="block size-2 rounded-full bg-primary" />
    ) : isLive(id) ? <span aria-hidden="true" title="Connected" className="block size-2 rounded-full bg-success" /> : undefined;
    open(folder).push({ id, label, icon: PROTOCOL_ICONS[type as HostProtocol], end });
  }
  // Beside folders, a host without one would look as if it were in the last: they get a group of their own.
  const loose = top.filter((node) => !node.children);
  const isGrouped = loose.length > 0 && loose.length < top.length;
  if (isGrouped) top.splice(top.length - loose.length, loose.length, { id: folderId(""), label: "No folder", children: loose });
  // Children were made before their number was known.
  const count = (nodes: TreeNode[]): number =>
    nodes.reduce((sum, node) => {
      if (!node.children) return sum + 1;
      const inside = count(node.children);
      node.end = inside;
      return sum + inside;
    }, 0);
  count(top);
  const paths = [...folders.keys()].filter(Boolean);
  return { nodes: top, folderIds: (isGrouped ? [...paths, ""] : paths).map(folderId) };
}

/** The hosts in the sidebar. A click opens a session; a right-click has the rest. */
export function HostTree({ hosts, folders = [], canManage, canGrant }: { hosts: readonly HostInfo[]; folders?: readonly string[]; canManage: boolean; canGrant: boolean }) {
  const [access, setAccess] = useState<{ target: GrantTarget; name: string }>();
  const router = useRouter();
  const pathname = usePathname();
  const params = useSearchParams();
  const wanted = pathname === HOSTS_PATH ? params.get("host") : null;
  const current = wanted ? hostOf(wanted) : undefined;
  const [query, setQuery] = useState("");
  const word = query.trim().toLowerCase();
  const sessions = useSessions();
  const shown = word ? hosts.filter(({ label, folder }) => `${folder}/${label}`.toLowerCase().includes(word)) : hosts;
  const live = new Set([...sessions].filter(([, { state }]) => state === "connected").map(([tab]) => hostOf(tab)));
  const { nodes, folderIds } = toTree(shown, word ? [] : folders, (id) => live.has(id));
  const [settingsOf, setSettingsOf] = useState<HostInfo>();
  const [change, setChange] = useState<HostInfo | "new">();
  const [remove, setRemove] = useState<HostInfo>();
  const [disable, setDisable] = useState<HostInfo>();

  function choose(id: string) {
    connectSession(id);
    if (pathname === HOSTS_PATH) showInAddress(id);
    else router.push(`${HOSTS_PATH}?host=${id}`);
  }

  function another(id: string) {
    const tab = openAnother(id);
    if (pathname === HOSTS_PATH) showInAddress(tab);
    else router.push(`${HOSTS_PATH}?host=${tab}`);
  }

  return (
    <>
      <div className="flex items-center gap-1 py-1.5">
        <div className="relative flex-1">
          <Search className="pointer-events-none absolute top-1/2 left-2 size-3.5 -translate-y-1/2 text-muted-foreground" aria-hidden="true" />
          <Input type="search" aria-label="Filter hosts" placeholder="Filter hosts" value={query} onChange={(event) => setQuery(event.target.value)} className="pl-7" />
        </div>
        {canManage && <Button variant="outline" size="icon-sm" aria-label="Add" title="Add host" onClick={() => setChange("new")}><Plus /></Button>}
      </div>
      {nodes.length === 0 && <p className="px-2 py-1.5 text-xs text-muted-foreground">{word ? "Nothing matches your search." : "No hosts yet."}</p>}
      <Tree
        // A folder that is new would be closed, and the host in it seem lost: the tree starts again.
        key={`${word} ${folderIds.join()}`}
        label="Hosts"
        nodes={nodes}
        selectedId={current}
        onSelect={choose}
        defaultOpen={folderIds}
        isCompact
        isBranchToggle
        renderMenu={(id) => {
          if (id.startsWith(folderId(""))) {
            const folder = id.slice(folderId("").length);
            // "No folder" is no folder to give access to.
            return canGrant && folder ? <DropdownMenuItem onClick={() => setAccess({ target: { folder }, name: folder })}>Access</DropdownMenuItem> : null;
          }
          const host = hosts.find((one) => one.id === id);
          return host ? (
            <>
              <DropdownMenuItem onClick={() => choose(id)}>Connect</DropdownMenuItem>
              {host.type === "browser-private" && <DropdownMenuItem onClick={() => another(id)}>Open another</DropdownMenuItem>}
              <DropdownMenuItem onClick={() => openWindow(id)}>Connect in a new window</DropdownMenuItem>
              {canGrant && <DropdownMenuItem onClick={() => setAccess({ target: { hostId: id }, name: host.label })}>Access</DropdownMenuItem>}
              {host.running?.canDisable && <DropdownMenuItem variant="destructive" onClick={() => setDisable(host)}>Disable public browser</DropdownMenuItem>}
              {canManage ? (
                <>
                  <DropdownMenuItem onClick={() => setChange(host)}>Edit</DropdownMenuItem>
                  <DropdownMenuItem variant="destructive" onClick={() => setRemove(host)}>Delete</DropdownMenuItem>
                </>
              ) : (
                <DropdownMenuItem onClick={() => setSettingsOf(host)}>Settings</DropdownMenuItem>
              )}
            </>
          ) : null;
        }}
      />
      <AccessPanel target={access?.target} name={access?.name ?? ""} onClose={() => setAccess(undefined)} />
      <DisableBrowserDialog host={disable} onClose={() => setDisable(undefined)} />
      <HostSettings host={settingsOf} onClose={() => setSettingsOf(undefined)} />
      {canManage && <HostForms change={change} remove={remove} onClose={() => { setChange(undefined); setRemove(undefined); }} />}
    </>
  );
}
