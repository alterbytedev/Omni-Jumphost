"use client";

import { useState } from "react";
import { Pencil, Plug, SlidersHorizontal, Trash2, Users } from "lucide-react";
import { DataTable, Status, type DataTableColumn } from "@/components/ui";
import { Button } from "@/components/ui/button";
import { ButtonLink } from "@/components/ui/button-link";
import { Link } from "@/components/ui/link";
import type { HostInfo } from "@/lib/types";
import { PROTOCOL_NAMES, type HostProtocol } from "@/lib/validation/host";
import { AccessPanel } from "../access/AccessPanel";
import { HostForms } from "./HostForms";
import { HostSettings } from "./HostSettings";
import { PROTOCOL_ICONS } from "./protocol-icons";
import { connectSession, useSessions } from "./session-store";

const address = (id: string) => `/dashboard/hosts?host=${id}`;

/** The name is the way to the host. */
function Name({ host: { id, label, type, oldAlgorithms, running } }: { host: HostInfo }) {
  const Icon = PROTOCOL_ICONS[type as HostProtocol];
  const isLive = useSessions().get(id)?.state === "connected";
  return (
    <span className="flex items-center gap-2">
      <Icon className="size-3.5 shrink-0 text-muted-foreground" aria-hidden="true" />
      <Link href={address(id)} onClick={() => connectSession(id)} className="truncate font-medium text-primary hover:underline">{label}</Link>
      {isLive && <Status tone="success">Connected</Status>}
      {running && <Status tone="success">Public browser on</Status>}
      {oldAlgorithms && <Status tone="warning">Old algorithms</Status>}
    </span>
  );
}

const columns: DataTableColumn<HostInfo>[] = [
  { key: "label", header: "Name", mobile: "title", className: "w-full", sortValue: ({ label }) => label, cell: (host) => <Name host={host} /> },
  { key: "folder", header: "Folder", mobile: "subtitle", sortValue: ({ folder }) => folder, cell: ({ folder }) => folder || "—" },
  { key: "type", header: "Protocol", sortValue: ({ type }) => type, cell: ({ type }) => PROTOCOL_NAMES[type as HostProtocol] },
];

/** Every host in one table, to find, connect and manage them. */
export function HostGrid({ hosts, canManage, canGrant }: { hosts: HostInfo[]; canManage: boolean; canGrant: boolean }) {
  const [accessOf, setAccessOf] = useState<HostInfo>();
  const [settingsOf, setSettingsOf] = useState<HostInfo>();
  const [change, setChange] = useState<HostInfo>();
  const [remove, setRemove] = useState<HostInfo>();
  const options = (values: string[], name = (value: string) => value) => [...new Set(values.filter(Boolean))].sort().map((value) => ({ value, label: name(value) }));

  return (
    <div className="space-y-3">
      <DataTable
        columns={columns}
        data={hosts}
        getRowId={({ id }) => id}
        searchText={({ label, folder }) => `${label} ${folder}`}
        searchPlaceholder="Search name or folder"
        filters={[
          { key: "type", label: "Protocol", options: options(hosts.map(({ type }) => type), (type) => PROTOCOL_NAMES[type as HostProtocol]), value: ({ type }) => type },
          { key: "folder", label: "Folder", options: options(hosts.map(({ folder }) => folder)), value: ({ folder }) => folder },
        ]}
        pageSize={50}
        actions={(host) => (
          <>
            <ButtonLink href={address(host.id)} onClick={() => connectSession(host.id)} variant="outline" size="xs" aria-label={`Connect to ${host.label}`}><Plug />Connect</ButtonLink>
            {canGrant && <Button variant="ghost" size="icon-xs" aria-label={`Access to ${host.label}`} title="Access" onClick={() => setAccessOf(host)}><Users /></Button>}
            {canManage ? (
              <>
                <Button variant="ghost" size="icon-xs" aria-label={`Edit ${host.label}`} title="Edit" onClick={() => setChange(host)}><Pencil /></Button>
                <Button variant="ghost" size="icon-xs" className="text-destructive" aria-label={`Delete ${host.label}`} title="Delete" onClick={() => setRemove(host)}><Trash2 /></Button>
              </>
            ) : (
              <Button variant="ghost" size="icon-xs" aria-label={`Settings of ${host.label}`} title="Settings" onClick={() => setSettingsOf(host)}><SlidersHorizontal /></Button>
            )}
          </>
        )}
      />
      <AccessPanel target={accessOf && { hostId: accessOf.id }} name={accessOf?.label ?? ""} onClose={() => setAccessOf(undefined)} />
      <HostSettings host={settingsOf} onClose={() => setSettingsOf(undefined)} />
      <HostForms change={change} remove={remove} onClose={() => { setChange(undefined); setRemove(undefined); }} />
    </div>
  );
}
