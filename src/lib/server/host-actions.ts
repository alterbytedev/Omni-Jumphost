"use server";

import { revalidatePath } from "next/cache";
import { env } from "@/config/env";
import { fieldError, parseForm, type ActionResult } from "@/lib/forms";
import { withActionPermission } from "@/lib/server/action-helpers";
import { listPublicBrowsers, removePublicBrowser } from "@/lib/server/browser-runner";
import { getPermissions } from "@/lib/server/permissions";
import { reportError } from "@/lib/server/report-error";
import { logActivity } from "@/lib/server/services/activity.service";
import { seesAllHosts } from "@/lib/server/services/grant.service";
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

const NO_RUNNER = "The browser service does not answer.";

/** After a host went, or is no public browser any more. The change is made already, so a failure is only reported. */
const dropBrowser = (tenantId: string, hostId: string) =>
  removePublicBrowser(tenantId, hostId).catch((error: unknown) => reportError(error, "browser-runner"));

export async function addHost(formData: FormData): Promise<ActionResult> {
  return withActionPermission(["hosts:manage"], async (user) => {
    const parsed = parseForm(hostSchema, formData);
    if (!parsed.success) return parsed;
    const { password } = parsed.data;
    const hasKey = parsed.data.protocol === "ssh" && Boolean(parsed.data.privateKey);
    if (!password && !hasKey && parsed.data.protocol !== "telnet" && !isBrowser(parsed.data.protocol)) return fieldError("password", "Enter the password");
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
    if ((parsed.data.password || parsed.data.privateKey) && !hasVault()) return { error: NO_VAULT };
    const ctx = await context(user);
    const result = await service.updateHost(ctx, id, parsed.data);
    if (result === "missing") return { error: MISSING };
    if (result === "password") return fieldError("password", "Enter the password again: the login changes, or goes to another place");
    if (result === "key") return fieldError("privateKey", "Paste the key again, or remove it: the login goes to another place");
    if (parsed.data.protocol !== "browser-public") await dropBrowser(ctx.tenant.id, id);
    refresh();
    return { success: true };
  });
}

export async function deleteHost(id: string): Promise<ActionResult> {
  return withActionPermission(["hosts:manage"], async (user) => {
    const ctx = await context(user);
    if (!(await service.deleteHost(ctx, id))) return { error: MISSING };
    await dropBrowser(ctx.tenant.id, id);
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

/** Removes the public browser of a host. For who started it, and who may manage hosts. */
export async function disableBrowser(hostId: string): Promise<ActionResult> {
  return withActionPermission(["hosts:connect"], async (user) => {
    const ctx = await context(user);
    const tenantId = ctx.tenant.id;
    const permissions = await getPermissions(user);
    const host = await service.findVisibleHost(tenantId, { userId: user.id, seesAll: seesAllHosts(permissions) }, hostId);
    if (!host) return { error: MISSING };
    try {
      const running = (await listPublicBrowsers(tenantId)).find((browser) => browser.hostId === hostId);
      if (running) {
        if (running.startedBy !== user.id && !permissions.includes("hosts:manage")) {
          return { error: "Only who started it, or an admin, can disable this browser." };
        }
        await removePublicBrowser(tenantId, hostId);
        await logActivity(ctx, "browser.disabled", `disabled the public browser “${host.name}”`);
      }
    } catch (error) {
      await reportError(error, "browser-runner");
      return { error: NO_RUNNER };
    }
    refresh();
    return { success: true };
  });
}
