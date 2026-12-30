"use client";

import { toast } from "sonner";
import { ConfirmDialog } from "@/components/ui";
import { disableBrowser } from "@/lib/server/host-actions";
import type { HostInfo } from "@/lib/types";

/** Asks before a public browser goes, from the menu and from its session. Undefined: closed. */
export function DisableBrowserDialog({ host, onClose }: { host: HostInfo | undefined; onClose: () => void }) {
  return (
    <ConfirmDialog
      open={host !== undefined}
      onOpenChange={(open) => { if (!open) onClose(); }}
      title="Disable public browser"
      description={`Disable the browser of ${host?.label ?? ""}? Its logins are removed, and everyone in it is disconnected.`}
      confirmLabel="Disable"
      variant="destructive"
      onConfirm={async () => {
        if (!host) return;
        const result = await disableBrowser(host.id);
        if (!result?.error) toast.success("Public browser disabled");
        return result;
      }}
    />
  );
}
