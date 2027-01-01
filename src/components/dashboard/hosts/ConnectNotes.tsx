import { Callout } from "@/components/ui";
import { diagnose, progress, type Step } from "@/lib/diagnosis";
import type { HostInfo } from "@/lib/types";
import { ConnectSteps } from "./ConnectSteps";

/** Why the session is closed, and for a failed connect: how far it got. */
export function ClosedNote({ reason, type }: { reason: string; type: string }) {
  const found = diagnose(reason, type);
  return (
    <div role="alert" className="shrink-0 p-2">
      <Callout variant="warning">
        <p>{reason}</p>
        {found && (
          <>
            <div className="mt-2 sm:w-2xl"><ConnectSteps steps={found.steps} /></div>
            <p className="mt-1">{found.hint}</p>
          </>
        )}
      </Callout>
    </div>
  );
}

/** Over the empty screen until the host answers. Only SSH says how far it is. */
export function Connecting({ host, done }: { host: HostInfo; done?: Step }) {
  return (
    <div className="pointer-events-none absolute inset-0 flex items-center justify-center p-3">
      <div className="w-full space-y-3 rounded-lg border border-border bg-card p-4 shadow-sm sm:w-2xl">
        <p className="text-center text-sm font-semibold wrap-anywhere">Connecting to {host.label}</p>
        {host.type === "ssh" ? (
          <ConnectSteps steps={progress(done)} />
        ) : (
          <div aria-hidden="true" className="h-1 overflow-hidden rounded-full bg-muted"><div className="h-full w-1/3 animate-pulse rounded-full bg-primary motion-reduce:animate-none" /></div>
        )}
      </div>
    </div>
  );
}
