"use server";

import { revalidatePath } from "next/cache";
import { parseForm, type ActionResult } from "@/lib/forms";
import { withActionPermission } from "@/lib/server/action-helpers";
import { endRunningSession, watchRunningSession } from "@/lib/server/services/live-session.service";
import { getActiveTenant } from "@/lib/server/tenant";
import { endSessionSchema } from "@/lib/validation/session";

/** Used with `bind(null, id)`. The id is not trusted: only a session of the own tenant ends. */
export async function endSession(id: string, formData: FormData): Promise<ActionResult> {
  return withActionPermission(["sessions:end"], async (user) => {
    const parsed = parseForm(endSessionSchema, formData);
    if (!parsed.success) return parsed;
    const result = await endRunningSession({ tenant: await getActiveTenant(user), user }, id, parsed.data.reason);
    revalidatePath("/dashboard/tenant/activity", "layout");
    if (result === "gone") return { error: "This session has already ended" };
    if (result === "unreachable") return { error: "The jump host does not answer" };
    return { success: true };
  });
}

/** The id is not trusted: only a session of the own tenant is watched. */
export async function watchSession(id: string): Promise<ActionResult<{ ticket: string; type: string }>> {
  return withActionPermission(["sessions:watch"], async (user) => {
    // Else the log would name someone who did not look.
    if (user.impersonated) return { error: "You cannot watch while you look as someone else" };
    const result = await watchRunningSession({ tenant: await getActiveTenant(user), user }, id);
    if (result === "gone") return { error: "This session has already ended" };
    if (result === "unreachable") return { error: "The jump host does not answer" };
    return { success: true, data: result };
  });
}
