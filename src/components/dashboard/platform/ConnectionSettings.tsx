"use client";

import { useState, type ReactNode } from "react";
import { toast } from "sonner";
import type { z } from "zod";
import { SettingsBody, SettingsSection } from "@/components/layout/SettingsSection";
import { Button, Callout, Form, FormField, Input, Modal, ModalActions, PasswordInput, SidePanel, Status, SubmitButton } from "@/components/ui";
import { useServerAction } from "@/hooks";
import type { ActionResult } from "@/lib/forms";
import {
  makePushKeys,
  removeConnection,
  saveAppName,
  saveEmailSettings,
  saveStorageSettings,
  sendTestEmailToMe,
} from "@/lib/server/settings-actions";
import type { ConnectionStatus, SettingsStatus } from "@/lib/types";
import { appNameSchema, emailChangeSchema, storageChangeSchema } from "@/lib/validation/settings";
import { passwordConfirmSchema } from "@/lib/validation/user";
import { EmailFields, getSecretHint } from "./EmailFields";

type Action = (formData: FormData) => Promise<ActionResult>;

/** What a super admin sets up here instead of in the environment. */
export function ConnectionSettings({ settings }: { settings: SettingsStatus }) {
  return (
    <>
      <SettingsSection title="App" description="What it is called in the menu, the tab of the browser and emails.">
        <SettingsBody>
          <Form
            schema={appNameSchema}
            action={saveAppName}
            onSuccess={() => toast.success("Name saved")}
            className="flex flex-wrap items-end gap-3"
          >
            <FormField name="name" label="Name of the app" className="min-w-0 flex-1 basis-56">
              <Input defaultValue={settings.appName} />
            </FormField>
            <SubmitButton variant="outline">Save name</SubmitButton>
          </Form>
        </SettingsBody>
      </SettingsSection>
      <EmailSection status={settings.email} />
      <StorageSection status={settings.storage} />
      <PushSection {...settings.push} />
    </>
  );
}

function EmailSection({ status }: { status: ConnectionStatus }) {
  const { run, pending } = useServerAction();
  return (
    <Connection
      title="Email"
      description="Invitations, password links and confirming an address."
      status={status}
      summary={`${status.values.SMTP_FROM}, through ${status.values.SMTP_HOST}`}
      without="Without email, nobody can be invited or get a link for a new password."
      schema={emailChangeSchema}
      save={saveEmailSettings}
      remove={removeConnection.bind(null, "email")}
      fields={<EmailFields status={status} />}
    >
      {status.isComplete && (
        <Button variant="outline" loading={pending} onClick={() => run(sendTestEmailToMe, "Test sent to your address")}>
          Send test email
        </Button>
      )}
    </Connection>
  );
}

function StorageSection({ status }: { status: ConnectionStatus }) {
  const { values } = status;
  return (
    <Connection
      title="File storage"
      description="Files that people upload, in a bucket of Cloudflare R2."
      status={status}
      summary={`Bucket ${values.R2_BUCKET_NAME}`}
      without="Without file storage, nobody can upload a file or picture."
      schema={storageChangeSchema}
      save={saveStorageSettings}
      remove={removeConnection.bind(null, "storage")}
      fields={
        <>
          <FormField name="R2_ACCOUNT_ID" label="Account ID">
            <Input defaultValue={values.R2_ACCOUNT_ID} autoComplete="off" autoCapitalize="none" spellCheck={false} />
          </FormField>
          <FormField name="R2_ACCESS_KEY_ID" label="Access key ID">
            <Input defaultValue={values.R2_ACCESS_KEY_ID} autoComplete="off" autoCapitalize="none" spellCheck={false} />
          </FormField>
          <FormField name="R2_SECRET_ACCESS_KEY" label="Secret access key" hint={getSecretHint("R2_SECRET_ACCESS_KEY", status)}>
            <PasswordInput autoComplete="new-password" />
          </FormField>
          <FormField name="R2_BUCKET_NAME" label="Bucket" hint="Files stay in the old bucket when you choose another one.">
            <Input defaultValue={values.R2_BUCKET_NAME} autoCapitalize="none" spellCheck={false} />
          </FormField>
          <FormField name="R2_PUBLIC_URL" label="Public address (optional)" hint="For files that everyone may see.">
            <Input type="url" defaultValue={values.R2_PUBLIC_URL} placeholder="https://files.example.com" />
          </FormField>
        </>
      }
    />
  );
}

function PushSection({ fromEnvironment, isUnreadable }: SettingsStatus["push"]) {
  const [open, setOpen] = useState(false);
  return (
    <SettingsSection title="Push notifications" description="The keys that sign them. The app makes these by itself.">
      <SettingsBody>
        <div className="grid gap-4">
          <Summary
            status={fromEnvironment ? <FromEnvironment /> : <Status tone={isUnreadable ? "warning" : "success"}>{isUnreadable ? "Make new keys" : "On"}</Status>}
          >
            People turn them on for each device, in their account settings.
          </Summary>
          {isUnreadable && <Callout variant="warning">The keys were saved with another BETTER_AUTH_SECRET, so nothing is pushed. Make new ones.</Callout>}
          {!fromEnvironment && (
            <div className="flex justify-end">
              <Button variant="outline" onClick={() => setOpen(true)}>
                Make new keys
              </Button>
            </div>
          )}
        </div>
        <PasswordDialog
          open={open}
          onOpenChange={setOpen}
          title="Make new keys"
          description="Push notifications stop on every device, until its owner turns them on again. Only needed when someone else may have the keys."
          confirmLabel="Make new keys"
          action={makePushKeys}
          done="New keys made"
        />
      </SettingsBody>
    </SettingsSection>
  );
}

