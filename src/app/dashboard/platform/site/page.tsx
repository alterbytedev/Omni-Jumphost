import type { Metadata } from "next";
import { ConnectionSettings } from "@/components/dashboard/platform/ConnectionSettings";
import { SiteSettings } from "@/components/dashboard/platform/SiteSettings";
import { TenancySetting } from "@/components/dashboard/platform/TenancySetting";
import { Page } from "@/components/layout/Page";
import { requirePageAccess } from "@/lib/server/auth";
import { countPeopleWithoutTenant } from "@/lib/server/services/tenancy.service";
import { getSettingsStatus } from "@/lib/server/settings";
import { getSiteConfig } from "@/lib/server/site-config";

export const metadata: Metadata = { title: "Site settings" };

export default async function SiteSettingsPage() {
  await requirePageAccess("/dashboard/platform/site");
  const [siteConfig, waiting, settings] = await Promise.all([getSiteConfig(), countPeopleWithoutTenant(), getSettingsStatus()]);

  return (
    <Page
      title="Site settings"
      description="Changes apply to everyone right away."
    >
      {siteConfig.multiTenant && <TenancySetting multiTenant signupEnabled={siteConfig.signupEnabled} waiting={waiting} />}
      <SiteSettings siteConfig={siteConfig} />
      <ConnectionSettings settings={settings} />
    </Page>
  );
}
