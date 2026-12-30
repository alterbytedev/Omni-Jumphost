"use server";

import { requireVerifiedAuth } from "@/lib/server/auth";
import { closeSecondStepNotice } from "@/lib/server/services/second-step-notice.service";

/** Closes the own note about the second step, for good. */
export async function closeSecondStepNoticeAction(): Promise<void> {
  const user = await requireVerifiedAuth();
  if (!user.impersonated) await closeSecondStepNotice(user.id);
}
