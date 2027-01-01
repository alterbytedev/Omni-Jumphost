"use client";

import { MoreHorizontal } from "lucide-react";
import { toast } from "sonner";
import { Button, DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuTrigger } from "@/components/ui";
import { setFavorite } from "@/lib/server/host-actions";
import type { HostInfo } from "@/lib/types";
import { openWindow } from "./session-store";

export type HostActions = {
  canManage: boolean;
  canGrant: boolean;
  /** Another tab of a private browser. */
  another: (id: string) => void;
  access: (host: HostInfo) => void;
  disable: (host: HostInfo) => void;
  settings: (host: HostInfo) => void;
  edit: (host: HostInfo) => void;
  remove: (host: HostInfo) => void;
};

async function toggleFavorite({ id, isFavorite }: HostInfo) {
  const result = await setFavorite(id, !isFavorite);
  if (result?.error) toast.error(result.error);
}

/** What can be done with a host besides connecting: the same in the sidebar and on All Hosts. */
export function HostMenuItems({ host, actions }: { host: HostInfo; actions: HostActions }) {
  const { canManage, canGrant, another, access, disable, settings, edit, remove } = actions;
  return (
    <>
      {host.type === "browser-private" && <DropdownMenuItem onClick={() => another(host.id)}>Open another</DropdownMenuItem>}
      <DropdownMenuItem onClick={() => openWindow(host.id)}>Connect in a new window</DropdownMenuItem>
      <DropdownMenuItem onClick={() => void toggleFavorite(host)}>{host.isFavorite ? "Remove from favorites" : "Add to favorites"}</DropdownMenuItem>
      {canGrant && <DropdownMenuItem onClick={() => access(host)}>Access</DropdownMenuItem>}
      {host.running?.canDisable && <DropdownMenuItem variant="destructive" onClick={() => disable(host)}>Disable public browser</DropdownMenuItem>}
      {canManage ? (
        <>
          <DropdownMenuItem onClick={() => edit(host)}>Edit</DropdownMenuItem>
          <DropdownMenuItem variant="destructive" onClick={() => remove(host)}>Delete</DropdownMenuItem>
        </>
      ) : (
        <DropdownMenuItem onClick={() => settings(host)}>Settings</DropdownMenuItem>
      )}
    </>
  );
}

/** The "⋯" of a row. `label` says of which row, for who does not see it. */
export function RowMenu({ label, children }: { label: string; children: React.ReactNode }) {
  return (
    <DropdownMenu>
      <DropdownMenuTrigger render={<Button variant="ghost" size="icon-xs" aria-label={label} title="More" />}>
        <MoreHorizontal />
      </DropdownMenuTrigger>
      <DropdownMenuContent align="end" className="w-auto min-w-44">{children}</DropdownMenuContent>
    </DropdownMenu>
  );
}
