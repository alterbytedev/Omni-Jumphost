"use server";

import type { ActionResult } from "@/lib/forms";
import { terminalPrefsSchema, type TerminalPrefs } from "@/lib/validation/terminal";
import { isImpersonated, requireVerifiedAuth } from "./auth";
import * as service from "./services/preference.service";

/** No permission: everyone chooses how their own terminals look. */
export async function loadTerminalPrefs(): Promise<ActionResult<TerminalPrefs>> {
  const user = await requireVerifiedAuth();
  return { success: true, data: await service.readTerminalPrefs(user.id) };
}

export async function saveTerminalPrefs(prefs: TerminalPrefs): Promise<ActionResult> {
  const user = await requireVerifiedAuth();
  // Who looks as someone else does not change how that person's screen looks.
  if (await isImpersonated()) return { success: true };
  const parsed = terminalPrefsSchema.safeParse(prefs);
  if (!parsed.success) return { error: parsed.error.issues[0].message };
  await service.saveTerminalPrefs(user.id, parsed.data);
  return { success: true };
}
