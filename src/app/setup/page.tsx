import type { Metadata } from "next";
import { redirect } from "next/navigation";
import { AuthPageLayout } from "@/components/auth/auth-page-layout";
import { SetupForm } from "@/components/setup/SetupForm";
import { isSetUp } from "@/lib/server/services/setup.service";

export const metadata: Metadata = { title: "Set up", robots: { index: false } };

export const dynamic = "force-dynamic";

export default async function SetupPage() {
  if (await isSetUp()) redirect("/dashboard");
  return (
    <AuthPageLayout title="Your account" description="You become the super admin, who runs this app.">
      <SetupForm />
    </AuthPageLayout>
  );
}
