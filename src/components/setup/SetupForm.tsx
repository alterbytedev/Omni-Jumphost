"use client";

import { Form, FormField, Input, PasswordInput, SubmitButton } from "@/components/ui";
import { createAdmin } from "@/lib/server/setup-actions";
import { signupSchema } from "@/lib/validation/user";

/** The first account of a new app. */
export function SetupForm() {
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
