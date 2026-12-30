"use server";

import { revalidatePath } from "next/cache";
import { fieldError, parseForm, type ActionResult } from "@/lib/forms";
import { withActionPermission } from "@/lib/server/action-helpers";
import * as service from "@/lib/server/services/grant.service";
import { getActiveTenant } from "@/lib/server/tenant";
import type { AccessInfo } from "@/lib/types";
import { grantSchema, grantTargetSchema, groupSchema, type GrantTarget } from "@/lib/validation/grant";
import type { AuthUser } from "./auth";

const MISSING = "This does not exist any more.";
const NAME_USED = "This name is used already.";

/** The hosts in the menu of every page follow the grants. */
const refresh = () => revalidatePath("/dashboard", "layout");

const context = async (user: AuthUser) => ({ tenant: await getActiveTenant(user), user });

export async function createGroup(formData: FormData): Promise<ActionResult> {
  return withActionPermission(["hosts:grant"], async (user) => {
    const parsed = parseForm(groupSchema, formData);
    if (!parsed.success) return parsed;
    if ((await service.createGroup(await context(user), parsed.data)) === "name") return fieldError("name", NAME_USED);
    refresh();
    return { success: true };
  });
}

/** Used with `bind(null, id)`. The id is not trusted: the tenant decides what can be changed. */
export async function updateGroup(id: string, formData: FormData): Promise<ActionResult> {
  return withActionPermission(["hosts:grant"], async (user) => {
    const parsed = parseForm(groupSchema, formData);
    if (!parsed.success) return parsed;
    const result = await service.updateGroup(await context(user), id, parsed.data);
    if (result === "missing") return { error: MISSING };
    if (result === "name") return fieldError("name", NAME_USED);
    refresh();
    return { success: true };
  });
}

export async function deleteGroup(id: string): Promise<ActionResult> {
  return withActionPermission(["hosts:grant"], async (user) => {
    if (!(await service.deleteGroup(await context(user), id))) return { error: MISSING };
    refresh();
    return { success: true };
  });
}

/** Fetched when the panel opens. */
export async function loadAccess(target: GrantTarget): Promise<ActionResult<AccessInfo>> {
  return withActionPermission(["hosts:grant"], async (user) => {
    const parsed = grantTargetSchema.safeParse(target);
    const access = parsed.success ? await service.readAccess((await getActiveTenant(user)).id, parsed.data) : null;
    return access ? { success: true, data: access } : { error: MISSING };
  });
}

export async function addGrant(target: GrantTarget, formData: FormData): Promise<ActionResult> {
  return withActionPermission(["hosts:grant"], async (user) => {
    const where = grantTargetSchema.safeParse(target);
    if (!where.success) return { error: MISSING };
    const parsed = parseForm(grantSchema, formData);
    if (!parsed.success) return parsed;
    const result = await service.addGrant(await context(user), where.data, parsed.data);
    if (result === "missing") return { error: MISSING };
    if (result === "who") return fieldError("who", "Choose a person or a group of this tenant");
    refresh();
    return { success: true };
  });
}

export async function removeGrant(grantId: string): Promise<ActionResult> {
  return withActionPermission(["hosts:grant"], async (user) => {
    if (!(await service.removeGrant(await context(user), grantId))) return { error: MISSING };
    refresh();
    return { success: true };
  });
}
