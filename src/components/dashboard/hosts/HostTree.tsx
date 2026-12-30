"use client";

import { useState } from "react";
import { Folder, FolderOpen, Plus, Search, Server, SquareMinus, SquarePlus } from "lucide-react";
import { usePathname, useRouter, useSearchParams } from "next/navigation";
import { Button, DropdownMenuItem, Input, Tree, type TreeNode } from "@/components/ui";
import type { HostInfo } from "@/lib/types";
import { HostForms } from "./HostForms";
import { HostSettings } from "./HostSettings";
import { connectSession, showInAddress, useSessions } from "./session-store";

const HOSTS_PATH = "/dashboard/hosts";
/** Apart from the ids of hosts, which have no slash. */
const folderId = (path: string) => `folder/${path}`;

/** Folders first, then hosts, both in the order of the settings. Works through each host once. */
function toTree(hosts: readonly HostInfo[], isLive: (id: string) => boolean) {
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
    parent.splice(firstHost === -1 ? parent.length : firstHost, 0, { id: folderId(path), label: path.slice(cut + 1), icon: Folder, openIcon: FolderOpen, children });
    return children;
  };
  for (const { id, label, folder } of hosts) {
    const end = isLive(id) ? <span aria-hidden="true" title="Connected" className="block size-2 rounded-full bg-success" /> : undefined;
    open(folder).push({ id, label, icon: Server, end });
  }
  // Children were made before their number was known.
  const count = (nodes: TreeNode[]): number =>
    nodes.reduce((sum, node) => {
      if (!node.children) return sum + 1;
      const inside = count(node.children);
      node.end = `(${inside})`;
      return sum + inside;
    }, 0);
  count(top);
  return { nodes: top, folderIds: [...folders.keys()].filter(Boolean).map(folderId) };
}

/** The hosts in the sidebar. A click opens a session; a right-click has the rest. */
export function HostTree({ hosts, canManage }: { hosts: readonly HostInfo[]; canManage: boolean }) {
  const router = useRouter();
  const pathname = usePathname();
  const params = useSearchParams();
  const current = pathname === HOSTS_PATH ? (params.get("host") ?? undefined) : undefined;
  const [query, setQuery] = useState("");
  /** Expand and Collapse start the tree again; `turn` makes that happen twice in a row too. */
  const [folders, setFolders] = useState({ areOpen: true, turn: 0 });
  const word = query.trim().toLowerCase();
  const sessions = useSessions();
  const shown = word ? hosts.filter(({ label, folder }) => `${folder}/${label}`.toLowerCase().includes(word)) : hosts;
  const { nodes, folderIds } = toTree(shown, (id) => sessions.get(id)?.state === "connected");
  const [settingsOf, setSettingsOf] = useState<HostInfo>();
  const [change, setChange] = useState<HostInfo | "new">();
  const [remove, setRemove] = useState<HostInfo>();

  function choose(id: string) {
    connectSession(id);
    if (pathname === HOSTS_PATH) showInAddress(id);
    else router.push(`${HOSTS_PATH}?host=${id}`);
  }

  return (
    <>
      <div className="space-y-1 border-b border-border pt-1.5 pb-1.5">
        <div className="relative">
          <Search className="pointer-events-none absolute top-1/2 left-2 size-3.5 -translate-y-1/2 text-muted-foreground" aria-hidden="true" />
          <Input type="search" aria-label="Filter hosts" placeholder="Filter hosts" value={query} onChange={(event) => setQuery(event.target.value)} className="pl-7" />
        </div>
        <div className="flex">
          <Button variant="ghost" size="xs" className="uppercase" onClick={() => setFolders({ areOpen: true, turn: folders.turn + 1 })}><SquarePlus />Expand</Button>
          <Button variant="ghost" size="xs" className="uppercase" onClick={() => setFolders({ areOpen: false, turn: folders.turn + 1 })}><SquareMinus />Collapse</Button>
          {canManage && <Button variant="ghost" size="xs" className="ml-auto uppercase" onClick={() => setChange("new")}><Plus />Add</Button>}
        </div>
      </div>
      {nodes.length === 0 && <p className="px-2 py-1.5 text-xs text-muted-foreground">{word ? "Nothing matches your search." : "No hosts yet."}</p>}
      <Tree
        // A folder that is new would be closed, and the host in it seem lost: the tree starts again.
        key={`${word} ${folders.turn} ${folderIds.join()}`}
        label="Hosts"
        nodes={nodes}
        selectedId={current}
        onSelect={choose}
        defaultOpen={word || folders.areOpen ? folderIds : []}
        isCompact
        isBranchToggle
        renderMenu={(id) => {
          const host = hosts.find((one) => one.id === id);
          return host ? (
            <>
              <DropdownMenuItem onClick={() => choose(id)}>Connect</DropdownMenuItem>
              <DropdownMenuItem onClick={() => window.open(`${HOSTS_PATH}?host=${id}`, "_blank", "noopener")}>Connect in a new tab</DropdownMenuItem>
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
      <HostSettings host={settingsOf} onClose={() => setSettingsOf(undefined)} />
      {canManage && <HostForms change={change} remove={remove} onClose={() => { setChange(undefined); setRemove(undefined); }} />}
    </>
  );
}
