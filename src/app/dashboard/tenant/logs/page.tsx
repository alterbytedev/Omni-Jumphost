import type { Metadata } from "next";
import { RecordingSettings } from "@/components/dashboard/platform/RecordingSettings";
import { LogSettings } from "@/components/dashboard/tenant/TenantForms";
import { Page } from "@/components/layout/Page";
import { requirePageAccess } from "@/lib/server/auth";
import { getPermissions } from "@/lib/server/permissions";
import { readLogRetention } from "@/lib/server/services/activity.service";
import { readRecordingSettings } from "@/lib/server/services/recording-settings.service";
import { getActiveTenant } from "@/lib/server/tenant";

export const metadata: Metadata = { title: "Logs" };

export default async function LogsPage() {
  const user = await requirePageAccess("/dashboard/tenant/logs");
  const [tenant, permissions] = await Promise.all([getActiveTenant(user), getPermissions(user)]);
  const [retention, recording] = await Promise.all([
    permissions.includes("tenant:manage") ? readLogRetention(tenant.id) : undefined,
    permissions.includes("platform:site") ? readRecordingSettings() : undefined,
  ]);

  return (
    <Page title="Logs" description="What is recorded, and how long it is kept.">
      {recording && <RecordingSettings settings={recording} />}
      {retention !== undefined && <LogSettings days={retention} />}
    </Page>
  );
}
