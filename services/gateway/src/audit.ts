/** What happens in a session goes to the activity log of the app: connected, failed, ended. */
export type AuditEvent = "connected" | "resumed" | "failed" | "ended";
export type Audit = ReturnType<typeof createAudit>;

export function createAudit(send: (event: AuditEvent, reason: string, seconds?: number) => void) {
  let since: number | undefined;
  let done = false;
  return {
    connected(): void {
      if (done || since !== undefined) return;
      since = Date.now();
      send("connected", "");
    },
    /** A browser came back to an always-on session. Its end is told by who started it. */
    resumed(): void { send("resumed", ""); },
    /** The first reason counts. */
    closed(reason: string): void {
      if (done) return;
      done = true;
      if (since === undefined) send("failed", reason);
      else send("ended", reason, Math.round((Date.now() - since) / 1000));
    },
  };
}
