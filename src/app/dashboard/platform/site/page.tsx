import type { Metadata } from "next";
import { ConnectionSettings } from "@/components/dashboard/platform/ConnectionSettings";
// payments:start
import { PaymentSetting } from "@/components/dashboard/platform/PaymentSetting";
// payments:end
import { SiteSettings } from "@/components/dashboard/platform/SiteSettings";
import { TenancySetting } from "@/components/dashboard/platform/TenancySetting";
import { Page } from "@/components/layout/Page";
import { requirePageAccess } from "@/lib/server/auth";
import { countPeopleWithoutTenant } from "@/lib/server/services/tenancy.service";
import { getSettingsStatus } from "@/lib/server/settings";
import { getSiteConfig } from "@/lib/server/site-config";
// payments:start
import { providerKeysSet } from "@/config/payments";
import type { PaymentChoice } from "@/lib/validation/payment";
// payments:end

export const metadata: Metadata = { title: "Site settings" };

export default async function SiteSettingsPage() {
  await requirePageAccess("/dashboard/platform/site");
  const [siteConfig, waiting, settings] = await Promise.all([getSiteConfig(), countPeopleWithoutTenant(), getSettingsStatus()]);

  return (
    <Page
      title="Site settings"
      description="Changes apply to everyone right away."
    >
      <TenancySetting multiTenant={siteConfig.multiTenant} signupEnabled={siteConfig.signupEnabled} waiting={waiting} />
      <SiteSettings siteConfig={siteConfig} />
      <ConnectionSettings settings={settings} />
      {/* payments:start */}
      <PaymentSetting
        current={siteConfig.paymentProvider as PaymentChoice}
        keysSet={{ stripe: providerKeysSet("stripe"), xendit: providerKeysSet("xendit") }}
      />
      {/* payments:end */}
    </Page>
  );
}
