"use client";

import { useState } from "react";
import { EmailFields } from "@/components/dashboard/platform/EmailFields";
import { Button, Callout, Choice, Form, FormField, Input, PasswordInput, Stepper, SubmitButton } from "@/components/ui";
import { useServerAction } from "@/hooks";
import { closeSetup, createAdmin, saveApp, saveSetupEmail, sendSetupTest } from "@/lib/server/setup-actions";
import type { ConnectionStatus } from "@/lib/types";
import { emailSettingsSchema } from "@/lib/validation/settings";
import { setupAppSchema } from "@/lib/validation/setup";
import { signupSchema } from "@/lib/validation/user";

interface SetupWizardProps {
  /** Kept on the server, so a page that is loaded again goes on here. */
  step: 1 | 2 | 3;
  appName: string;
  email: ConnectionStatus;
}

/** Sets up a new app in three short steps, one form each. */
export function SetupWizard({ step, appName, email }: SetupWizardProps) {
  return (
    <div className="space-y-6">
      <Stepper steps={[{ label: "Account" }, { label: "App" }, { label: "Email" }]} current={step - 1} />
      {step === 1 && <AccountStep />}
      {step === 2 && <AppStep appName={appName} />}
      {step === 3 && <EmailStep status={email} />}
    </div>
  );
}

function AccountStep() {
  return (
    <Form schema={signupSchema} action={createAdmin} className="space-y-4">
      <FormField name="email" label="Email">
        <Input type="email" autoComplete="email" placeholder="name@company.com" />
      </FormField>
      <FormField name="password" label="Password" hint="At least 8 characters">
        <PasswordInput autoComplete="new-password" />
      </FormField>
      <SubmitButton className="w-full">Make account</SubmitButton>
    </Form>
  );
}

function AppStep({ appName }: { appName: string }) {
  return (
    <Form schema={setupAppSchema} action={saveApp} className="space-y-5">
      <FormField name="name" label="Name of the app">
        <Input defaultValue={appName} />
      </FormField>
      <fieldset className="space-y-2">
        <legend className="mb-2 text-sm font-medium">Who is this app for?</legend>
        <Choice type="radio" name="audience" value="team" defaultChecked label="One company or team" description="Everyone works together in one place." />
        <Choice type="radio" name="audience" value="customers" label="Many customers" description="Every customer has a place of their own, that others cannot see." />
      </fieldset>
      <fieldset className="space-y-2">
        <legend className="mb-2 text-sm font-medium">Who can sign up?</legend>
        <Choice type="radio" name="signup" value="invited" defaultChecked label="Only people you invite" description="Right for an app inside a company." />
        <Choice
          type="radio"
          name="signup"
          value="anyone"
          label="Anyone"
          description="With one team, whoever signs up can see what is in the app."
        />
      </fieldset>
      <SubmitButton className="w-full">Continue</SubmitButton>
    </Form>
  );
}

function EmailStep({ status }: { status: ConnectionStatus }) {
  const [isSent, setIsSent] = useState(false);
  const test = useServerAction();
  const close = useServerAction();
  const isFixed = status.source === "environment";

  const finish = (
    <Button variant={isSent ? "default" : "ghost"} className="w-full" loading={close.pending} onClick={() => close.run(closeSetup)}>
      {isSent ? "Finish" : status.isComplete ? "Finish without a test" : "Skip"}
    </Button>
  );

  return (
    <div className="space-y-4">
      {isSent && (
        <div role="status">
          <Callout variant="success">The test is on its way to your address. Did it arrive? Then you are done.</Callout>
        </div>
      )}
      {isSent && finish}
      {isFixed ? (
        <>
          <p>Email is set by the environment of the server.</p>
          {status.missing.length > 0 && <Callout variant="warning">Missing there: {status.missing.join(", ")}</Callout>}
          {status.isComplete && (
            <Button
              variant={isSent ? "outline" : "default"}
              className="w-full"
              loading={test.pending}
              onClick={() => test.run(sendSetupTest, undefined, () => setIsSent(true))}
            >
              Send test email
            </Button>
          )}
        </>
      ) : (
        <Form schema={emailSettingsSchema} action={saveSetupEmail} onSuccess={() => setIsSent(true)} className="space-y-4">
          <EmailFields status={status} />
          <SubmitButton variant={isSent ? "outline" : "default"} className="w-full">
            Save and send test email
          </SubmitButton>
        </Form>
      )}
      {!isSent && finish}
    </div>
  );
}
