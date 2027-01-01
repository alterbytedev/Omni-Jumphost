import type { Metadata } from "next";
import { Download } from "lucide-react";
import { notFound } from "next/navigation";
import { RecordedTerminal } from "@/components/dashboard/activity/RecordedTerminal";
import { ScreenPlayer } from "@/components/dashboard/activity/ScreenPlayer";
import { ContentSection } from "@/components/layout/ContentSection";
import { Page } from "@/components/layout/Page";
import { Callout } from "@/components/ui";
import { buttonVariants } from "@/lib/button-variants";
import { requirePageAccess, requireVerifiedAllPermissions } from "@/lib/server/auth";
import { logActivity } from "@/lib/server/services/activity.service";
import { readRecording } from "@/lib/server/services/session-log.service";
import { getActiveTenant } from "@/lib/server/tenant";
import { lastOutput, SHOWN_LINES } from "@/lib/transcript";
import { typedLines } from "@/lib/typed-lines";
import { cn, formatDateTime } from "@/lib/utils";

export const metadata: Metadata = { title: "Recorded session" };

export default async function RecordingPage({ params }: { params: Promise<{ id: string }> }) {
  const user = await requirePageAccess("/dashboard/tenant/activity");
  await requireVerifiedAllPermissions("tenant:activity");
  const tenant = await getActiveTenant(user);
  const { id } = await params;
  const recording = await readRecording(tenant.id, id);
  if (!recording) notFound();
  const { actor, hostName, notes, startedAt, endedAt, truncated, screen, events, isUnreadable } = recording;
  // Who watches a recording is part of the audit too.
  await logActivity({ tenant, user }, "recording.viewed", `viewed the session of ${actor} with “${hostName}” of ${formatDateTime(startedAt)}`, { recordingId: id });
  const lines = typedLines(events).slice(-SHOWN_LINES);
  // Only the end goes to the browser: a long session would load for minutes.
  const { shown, isCut } = lastOutput(events);

  return (
    <Page
      title={`${actor} on ${hostName}`}
      backHref="/dashboard/tenant/activity"
      description={`From ${formatDateTime(startedAt, tenant.timeZone)}${endedAt ? ` to ${formatDateTime(endedAt, tenant.timeZone)}` : ", no end written down"}. Notes: ${notes ?? "none"}`}
      width="full"
      actions={!screen && events.length > 0 && <a className={cn(buttonVariants({ variant: "outline", size: "sm" }))} href={`/api/activity/recordings/${id}/text`} download><Download />Download .txt</a>}
    >
      {isUnreadable && <Callout variant="warning">A part cannot be read, because VAULT_KEY changed.</Callout>}
      {truncated && <Callout variant="warning">The session was too long: its end was not recorded.</Callout>}
      {screen ? (
        <ContentSection title="Screen" description="What the person saw. Keys are not recorded.">
          <ScreenPlayer src={`/api/activity/recordings/${id}`} />
        </ContentSection>
      ) : (
        <RecordedTerminal events={shown} lines={lines} isCut={isCut} />
      )}
    </Page>
  );
}
