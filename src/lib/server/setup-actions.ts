"use server";

import { APIError } from "better-auth";
import { revalidatePath } from "next/cache";
import { cookies, headers } from "next/headers";
import { redirect } from "next/navigation";
import { env } from "@/config/env";
import { SETUP_COOKIE, SETUP_PATH } from "@/config/auth-paths";
import { fieldError, parseForm } from "@/lib/forms";
import { emailSettingsSchema } from "@/lib/validation/settings";
import { setupAppSchema, setupLinkSchema } from "@/lib/validation/setup";
import { signupSchema } from "@/lib/validation/user";
import { showRules, type ActionResult } from "./action-helpers";
import { auth } from "./better-auth";
import { sendTestEmail } from "./email";
import { checkRateLimit } from "./rate-limit";
import { reportError } from "./report-error";
import { logSecurity } from "./services/security-log.service";
import * as setup from "./services/setup.service";
import { getEmailSettings, planChange, saveSettings, toEmailSettings, type EmailSettings } from "./settings";

/** Only the browser that opened the secret link gets further, and only in the step where the wizard is. */
async function withSetupKey(step: setup.SetupStep, fn: (admin: { id: string; email: string } | null) => Promise<ActionResult>): Promise<ActionResult> {
  const current = await setup.getSetupStep((await cookies()).get(SETUP_COOKIE)?.value);
  if (!current) return { error: setup.LINK_ENDED };
  if (current.step !== step) return { error: "This step is done already. Load the page again." };
  return showRules(() => fn(current.admin));
}

/** The one action that needs no cookie: it gives the cookie, for the key in the link. */
export async function openSetupLink(formData: FormData): Promise<ActionResult> {
  const parsed = parseForm(setupLinkSchema, formData);
  const opened = parsed.success ? await setup.openSetup(parsed.data.key) : null;
  if (!opened) return { error: setup.LINK_ENDED };
  (await cookies()).set(SETUP_COOKIE, opened.browserKey, {
    httpOnly: true,
    sameSite: "lax",
    secure: env.APP_URL.startsWith("https:"),
    path: SETUP_PATH,
    expires: opened.expiresAt,
  });
  return { success: true };
}

export async function createAdmin(formData: FormData): Promise<ActionResult> {
  return withSetupKey(setup.SETUP_STEPS.account, async () => {
    const parsed = parseForm(signupSchema, formData);
    if (!parsed.success) return parsed;
    await setup.makeFirstAdmin(parsed.data);
    try {
      await auth.api.signInEmail({ body: parsed.data, headers: await headers() });
    } catch (error) {
      // The account is there and the wizard goes on with its cookie. They sign in at the end.
      if (!(error instanceof APIError) || error.statusCode >= 500) await reportError(error, "setup");
    }
    revalidatePath(SETUP_PATH);
    return { success: true };
  });
}

export async function saveApp(formData: FormData): Promise<ActionResult> {
  return withSetupKey(setup.SETUP_STEPS.app, async () => {
    const parsed = parseForm(setupAppSchema, formData);
    if (!parsed.success) return parsed;
    const { name, audience, signup } = parsed.data;
    await setup.saveSetupApp({ name, multiTenant: audience === "customers", signupEnabled: signup === "anyone" });
    // The name is on every page.
    revalidatePath("/", "layout");
    return { success: true };
  });
}

async function sendTestTo(admin: { id: string; email: string } | null, email: EmailSettings | null): Promise<ActionResult> {
  if (!admin || !email) return { error: "Set up email first." };
  if (!(await checkRateLimit("test-email", admin.id)).allowed) return { error: "Too many test emails. Try again in 15 minutes, or finish without a test." };
  const reason = await sendTestEmail(admin.email, email);
  return reason ? { error: reason } : { success: true };
}

/** Saves the mail server and tries it. A failed test keeps what was saved, to correct it. */
export async function saveSetupEmail(formData: FormData): Promise<ActionResult> {
  return withSetupKey(setup.SETUP_STEPS.email, async (admin) => {
    const parsed = parseForm(emailSettingsSchema, formData);
    if (!parsed.success) return parsed;
    const plan = await planChange("email", parsed.data);
    if (plan.error !== undefined) return plan.field ? fieldError(plan.field, plan.error) : { error: plan.error };
    await saveSettings(plan.change);
    revalidatePath(SETUP_PATH);
    return sendTestTo(admin, toEmailSettings(plan.after));
  });
}

/** With what the environment sets. */
export async function sendSetupTest(): Promise<ActionResult> {
  return withSetupKey(setup.SETUP_STEPS.email, async (admin) => sendTestTo(admin, await getEmailSettings()));
}

/** "Skip" and "Finish": closes the wizard for good. */
export async function closeSetup(): Promise<ActionResult> {
  const result = await withSetupKey(setup.SETUP_STEPS.email, async (admin) => {
    await setup.finishSetup();
    if (admin) await logSecurity("setup.finished", admin);
    return { success: true };
  });
  if (result?.error) return result;
  (await cookies()).delete({ name: SETUP_COOKIE, path: SETUP_PATH });
  redirect("/dashboard");
}
