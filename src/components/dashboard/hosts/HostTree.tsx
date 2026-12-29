"use client";

import { useState } from "react";
import { Folder, FolderOpen, Search, Server, SquareMinus, SquarePlus } from "lucide-react";
import { usePathname, useRouter, useSearchParams } from "next/navigation";
import { Button, ConfirmDialog, DropdownMenuItem, Input, Tree, type TreeNode } from "@/components/ui";
import type { HostInfo } from "@/lib/types";
import { HostSettings } from "./HostSettings";

const HOSTS_PATH = "/dashboard/hosts";
/** Apart from the ids of hosts, which have no slash. */
const folderId = (path: string) => `folder/${path}`;

/** Folders first, then hosts, both in the order of the settings. Works through each host once. */
function toTree(hosts: readonly HostInfo[]) {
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
  for (const { id, label, folder } of hosts) open(folder).push({ id, label, icon: Server });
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
export function HostTree({ hosts }: { hosts: readonly HostInfo[] }) {
  const router = useRouter();
  const pathname = usePathname();
  const params = useSearchParams();
  const current = pathname === HOSTS_PATH ? (params.get("host") ?? undefined) : undefined;
  const [query, setQuery] = useState("");
  /** Expand and Collapse start the tree again; `turn` makes that happen twice in a row too. */
  const [folders, setFolders] = useState({ areOpen: true, turn: 0 });
  const word = query.trim().toLowerCase();
  const { nodes, folderIds } = toTree(word ? hosts.filter(({ label, folder }) => `${folder}/${label}`.toLowerCase().includes(word)) : hosts);
  const [settingsOf, setSettingsOf] = useState<HostInfo>();
  const [waiting, setWaiting] = useState<string>();

  function connect(id: string) {
    // The same host again needs another address, or nothing happens.
    const again = id === current ? `&try=${Number(params.get("try") ?? 1) + 1}` : "";
    router.push(`${HOSTS_PATH}?host=${id}${again}`);
  }

  function choose(id: string) {
    // Another host takes the place of the session that runs, and unsaved work on it would be lost.
    if (document.querySelector("[data-session-open]")) setWaiting(id);
    else connect(id);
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
        </div>
      </div>
      {nodes.length === 0 && <p className="px-2 py-1.5 text-xs text-muted-foreground">Nothing matches your search.</p>}
      <Tree
        key={`${word} ${folders.turn}`}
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
              <DropdownMenuItem onClick={() => setSettingsOf(host)}>Settings</DropdownMenuItem>
            </>
          ) : null;
        }}
      />
      <ConfirmDialog
        open={waiting !== undefined}
        onOpenChange={(open) => { if (!open) setWaiting(undefined); }}
        title="End the open session?"
        description="This tab shows one host at a time. To keep both, right-click the host and choose Connect in a new tab."
        confirmLabel="End and connect"
        onConfirm={() => { if (waiting) connect(waiting); }}
      />
      <HostSettings host={settingsOf} onClose={() => setSettingsOf(undefined)} />
    </>
  );
}
