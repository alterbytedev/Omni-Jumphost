import type { Metadata } from "next";
import { cookies } from "next/headers";
import { redirect } from "next/navigation";
import { AuthPageLayout } from "@/components/auth/auth-page-layout";
import { OpenSetupLink } from "@/components/setup/OpenSetupLink";
import { SetupWizard } from "@/components/setup/SetupWizard";
import { InlineCode } from "@/components/ui";
import { SETUP_COOKIE } from "@/config/auth-paths";
import { getSetupStep, isSetUp, SETUP_STEPS } from "@/lib/server/services/setup.service";
import { getSettingsStatus } from "@/lib/server/settings";

export const metadata: Metadata = { title: "Set up", robots: { index: false } };

export const dynamic = "force-dynamic";

const STEPS = {
  [SETUP_STEPS.account]: { title: "Your account", description: "You become the super admin, who runs this app." },
  [SETUP_STEPS.app]: { title: "Your app", description: "You can change all of this later, in Site settings." },
  [SETUP_STEPS.email]: { title: "Email", description: "For invitations and password links. You can also do this later, in Site settings." },
};

export default async function SetupPage() {
  if (await isSetUp()) redirect("/dashboard");
  const current = await getSetupStep((await cookies()).get(SETUP_COOKIE)?.value);

  if (!current) {
    return (
      <AuthPageLayout title="This app is not set up yet" description="Its owner does that with a secret link.">
        <OpenSetupLink>
          <p>On the server, in the folder of the app, run:</p>
          <p>
            <InlineCode>npm run setup:link</InlineCode>
          </p>
          <p>
            Installed with the script? Then <InlineCode>sudo ./scripts/install-production.sh link</InlineCode>
          </p>
          <p>Open the link that it prints. It works once, for 24 hours.</p>
        </OpenSetupLink>
      </AuthPageLayout>
    );
  }

  const { appName, email } = await getSettingsStatus();
  return (
    <AuthPageLayout {...STEPS[current.step]}>
      {/* A new step is a new form. */}
      <SetupWizard key={current.step} step={current.step} appName={appName} email={email} />
    </AuthPageLayout>
  );
}
