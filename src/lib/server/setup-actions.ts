"use server";

import { APIError } from "better-auth";
import { headers } from "next/headers";
import { redirect } from "next/navigation";
import { parseForm } from "@/lib/forms";
import { signupSchema } from "@/lib/validation/user";
import { showRules, type ActionResult } from "./action-helpers";
import { auth } from "./better-auth";
import { reportError } from "./report-error";
import { logSecurity } from "./services/security-log.service";
import * as setup from "./services/setup.service";

/** Needs no sign-in: there is nobody yet. It works only while there is no super admin. */
export async function createAdmin(formData: FormData): Promise<ActionResult> {
  if (await setup.isSetUp()) return { error: "There is an admin already. Sign in instead." };
  const parsed = parseForm(signupSchema, formData);
  if (!parsed.success) return parsed;
  const result = await showRules(async () => {
    await setup.makeFirstAdmin(parsed.data);
    return { success: true };
  });
  if (result?.error) return result;
  try {
    const { user } = await auth.api.signInEmail({ body: parsed.data, headers: await headers() });
    await logSecurity("setup.finished", user);
  } catch (error) {
    // The account is there. The dashboard asks them to sign in.
    if (!(error instanceof APIError) || error.statusCode >= 500) await reportError(error, "setup");
  }
  redirect("/dashboard");
}
