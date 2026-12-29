import { DescriptionList, Modal } from "@/components/ui";
import type { HostInfo } from "@/lib/types";

/** What is set for a host. Undefined: closed. */
export function HostSettings({ host, onClose }: { host: HostInfo | undefined; onClose: () => void }) {
  return (
    <Modal
      open={host !== undefined}
      onOpenChange={(open) => { if (!open) onClose(); }}
      title={host?.label ?? "Settings"}
      description="In this test version, change them in services/gateway/.env."
    >
      {host && (
        <DescriptionList
          items={[
            { label: "ID", value: host.id },
            { label: "Folder", value: host.folder || "None" },
            { label: "Protocol", value: host.type.toUpperCase() },
            ...(host.type === "ssh" ? [{ label: "Old algorithms", value: host.oldAlgorithms ? "Allowed" : "Not allowed" }] : []),
          ]}
        />
      )}
    </Modal>
  );
}
