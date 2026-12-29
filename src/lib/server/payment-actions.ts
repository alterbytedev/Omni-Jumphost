"use server";

import { revalidatePath } from "next/cache";
import { parseForm } from "@/lib/forms";
import { paymentProviderSchema } from "@/lib/validation/payment";
import { withActionPermission, type ActionResult } from "./action-helpers";
import * as payments from "./services/payment.service";
import { logSecurity } from "./services/security-log.service";

export async function savePaymentProvider(formData: FormData): Promise<ActionResult> {
  return withActionPermission(["platform:site"], async (actor) => {
    const parsed = parseForm(paymentProviderSchema, formData);
    if (!parsed.success) return parsed;

    await payments.savePaymentProvider(parsed.data.paymentProvider);
    await logSecurity("site.changed", actor);
    revalidatePath("/dashboard", "layout");
    return { success: true };
  });
}
