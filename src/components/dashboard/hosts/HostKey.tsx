"use client";

import { useCallback, useEffect, useState } from "react";
import { toast } from "sonner";
import { Button, ConfirmDialog } from "@/components/ui";
import { loadHostKey, trustHostKey } from "@/lib/server/host-actions";
import type { KnownHostKey } from "@/lib/types";
import { LocalTime } from "@/components/providers/time-zone-provider";

const Fingerprint = ({ label, type, fingerprint, at }: { label: string; type: string; fingerprint: string; at: string }) => (
  <div>
    <dt className="text-muted-foreground">{label}: {type}, <LocalTime value={at} /></dt>
    <dd className="font-mono text-xs wrap-anywhere">{fingerprint}</dd>
  </div>
);

/** Under the form of an SSH or RDP host: who it showed to be, and the new key when that changed. */
export function HostKey({ id }: { id: string }) {
  const [known, setKnown] = useState<{ key: KnownHostKey | null } | { error: string }>();
  const [isAsking, setIsAsking] = useState(false);
  const load = useCallback(() => loadHostKey(id).then((result) => (result?.data ? result.data : { error: result?.error ?? "The host key could not be read" })), [id]);

  useEffect(() => {
    let hasLeft = false;
    void load().then((result) => {
      if (!hasLeft) setKnown(result);
    });
    return () => { hasLeft = true; };
  }, [load]);

  if (!known) return null;
  const key = "key" in known ? known.key : null;
  return (
    <section aria-labelledby="host-key" className="mt-6 space-y-2 border-t pt-4 text-sm">
      <h3 id="host-key" className="font-semibold">Host key</h3>
      {"error" in known && <p className="text-muted-foreground">{known.error}</p>}
      {"key" in known && !key && <p className="text-muted-foreground">None yet. The first connection saves it.</p>}
      {key && (
        <dl className="space-y-2">
          <Fingerprint label="Trusted" type={key.type} fingerprint={key.fingerprint} at={key.since} />
          {key.changed && <Fingerprint label="Refused" type={key.changed.type} fingerprint={key.changed.fingerprint} at={key.changed.seen} />}
        </dl>
      )}
      {key?.changed && (
        <>
          <p className="text-destructive">The host shows another key. Trust it only when you know why, such as a new install.</p>
          <Button variant="destructive" size="sm" onClick={() => setIsAsking(true)}>Trust the new key</Button>
          <ConfirmDialog
            open={isAsking}
            onOpenChange={setIsAsking}
            title="Trust the new key"
            description={`Connections will accept ${key.changed.fingerprint} from now on. Compare it with the key on the host first.`}
            confirmLabel="Trust"
            variant="destructive"
            onConfirm={async () => {
              const result = await trustHostKey(id, key.changed!.fingerprint);
              if (!result?.error) toast.success("The new key is trusted");
              setKnown(await load());
              return result;
            }}
          />
        </>
      )}
    </section>
  );
}
