"use server";

import { revalidatePath } from "next/cache";
import { env } from "@/config/env";
import { fieldError, parseForm, type ActionResult } from "@/lib/forms";
import { withActionPermission } from "@/lib/server/action-helpers";
import * as service from "@/lib/server/services/host.service";
import { getActiveTenant } from "@/lib/server/tenant";
import { hasVault } from "@/lib/server/vault";
import { hostSchema, isBrowser, type HostDetails } from "@/lib/validation/host";
import type { AuthUser } from "./auth";

const MISSING = "This host does not exist any more.";
const NO_VAULT = "VAULT_KEY is not set, so a password cannot be saved. See docs/guide/getting-started.md.";

/** The menu on every page lists the hosts. */
const refresh = () => revalidatePath("/dashboard", "layout");

const context = async (user: AuthUser) => ({ tenant: await getActiveTenant(user), user });

export async function addHost(formData: FormData): Promise<ActionResult> {
  return withActionPermission(["hosts:manage"], async (user) => {
    const parsed = parseForm(hostSchema, formData);
    if (!parsed.success) return parsed;
    const { password } = parsed.data;
    if (!password && parsed.data.protocol !== "telnet" && !isBrowser(parsed.data.protocol)) return fieldError("password", "Enter the password");
    if (!hasVault()) return { error: NO_VAULT };
    await service.createHost(await context(user), { ...parsed.data, password: isBrowser(parsed.data.protocol) ? "" : (password ?? "") });
    refresh();
    return { success: true };
  });
}

/** Used with `bind(null, id)`. The id is not trusted: the tenant decides what can be changed. */
export async function updateHost(id: string, formData: FormData): Promise<ActionResult> {
  return withActionPermission(["hosts:manage"], async (user) => {
    const parsed = parseForm(hostSchema, formData);
    if (!parsed.success) return parsed;
    if (parsed.data.password && !hasVault()) return { error: NO_VAULT };
    const result = await service.updateHost(await context(user), id, parsed.data);
    if (result === "missing") return { error: MISSING };
    if (result === "password") return fieldError("password", "Enter the password again: the login goes to another place");
    refresh();
    return { success: true };
  });
}

export async function deleteHost(id: string): Promise<ActionResult> {
  return withActionPermission(["hosts:manage"], async (user) => {
    if (!(await service.deleteHost(await context(user), id))) return { error: MISSING };
    refresh();
    return { success: true };
  });
}

/** The address and username are only fetched when the form opens. */
export async function loadHost(id: string): Promise<ActionResult<HostDetails>> {
  return withActionPermission(["hosts:manage"], async (user) => {
    const details = await service.readHost((await getActiveTenant(user)).id, id);
    return details ? { success: true, data: details } : { error: MISSING };
  });
}

export async function importHosts(): Promise<ActionResult> {
  return withActionPermission(["hosts:manage"], async (user) => {
    if (!hasVault()) return { error: NO_VAULT };
    await service.importHosts(await context(user), env.targets);
    refresh();
    return { success: true };
  });
}
