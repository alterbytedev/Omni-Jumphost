"use client";

import { useEffect, useState } from "react";
import { DescriptionList, SidePanel, Spinner } from "@/components/ui";
import { loadHost } from "@/lib/server/host-actions";
import type { HostInfo } from "@/lib/types";
import { PROTOCOL_NAMES, type HostDetails, type HostProtocol } from "@/lib/validation/host";
import { HostFields } from "./HostForms";

/** The form for who may change the host. Anyone else sees what a browser may see. The server decides which. */
function Settings({ host, onClose }: { host: HostInfo; onClose: () => void }) {
  /** Null: this person may not change it. */
  const [details, setDetails] = useState<HostDetails | null>();
  useEffect(() => {
    let hasLeft = false;
    void loadHost(host.id).then((result) => { if (!hasLeft) setDetails(result?.data ?? null); });
    return () => { hasLeft = true; };
  }, [host.id]);

  if (details === undefined) return <Spinner />;
  if (details) {
    return (
      <div className="space-y-3">
        <p className="text-muted-foreground">A change counts from the next connect.</p>
        <HostFields host={details} onDone={onClose} />
      </div>
    );
  }
  return (
    <div className="space-y-3">
      <p className="text-muted-foreground">An admin of your tenant can change them.</p>
      <DescriptionList
        items={[
          { label: "Folder", value: host.folder || "None" },
          { label: "Protocol", value: PROTOCOL_NAMES[host.type as HostProtocol] },
          ...(host.type === "ssh" ? [{ label: "Old algorithms", value: host.oldAlgorithms ? "Allowed" : "Not allowed" }] : []),
        ]}
      />
    </div>
  );
}

/** What is set for a host. Undefined: closed. */
export function HostSettings({ host, onClose }: { host: HostInfo | undefined; onClose: () => void }) {
  return (
    <SidePanel open={host !== undefined} onOpenChange={(open) => { if (!open) onClose(); }} title={host ? `Settings of ${host.label}` : "Settings"}>
      {host && <Settings key={host.id} host={host} onClose={onClose} />}
    </SidePanel>
  );
}
