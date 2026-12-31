"use server";

import { APIError } from "better-auth";
import { revalidatePath } from "next/cache";
import { headers } from "next/headers";
import type { z } from "zod";
import { fieldError, parseForm } from "@/lib/forms";
import { recordingSettingSchema, storageSchema } from "@/lib/validation/recording";
import { appNameSchema, emailChangeSchema, storageChangeSchema } from "@/lib/validation/settings";
import { passwordConfirmSchema } from "@/lib/validation/user";
import { withActionPermission, type ActionResult } from "./action-helpers";
import { auth } from "./better-auth";
import type { AuthUser } from "./auth";
import { sendTestEmail } from "./email";
import { checkRateLimit } from "./rate-limit";
import { saveRecordingSetting } from "./services/recording-settings.service";
import { readStorage, saveStorage, testStorage } from "./services/recording-storage.service";
import { RuleError } from "./rules";
import { logSecurity } from "./services/security-log.service";
import * as settings from "./settings";

const SITE = "/dashboard/platform/site";

/** Whether the person at the keyboard is the one who signed in. Counts towards the limit "own-password". */
async function confirmOwnPassword(password: string): Promise<ActionResult> {
  try {
    await auth.api.verifyPassword({ body: { password }, headers: await headers() });
  } catch (error) {
    if (!(error instanceof APIError) || error.statusCode >= 500) throw error;
    return fieldError("password", error.statusCode === 429 ? error.message : "This is not your password");
  }
}

async function saved(actor: AuthUser, detail: string): Promise<ActionResult> {
  // Names only, never a value.
  await logSecurity("settings.changed", actor, { detail });
  revalidatePath(SITE);
  return { success: true };
}

async function saveGroup(actor: AuthUser, group: settings.SettingGroup, schema: z.ZodObject, formData: FormData): Promise<ActionResult> {
  const parsed = parseForm(schema, formData);
  if (!parsed.success) return parsed;
  const { password, ...data } = parsed.data as Record<string, string | undefined>;
  const plan = await settings.planChange(group, data);
  if (plan.error !== undefined) return plan.field ? fieldError(plan.field, plan.error) : { error: plan.error };
  const refused = await confirmOwnPassword(password ?? "");
  if (refused) return refused;
  const names = Object.keys(plan.change);
  if (names.length === 0) return { success: true };
  await settings.saveSettings(plan.change);
  return saved(actor, names.join(", "));
}

export async function saveAppName(formData: FormData): Promise<ActionResult> {
  return withActionPermission(["platform:site"], async (actor) => {
    const parsed = parseForm(appNameSchema, formData);
    if (!parsed.success) return parsed;
    await settings.saveSettings({ APP_NAME: parsed.data.name });
    await logSecurity("site.changed", actor, { detail: "App name" });
    // It is on every page.
    revalidatePath("/", "layout");
    return { success: true };
  });
}

export async function setRecording(change: unknown): Promise<ActionResult> {
  return withActionPermission(["platform:site"], async (actor) => {
    const parsed = recordingSettingSchema.safeParse(change);
    if (!parsed.success) return { error: "This setting does not exist" };
    const { kind, isOn } = parsed.data;
    await saveRecordingSetting(kind, isOn);
    return saved(actor, `Recording of ${kind} sessions ${isOn ? "on" : "off"}`);
  });
}

export async function saveEmailSettings(formData: FormData): Promise<ActionResult> {
  return withActionPermission(["platform:site"], (actor) => saveGroup(actor, "email", emailChangeSchema, formData));
}

export async function saveStorageSettings(formData: FormData): Promise<ActionResult> {
  return withActionPermission(["platform:site"], (actor) => saveGroup(actor, "storage", storageChangeSchema, formData));
}

/** Takes email or file storage away. */
export async function removeConnection(group: settings.SettingGroup, formData: FormData): Promise<ActionResult> {
  return withActionPermission(["platform:site"], async (actor) => {
    if (group !== "email" && group !== "storage") return { error: "Choose what to remove." };
    const parsed = parseForm(passwordConfirmSchema, formData);
    if (!parsed.success) return parsed;
    if ((await settings.readGroup(group)).source === "environment") return { error: settings.SET_BY_ENVIRONMENT };
    const refused = await confirmOwnPassword(parsed.data.password);
    if (refused) return refused;
    await settings.removeGroup(group);
    return saved(actor, group === "email" ? "Removed email" : "Removed file storage");
  });
}

export async function makePushKeys(formData: FormData): Promise<ActionResult> {
  return withActionPermission(["platform:site"], async (actor) => {
    const parsed = parseForm(passwordConfirmSchema, formData);
    if (!parsed.success) return parsed;
    if ((await settings.getSettingsStatus()).push.fromEnvironment) return { error: settings.SET_BY_ENVIRONMENT };
    const refused = await confirmOwnPassword(parsed.data.password);
    if (refused) return refused;
    await settings.replacePushKeys();
    return saved(actor, "New push keys");
  });
}

/** To the super admin who asks, with what is saved. */
export async function sendTestEmailToMe(): Promise<ActionResult> {
  return withActionPermission(["platform:site"], async (actor) => {
    const email = await settings.getEmailSettings();
    if (!email) return { error: "Set up email first." };
    if (!(await checkRateLimit("test-email", actor.id)).allowed) return { error: "Too many test emails. Try again in 15 minutes." };
    const reason = await sendTestEmail(actor.email, email);
    return reason ? { error: reason } : { success: true };
  });
}

/** Tests the storage and saves it only when that works. */
export async function saveRecordingStorage(formData: FormData): Promise<ActionResult> {
  return withActionPermission(["platform:site"], async (actor) => {
    const parsed = parseForm(storageSchema, formData);
    if (!parsed.success) return parsed;
    const refused = await confirmOwnPassword(parsed.data.password);
    if (refused) return refused;
    try {
      await saveStorage(parsed.data);
    } catch (error) {
      if (!(error instanceof RuleError)) throw error;
      return { error: error.message };
    }
    await logSecurity("settings.changed", actor, { detail: "Recording storage" });
    revalidatePath("/dashboard/tenant/logs");
    return { success: true };
  });
}

/** Writes and removes a small file on the saved storage. */
export async function testRecordingStorage(): Promise<ActionResult> {
  return withActionPermission(["platform:site"], async () => {
    const storage = await readStorage();
    if (!storage) return { error: "No storage is set." };
    try {
      await testStorage(storage);
    } catch (error) {
      if (!(error instanceof RuleError)) throw error;
      return { error: error.message };
    }
    return { success: true };
  });
}
