"use client";

import { useState } from "react";
import { Folder, Server } from "lucide-react";
import { usePathname, useRouter, useSearchParams } from "next/navigation";
import { ConfirmDialog, DescriptionList, DropdownMenuItem, Modal, Tree, type TreeNode } from "@/components/ui";
import type { HostInfo } from "@/lib/types";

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
    parent.splice(firstHost === -1 ? parent.length : firstHost, 0, { id: folderId(path), label: path.slice(cut + 1), icon: Folder, children });
    return children;
  };
  for (const { id, label, folder } of hosts) open(folder).push({ id, label, icon: Server });
  return { nodes: top, folderIds: [...folders.keys()].filter(Boolean).map(folderId) };
}

/** The hosts in the sidebar. A click opens a session; a right-click has the rest. */
export function HostTree({ hosts }: { hosts: readonly HostInfo[] }) {
  const router = useRouter();
  const pathname = usePathname();
  const params = useSearchParams();
  const current = pathname === HOSTS_PATH ? (params.get("host") ?? undefined) : undefined;
  const { nodes, folderIds } = toTree(hosts);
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
      <Tree
        label="Hosts"
        nodes={nodes}
        selectedId={current}
        onSelect={choose}
        defaultOpen={folderIds}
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
      <Modal
        open={settingsOf !== undefined}
        onOpenChange={(open) => { if (!open) setSettingsOf(undefined); }}
        title={settingsOf?.label ?? "Settings"}
        description="In this test version, change them in services/gateway/.env."
      >
        {settingsOf && (
          <DescriptionList
            items={[
              { label: "Folder", value: settingsOf.folder || "None" },
              { label: "Protocol", value: settingsOf.type.toUpperCase() },
              { label: "Old algorithms", value: settingsOf.oldAlgorithms ? "Allowed" : "Not allowed" },
            ]}
          />
        )}
      </Modal>
    </>
  );
}
