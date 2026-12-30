"use client";

import { useState } from "react";
import { DataTable, Status, type DataTableColumn } from "@/components/ui";
import { Button } from "@/components/ui/button";
import { ButtonLink } from "@/components/ui/button-link";
import type { HostInfo } from "@/lib/types";
import { FactStrip } from "./FactStrip";
import { HostForms } from "./HostForms";
import { HostSettings } from "./HostSettings";
import { connectSession } from "./session-store";

const columns: DataTableColumn<HostInfo>[] = [
  { key: "label", header: "Name", mobile: "title", className: "w-full", sortValue: ({ label }) => label, cell: ({ label }) => label },
  { key: "folder", header: "Folder", mobile: "subtitle", sortValue: ({ folder }) => folder, cell: ({ folder }) => folder },
  { key: "type", header: "Protocol", sortValue: ({ type }) => type, cell: ({ type }) => type.toUpperCase() },
  {
    key: "old",
    header: "Old algorithms",
    sortValue: ({ oldAlgorithms }) => Number(oldAlgorithms),
    cell: ({ type, oldAlgorithms }) => type !== "ssh" ? "—" : <Status tone={oldAlgorithms ? "warning" : "success"}>{oldAlgorithms ? "Allowed" : "Not allowed"}</Status>,
  },
];

/** Every host in one table, for the page without a session. */
export function HostGrid({ hosts, canManage }: { hosts: HostInfo[]; canManage: boolean }) {
  const [settingsOf, setSettingsOf] = useState<HostInfo>();
  const [change, setChange] = useState<HostInfo>();
  const [remove, setRemove] = useState<HostInfo>();
  const folders = [...new Set(hosts.map(({ folder }) => folder).filter(Boolean))].sort();

  return (
    <div className="space-y-3">
      <FactStrip
        facts={[
          { label: "Hosts", value: hosts.length },
          { label: "Folders", value: folders.length },
          { label: "Old algorithms allowed", value: hosts.filter(({ oldAlgorithms }) => oldAlgorithms).length },
        ]}
      />
      <DataTable
        columns={columns}
        data={hosts}
        getRowId={({ id }) => id}
        searchText={({ label, folder }) => `${label} ${folder}`}
        searchPlaceholder="Filter rows"
        filters={[{ key: "folder", label: "Folder", options: folders.map((folder) => ({ value: folder, label: folder })), value: ({ folder }) => folder }]}
        pageSize={50}
        actions={(host) => (
          <>
            <ButtonLink href={`/dashboard/hosts?host=${host.id}`} onClick={() => connectSession(host.id)} variant="link" size="xs" aria-label={`Connect to ${host.label}`}>Connect</ButtonLink>
            {canManage ? (
              <>
                <Button variant="link" size="xs" aria-label={`Edit ${host.label}`} onClick={() => setChange(host)}>Edit</Button>
                <Button variant="link" size="xs" className="text-destructive" aria-label={`Delete ${host.label}`} onClick={() => setRemove(host)}>Delete</Button>
              </>
            ) : (
              <Button variant="link" size="xs" aria-label={`Settings of ${host.label}`} onClick={() => setSettingsOf(host)}>Settings</Button>
            )}
          </>
        )}
      />
      <HostSettings host={settingsOf} onClose={() => setSettingsOf(undefined)} />
      <HostForms change={change} remove={remove} onClose={() => { setChange(undefined); setRemove(undefined); }} />
    </div>
  );
}
