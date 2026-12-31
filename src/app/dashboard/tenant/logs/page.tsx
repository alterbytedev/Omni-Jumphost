import type { Metadata } from "next";
import { RecordingSettings } from "@/components/dashboard/platform/RecordingSettings";
import { RecordingStorage } from "@/components/dashboard/platform/RecordingStorage";
import { LogSettings } from "@/components/dashboard/tenant/TenantForms";
import { Page } from "@/components/layout/Page";
import { requirePageAccess } from "@/lib/server/auth";
import { getPermissions } from "@/lib/server/permissions";
import { readLogRetention } from "@/lib/server/services/activity.service";
import { readRecordingSettings } from "@/lib/server/services/recording-settings.service";
import { canStore, viewStorage } from "@/lib/server/services/recording-storage.service";
import { getActiveTenant } from "@/lib/server/tenant";

export const metadata: Metadata = { title: "Logs" };

export default async function LogsPage() {
  const user = await requirePageAccess("/dashboard/tenant/logs");
  const [tenant, permissions] = await Promise.all([getActiveTenant(user), getPermissions(user)]);
  const isSiteAdmin = permissions.includes("platform:site");
  const [retention, recording, storage] = await Promise.all([
    permissions.includes("tenant:manage") ? readLogRetention(tenant.id) : undefined,
    isSiteAdmin ? readRecordingSettings() : undefined,
    isSiteAdmin ? viewStorage() : null,
  ]);

  return (
    <Page title="Logs" description="What is recorded, and how long it is kept.">
      {recording && <RecordingSettings settings={recording} />}
      {isSiteAdmin && <RecordingStorage storage={storage} isAvailable={canStore()} />}
      {retention !== undefined && <LogSettings days={retention} />}
    </Page>
  );
}