const FromEnvironment = () => <Status tone="neutral">Set by the environment</Status>;

function Summary({ status, children }: { status: ReactNode; children: ReactNode }) {
  return (
    <div className="flex flex-wrap items-start justify-between gap-x-4 gap-y-1">
      <p className="min-w-0 wrap-anywhere text-muted-foreground">{children}</p>
      {status}
    </div>
  );
}

interface ConnectionProps {
  title: string;
  description: string;
  status: ConnectionStatus;
  /** What is set, in a few words. */
  summary: string;
  /** What does not work as long as it is not set. */
  without: string;
  schema: z.ZodObject;
  save: Action;
  remove: Action;
  fields: ReactNode;
  /** More buttons. */
  children?: ReactNode;
}

function Connection({ title, description, status, summary, without, schema, save, remove, fields, children }: ConnectionProps) {
  const [open, setOpen] = useState<"change" | "remove">();
  const { source, missing, unreadable, isComplete } = status;
  const isEditable = source !== "environment";
  const close = () => setOpen(undefined);

  return (
    <SettingsSection title={title} description={description}>
      <SettingsBody>
        <div className="grid gap-4">
          <Summary
            status={
              !isEditable ? (
                <FromEnvironment />
              ) : (
                <Status tone={isComplete ? "success" : source === "none" ? "neutral" : "warning"}>
                  {isComplete ? "On" : source === "none" ? "Not set" : "Enter it again"}
                </Status>
              )
            }
          >
            {isComplete ? summary : without}
          </Summary>
          {unreadable.length > 0 && (
            <Callout variant="warning">The secret was saved with another BETTER_AUTH_SECRET. Enter it again.</Callout>
          )}
          {!isEditable && missing.length > 0 && <Callout variant="warning">Missing in the environment: {missing.join(", ")}</Callout>}
          {(isEditable || children) && (
            <div className="flex flex-wrap justify-end gap-2">
              {isEditable && source !== "none" && (
                <Button variant="outline" aria-label={`Remove ${title.toLowerCase()}`} onClick={() => setOpen("remove")}>
                  Remove
                </Button>
              )}
              {children}
              {isEditable && (
                <Button
                  variant="outline"
                  aria-label={`${source === "none" ? "Set up" : "Change"} ${title.toLowerCase()}`}
                  onClick={() => setOpen("change")}
                >
                  {source === "none" ? "Set up" : "Change"}
                </Button>
              )}
            </div>
          )}
        </div>
        <SidePanel open={open === "change"} onOpenChange={close} title={title} description="Works at once, without a restart.">
          <Form
            // Opens with what is saved every time.
            key={String(open)}
            schema={schema}
            action={save}
            onSuccess={() => {
              toast.success(`${title} saved`);
              close();
            }}
            className="space-y-4"
          >
            {fields}
            <OwnPassword />
            <ModalActions>
              <Button variant="outline" onClick={close}>
                Cancel
              </Button>
              <SubmitButton>Save</SubmitButton>
            </ModalActions>
          </Form>
        </SidePanel>
        <PasswordDialog
          open={open === "remove"}
          onOpenChange={close}
          title={`Remove ${title.toLowerCase()}`}
          description={without}
          confirmLabel="Remove"
          action={remove}
          done={`${title} removed`}
        />
      </SettingsBody>
    </SettingsSection>
  );
}

function OwnPassword() {
  return (
    <FormField name="password" label="Your own password" hint="The one you sign in with, to be sure it is you.">
      <PasswordInput autoComplete="current-password" />
    </FormField>
  );
}

interface PasswordDialogProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  title: string;
  description: string;
  confirmLabel: string;
  action: Action;
  /** Shown when it worked. */
  done: string;
}

/** Like `ConfirmDialog`, for what also needs the password of the person. */
function PasswordDialog({ open, onOpenChange, title, description, confirmLabel, action, done }: PasswordDialogProps) {
  return (
    <Modal open={open} onOpenChange={onOpenChange} title={title} description={description}>
      <Form
        key={String(open)}
        schema={passwordConfirmSchema}
        action={action}
        onSuccess={() => {
          toast.success(done);
          onOpenChange(false);
        }}
        className="space-y-4"
      >
        <OwnPassword />
        <ModalActions>
          <Button variant="outline" onClick={() => onOpenChange(false)}>
            Cancel
          </Button>
          <SubmitButton variant="destructive">{confirmLabel}</SubmitButton>
        </ModalActions>
      </Form>
    </Modal>
  );
}
