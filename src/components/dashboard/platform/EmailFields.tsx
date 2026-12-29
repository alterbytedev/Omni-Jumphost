import { FormField, Input, PasswordInput } from "@/components/ui";
import type { ConnectionStatus } from "@/lib/types";

/** What to say below a field for a secret, which is never shown again. */
export function getSecretHint(name: string, { missing, unreadable, source }: ConnectionStatus) {
  if (unreadable.includes(name)) return "This was saved with another BETTER_AUTH_SECRET. Enter it again.";
  return source === "none" || missing.includes(name) ? undefined : "Set. Leave empty to keep it.";
}

/** The mail server, in a `Form` with `emailSettingsSchema`. Used by the wizard and by Site settings. */
export function EmailFields({ status }: { status: ConnectionStatus }) {
  const { values } = status;
  return (
    <>
      <div className="grid gap-4 sm:grid-cols-[minmax(0,1fr)_6rem]">
        <FormField name="SMTP_HOST" label="Mail server">
          <Input defaultValue={values.SMTP_HOST} placeholder="smtp.example.com" autoCapitalize="none" spellCheck={false} />
        </FormField>
        <FormField name="SMTP_PORT" label="Port">
          <Input defaultValue={values.SMTP_PORT ?? "587"} inputMode="numeric" />
        </FormField>
      </div>
      <FormField name="SMTP_USER" label="User">
        <Input defaultValue={values.SMTP_USER} autoComplete="off" autoCapitalize="none" spellCheck={false} />
      </FormField>
      <FormField name="SMTP_PASS" label="Password of the mail server" hint={getSecretHint("SMTP_PASS", status)}>
        <PasswordInput autoComplete="new-password" />
      </FormField>
      <FormField name="SMTP_FROM" label="Sender" hint="People see this address. With a name: Acme <noreply@example.com>">
        <Input defaultValue={values.SMTP_FROM} placeholder="noreply@example.com" autoCapitalize="none" spellCheck={false} />
      </FormField>
    </>
  );
}
