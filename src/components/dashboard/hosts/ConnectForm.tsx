"use client";

import { Plug } from "lucide-react";
import { Callout, Form, FormField, Input, PasswordInput, SubmitButton, Textarea } from "@/components/ui";
import { parseForm } from "@/lib/forms";
import type { HostInfo } from "@/lib/types";
import { connectSchema, type StartSession } from "@/lib/validation/session";

/** The notes of the last connect, offered again: Enter connects. */
let lastNotes = "";

export type Login = Pick<StartSession, "username" | "password">;

/** Asked before every connect, in the middle of the empty screen. It goes into the activity log with the session. */
export function ConnectForm({ name, isRecorded, asks, onConnect }: { name: string; isRecorded?: boolean; asks?: HostInfo["asksLogin"]; onConnect: (notes: string, login: Login) => void }) {
  const schema = connectSchema(asks);
  return (
    <div className="absolute inset-0 z-10 flex overflow-y-auto bg-background p-4">
      <section aria-label={`Connect to ${name}`} className="m-auto w-full space-y-3 rounded-lg border border-border bg-card p-4 shadow-sm sm:w-2xl">
        <h3 className="text-center text-sm font-semibold wrap-anywhere">Connect to {name}</h3>
        {isRecorded && <Callout variant="warning">This session is recorded.</Callout>}
        <Form
          schema={schema}
          action={async (form) => {
            const parsed = parseForm(schema, form);
            if (!parsed.success) return parsed;
            const { notes = "", username, password } = parsed.data;
            lastNotes = notes;
            onConnect(notes, { username, password });
          }}
          className="space-y-3"
        >
          {asks === "both" && (
            <FormField name="username" label="Username">
              <Input autoFocus autoComplete="off" />
            </FormField>
          )}
          {asks && (
            <FormField name="password" label="Password" hint="Not saved">
              {/* "off" does not stop a browser from filling in a saved password. */}
              <PasswordInput autoFocus={asks === "password"} autoComplete="one-time-code" />
            </FormField>
          )}
          <FormField name="notes" label="Notes" hint="Ticket number or what you are doing. Saved in the activity log">
            {/* A browser and a password manager fill in one-line fields, never this one. */}
            <Textarea
              rows={3}
              defaultValue={lastNotes}
              autoFocus={!asks}
              autoComplete="off"
              data-1p-ignore
              data-lpignore="true"
              data-bwignore
              placeholder="e.g. Database migration, or INC-1234"
              onKeyDown={(event) => {
                // Enter connects, Shift+Enter starts a new line.
                if (event.key !== "Enter" || event.shiftKey || event.nativeEvent.isComposing) return;
                event.preventDefault();
                event.currentTarget.form?.requestSubmit();
              }}
            />
          </FormField>
          <SubmitButton className="w-full"><Plug />Connect</SubmitButton>
        </Form>
      </section>
    </div>
  );
}

