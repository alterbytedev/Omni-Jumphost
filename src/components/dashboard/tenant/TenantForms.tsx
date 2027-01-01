"use client";

import { useState } from "react";
import { toast } from "sonner";
import { LinkToPassOn } from "@/components/dashboard/LinkToPassOn";
import { useTenantWords } from "@/components/providers/tenant-words-provider";
import { SettingsBody, SettingsRow, SettingsSection } from "@/components/layout/SettingsSection";
import {
  Button,
  Choice,
  ConfirmDialog,
  Form,
  FormField,
  Input,
  ModalActions,
  SidePanel,
  SubmitButton,
} from "@/components/ui";
import { NativeSelect, NativeSelectOption } from "@/components/ui/native-select";
import {
  addMember,
  leaveTenant,
  renameTenant,
  saveLogRetention,
  saveSessionLimits,
  saveTimeZone,
} from "@/lib/server/tenant-actions";
import { addMemberSchema, logRetentionSchema, sessionLimitsSchema, timeZoneSchema, type SessionLimits, tenantNameSchema } from "@/lib/validation/tenant";
import { TIME_ZONES } from "@/lib/time-zones";
import type { TenantRole } from "@/lib/rbac";
import { RoleChoices } from "./RoleChoices";

/** How long the activity log and the recordings are kept. */
export function LogSettings({ days }: { days: number }) {
  return (
    <SettingsSection title="Keep logs" description="The activity log and the recorded sessions. Older ones are deleted.">
      <SettingsBody>
        <Form schema={logRetentionSchema} action={saveLogRetention} onSuccess={() => toast.success("Saved")} className="grid gap-4 sm:grid-cols-2">
          <FormField name="days" label="Keep for (days)" hint="1 to 3650. A shorter time deletes at once" className="sm:col-span-2">
            <Input inputMode="numeric" defaultValue={days} />
          </FormField>
          <div className="flex justify-end sm:col-span-2">
            <SubmitButton variant="outline">Save</SubmitButton>
          </div>
        </Form>
      </SettingsBody>
    </SettingsSection>
  );
}

export function TimeZoneSettings({ timeZone }: { timeZone: string }) {
  return (
    <SettingsSection title="Time zone" description="For the times on the screens. Exported files stay in UTC.">
      <SettingsBody>
        <Form schema={timeZoneSchema} action={saveTimeZone} onSuccess={() => toast.success("Saved")} className="flex flex-wrap items-end gap-3">
          <FormField name="timeZone" label="Show times in" className="min-w-0 flex-1 basis-56">
            <NativeSelect key={timeZone} defaultValue={timeZone} className="w-full">
              {TIME_ZONES.map(({ value, label }) => (
                <NativeSelectOption key={value} value={value}>
                  {label}
                </NativeSelectOption>
              ))}
            </NativeSelect>
          </FormField>
          <SubmitButton variant="outline">Save</SubmitButton>
        </Form>
      </SettingsBody>
    </SettingsSection>
  );
}

export function SessionLimitSettings({ idleMinutes, maxMinutes }: SessionLimits) {
  return (
    <SettingsSection title="Session limits" description="A session ends by itself at these limits. Always-on sessions have none.">
      <SettingsBody>
        <Form schema={sessionLimitsSchema} action={saveSessionLimits} onSuccess={() => toast.success("Saved")} className="grid gap-4 sm:grid-cols-2">
          <FormField name="idleMinutes" label="Idle for (minutes)" hint="No key or mouse. 0 is no limit">
            <Input inputMode="numeric" defaultValue={idleMinutes} />
          </FormField>
          <FormField name="maxMinutes" label="Longest (minutes)" hint="Also when busy. 0 is no limit">
            <Input inputMode="numeric" defaultValue={maxMinutes} />
          </FormField>
          <div className="flex justify-end sm:col-span-2">
            <SubmitButton variant="outline">Save</SubmitButton>
          </div>
        </Form>
      </SettingsBody>
    </SettingsSection>
  );
}

export function TenantSettings({ name, canRename }: { name: string; canRename: boolean }) {
  return (
    <SettingsSection title="Settings" description={canRename ? "The name, and your own place here." : "Your own place here."}>
      {canRename && (
        <SettingsBody>
          <Form
            schema={tenantNameSchema}
            action={renameTenant}
            onSuccess={() => toast.success("Name saved")}
            className="flex flex-wrap items-end gap-3"
          >
            <FormField name="name" label="Name" className="min-w-0 flex-1 basis-56">
              <Input defaultValue={name} />
            </FormField>
            <SubmitButton variant="outline">Save name</SubmitButton>
          </Form>
        </SettingsBody>
      )}
      <LeaveTenant name={name} />
    </SettingsSection>
  );
}

/** `below` are the roles that the person may give, from `getRolesBelow`. */
export function AddMember({ below }: { below: readonly TenantRole[] }) {
  const [open, setOpen] = useState(false);
  const [added, setAdded] = useState<{ email: string; link: string }>();
  const { multiTenant } = useTenantWords();
  const title = multiTenant ? "Add member" : "Add user";

  function finish() {
    setOpen(false);
    setAdded(undefined);
  }

  return (
    <>
      <Button onClick={() => setOpen(true)}>{title}</Button>
      <SidePanel
        open={open}
        // Closed by accident? The link is still there when it opens again, until "Done".
        onOpenChange={setOpen}
        title={added ? "User added" : title}
        description={
          added
            ? added.email
            : multiTenant
              ? "They get an invitation by email, and join after signing in or signing up with this address."
              : "The account works at once. You get a link to send them, where they choose a password."
        }
      >
        {added ? (
          <LinkToPassOn link={added.link} onDone={finish} />
        ) : (
          <Form
            key={String(open)}
            schema={addMemberSchema}
            action={async (formData) => {
              const result = await addMember(formData);
              if (result?.data?.link) setAdded({ email: result.data.email, link: result.data.link });
              return result;
            }}
            onSuccess={({ email, byEmail }) => {
              const isInvite = multiTenant || byEmail;
              toast.success(isInvite ? `Invitation sent to ${email}` : "User added");
              // Otherwise the link is still to be copied.
              if (isInvite) setOpen(false);
            }}
            className="space-y-4"
          >
            <FormField name="email" label="Email">
              <Input type="email" placeholder="name@company.com" />
            </FormField>
            <RoleChoices
              roles={below}
              defaultValue={below.includes("operator") ? "operator" : "viewer"}
            />
            {!multiTenant && (
              <Choice
                type="checkbox"
                name="byEmail"
                label="Send an invitation by email instead"
                description="For someone who has an account already."
              />
            )}
            <ModalActions>
              <Button variant="outline" onClick={() => setOpen(false)}>
                Cancel
              </Button>
              <SubmitButton>{multiTenant ? "Send invitation" : "Add user"}</SubmitButton>
            </ModalActions>
          </Form>
        )}
      </SidePanel>
    </>
  );
}

function LeaveTenant({ name }: { name: string }) {
  const [open, setOpen] = useState(false);

  return (
    <SettingsRow title="Leave" description="You lose access to everything in this tenant.">
      <Button variant="outline" onClick={() => setOpen(true)}>
        Leave tenant
      </Button>
      <ConfirmDialog
        open={open}
        onOpenChange={setOpen}
        title="Leave tenant"
        description={`Leave ${name}? You need a new invitation to come back.`}
        confirmLabel="Leave"
        variant="destructive"
        onConfirm={leaveTenant}
      />
    </SettingsRow>
  );
}
