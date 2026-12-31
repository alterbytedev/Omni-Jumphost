import "server-only";

import { APIError } from "better-auth";
import { headers } from "next/headers";
import { fieldError, type ActionResult } from "@/lib/forms";
import { auth } from "./better-auth";

/** Whether the person at the keyboard is the one who signed in. Counts towards the limit "own-password". */
export async function confirmOwnPassword(password: string): Promise<ActionResult> {
  try {
    await auth.api.verifyPassword({ body: { password }, headers: await headers() });
  } catch (error) {
    if (!(error instanceof APIError) || error.statusCode >= 500) throw error;
    return fieldError("password", error.statusCode === 429 ? error.message : "This is not your password");
  }
}
