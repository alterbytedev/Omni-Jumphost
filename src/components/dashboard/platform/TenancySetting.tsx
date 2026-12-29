"use client";

import { useState } from "react";
import { toast } from "sonner";
import { SettingsRow, SettingsSection } from "@/components/layout/SettingsSection";
import { ConfirmDialog, Status, Switch } from "@/components/ui";
import { setMultiTenant } from "@/lib/server/platform-actions";

interface TenancySettingProps {
  multiTenant: boolean;
  signupEnabled: boolean;
  /** People who would join the only tenant when it goes off. */
  waiting: number;
}

/** Asks first, because it lets people in, or closes sign-up. */
export function TenancySetting({ multiTenant, signupEnabled, waiting }: TenancySettingProps) {
  const [open, setOpen] = useState(false);

  return (
    <SettingsSection title="Customers" description="Whether the app serves many customers, or one company or community.">
      <SettingsRow
        title="Who is this app for?"
        description={
          multiTenant
            ? "Many customers. Each has its own people and data."
            : "One company or team. Everyone works together."
        }
      >
        <span className="max-sm:hidden">
          <Status tone={multiTenant ? "success" : "neutral"}>{multiTenant ? "Many customers" : "One team"}</Status>
        </span>
        <Switch aria-label="Many customers" checked={multiTenant} onCheckedChange={() => setOpen(true)} />
      </SettingsRow>
      <ConfirmDialog
        open={open}
        onOpenChange={setOpen}
        title={multiTenant ? "Serve one team" : "Serve many customers"}
        confirmLabel={multiTenant ? "Serve one team" : "Serve many customers"}
        onConfirm={async () => {
          const result = await setMultiTenant(!multiTenant);
          if (!result?.error) toast.success(multiTenant ? "The app now serves one team" : "The app now serves many customers");
          return result;
        }}
      >
        <ul className="list-disc space-y-1 pl-5">
          {multiTenant ? (
            <>
              <li>This only works when there is exactly one customer. Everyone works together in that one.</li>
              {signupEnabled ? (
                <li>
                  <strong>Sign-up is open for everyone</strong>, and stays so. Whoever signs up can then see what is in
                  the app. For an app inside a company, close it below first.
                </li>
              ) : (
                <li>Sign-up stays closed: people join by invitation. You can open it below.</li>
              )}
              {waiting > 0 && (
                <li>
                  {waiting} {waiting === 1 ? "person" : "people"} without a customer will join the team.
                </li>
              )}
              <li>Nobody can leave, and no customer can be added or deleted.</li>
            </>
          ) : (
            <>
              <li>The people and data stay together, as the first customer.</li>
              <li>You can add other customers, on a page that appears in the menu.</li>
              <li>Sign-up closes: people join by invitation.</li>
            </>
          )}
        </ul>
      </ConfirmDialog>
    </SettingsSection>
  );
}
