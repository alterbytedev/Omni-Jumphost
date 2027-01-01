"use server";

import { revalidatePath } from "next/cache";
import { parseForm, type ActionResult } from "@/lib/forms";
import { withActionPermission } from "@/lib/server/action-helpers";
import type { AuthUser } from "@/lib/server/auth";
import { confirmOwnPassword } from "@/lib/server/confirm-password";
import * as service from "@/lib/server/services/cleanup.service";
import { getActiveTenant } from "@/lib/server/tenant";
import { cleanupSchema, type Cleanup } from "@/lib/validation/cleanup";
import { passwordConfirmSchema } from "@/lib/validation/user";

/** Each deletion takes the password of who does it: it cannot be undone. */
async function cleanUp<T>(what: Cleanup, formData: FormData, run: (ctx: { tenant: Awaited<ReturnType<typeof getActiveTenant>>; user: AuthUser }, chosen: Cleanup) => Promise<T>): Promise<ActionResult<T>> {
  return withActionPermission(["tenant:activity", "records:delete"], async (user): Promise<ActionResult<T>> => {
    // Else the log would name someone who did not do it.
    if (user.impersonated) return { error: "You cannot delete while you look as someone else" };
    const chosen = cleanupSchema.safeParse(what);
    if (!chosen.success) return { error: "Choose what to delete" };
    const parsed = parseForm(passwordConfirmSchema, formData);
    if (!parsed.success) return parsed;
    const refused = await confirmOwnPassword(parsed.data.password);
    if (refused) return { error: refused.error, fieldErrors: refused.fieldErrors };
    const data = await run({ tenant: await getActiveTenant(user), user }, chosen.data);
    revalidatePath("/dashboard/tenant/activity", "layout");
    return { success: true, data };
  });
}

/** Used with `bind(null, what)`. */
export async function deleteRecordings(what: Cleanup, formData: FormData): Promise<ActionResult<{ deleted: number; kept: number }>> {
  return cleanUp(what, formData, service.deleteRecordings);
}

/** Used with `bind(null, what)`. */
export async function deleteActivity(what: Cleanup, formData: FormData): Promise<ActionResult<number>> {
  return cleanUp(what, formData, (ctx, chosen) => service.deleteActivity(ctx, chosen, ctx.tenant.timeZone));
}
