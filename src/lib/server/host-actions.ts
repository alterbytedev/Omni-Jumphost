"use server";

import { revalidatePath } from "next/cache";
import { env } from "@/config/env";
import { fieldError, parseForm, type ActionResult } from "@/lib/forms";
import { withActionPermission } from "@/lib/server/action-helpers";
import { listPublicBrowsers, removePublicBrowser } from "@/lib/server/browser-runner";
import { confirmOwnPassword } from "@/lib/server/confirm-password";
import { getPermissions } from "@/lib/server/permissions";
import { reportError } from "@/lib/server/report-error";
import { logActivity } from "@/lib/server/services/activity.service";
import { seesAllHosts } from "@/lib/server/services/grant.service";
import * as importService from "@/lib/server/services/host-import.service";
import * as hostKeyService from "@/lib/server/services/host-key.service";
import * as useService from "@/lib/server/services/host-use.service";
import * as folderService from "@/lib/server/services/host-folder.service";
import * as service from "@/lib/server/services/host.service";
import * as keyService from "@/lib/server/services/ssh-key.service";
import { getActiveTenant } from "@/lib/server/tenant";
import { hasVault } from "@/lib/server/vault";
import { canAskLogin, folderMarkSchema, folderSchema, hostSchema, isBrowser, sshKeySchema, type HostDetails } from "@/lib/validation/host";
import { importHostsSchema } from "@/lib/validation/host-import";
import { passwordConfirmSchema } from "@/lib/validation/user";
import type { KnownHostKey, SshKeyInfo } from "@/lib/types";
import type { AuthUser } from "./auth";

const FOLDER_PROBLEMS = {
  taken: "A folder with this name is here already",
  missing: "This folder does not exist any more",
  long: "The path of the folder gets longer than 200 characters",
} as const;
const MISSING = "This host does not exist any more.";
const NO_GATEWAY = "The jump host does not answer.";
const NO_KEY = "This key does not exist any more";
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
    const hasKey = parsed.data.protocol === "ssh" && Boolean(parsed.data.sshKeyId);
    const asks = parsed.data.askLogin && canAskLogin(parsed.data.protocol);
    if (!password && !hasKey && !asks && parsed.data.protocol !== "telnet" && !isBrowser(parsed.data.protocol)) return fieldError("password", "Enter the password");
    if (!hasVault()) return { error: NO_VAULT };
    const id = await service.createHost(await context(user), { ...parsed.data, password: isBrowser(parsed.data.protocol) ? "" : (password ?? "") });
    if (!id) return fieldError("sshKeyId", NO_KEY);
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
    const ctx = await context(user);
    const result = await service.updateHost(ctx, id, parsed.data);
    if (result === "missing") return { error: MISSING };
    if (result === "password") return fieldError("password", "Enter the password again: the login changes, or goes to another place");
    if (result === "key") return fieldError("sshKeyId", NO_KEY);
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

/** For the part about the host key under the form of a host. */
export async function loadHostKey(id: string): Promise<ActionResult<{ key: KnownHostKey | null }>> {
  return withActionPermission(["hosts:manage"], async (user) => {
    const found = await hostKeyService.readHostKey((await getActiveTenant(user)).id, id);
    if (found === "missing") return { error: MISSING };
    return found === "unreachable" ? { error: NO_GATEWAY } : { success: true, data: found };
  });
}

/** Only the key with this fingerprint, which the person looked at. */
export async function trustHostKey(id: string, fingerprint: string): Promise<ActionResult> {
  return withActionPermission(["hosts:manage"], async (user) => {
    const result = await hostKeyService.trustHostKey(await context(user), id, fingerprint);
    if (result === "missing") return { error: MISSING };
    if (result === "unreachable") return { error: NO_GATEWAY };
    if (result === "changed") return { error: "The key changed again. Look at the new one first." };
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

/** The hosts of a CSV file that the person pasted or chose. */
export async function importCsvHosts(formData: FormData): Promise<ActionResult> {
  return withActionPermission(["hosts:manage"], async (user) => {
    const parsed = parseForm(importHostsSchema, formData);
    if (!parsed.success) return parsed;
    if (!hasVault()) return { error: NO_VAULT };
    const result = await importService.importCsv(await context(user), parsed.data.csv);
    if ("error" in result) return { error: result.error };
    if (!result.added) return { error: "All of these hosts are here already." };
    refresh();
    return { success: true };
  });
}

/** For the list of folders in the form of a host. */
export async function loadFolders(): Promise<ActionResult<string[]>> {
  return withActionPermission(["hosts:manage"], async (user) => ({ success: true, data: await folderService.listFolders((await getActiveTenant(user)).id) }));
}

/** Used with `bind(null, parent)`: "" is the top. */
export async function addFolder(parent: string, formData: FormData): Promise<ActionResult> {
  return withActionPermission(["hosts:manage"], async (user) => {
    const parsed = parseForm(folderSchema, formData);
    if (!parsed.success) return parsed;
    const result = await folderService.createFolder(await context(user), parent, parsed.data.name);
    if (result !== "saved") return fieldError("name", FOLDER_PROBLEMS[result]);
    refresh();
    return { success: true };
  });
}

/** Used with `bind(null, path)`. */
export async function renameFolder(path: string, formData: FormData): Promise<ActionResult> {
  return withActionPermission(["hosts:manage"], async (user) => {
    const parsed = parseForm(folderSchema, formData);
    if (!parsed.success) return parsed;
    const result = await folderService.renameFolder(await context(user), path, parsed.data.name);
    if (result !== "saved") return fieldError("name", FOLDER_PROBLEMS[result]);
    refresh();
    return { success: true };
  });
}

/** For the own list of a person. The id is not trusted: only a host that they see. */
export async function setFavorite(id: string, isFavorite: boolean): Promise<ActionResult> {
  return withActionPermission(["hosts:connect"], async (user) => {
    const [tenant, permissions] = await Promise.all([getActiveTenant(user), getPermissions(user)]);
    const viewer = { userId: user.id, seesAll: seesAllHosts(permissions) };
    if (!(await useService.setFavorite(tenant.id, viewer, id, isFavorite === true))) return { error: "This host does not exist" };
    refresh();
    return { success: true };
  });
}

/** Used with `bind(null, path)`. */
export async function markFolder(path: string, formData: FormData): Promise<ActionResult> {
  return withActionPermission(["hosts:manage"], async (user) => {
    const parsed = parseForm(folderMarkSchema, formData);
    if (!parsed.success) return parsed;
    if ((await folderService.markFolder(await context(user), path, parsed.data)) !== "saved") return { error: FOLDER_PROBLEMS.missing };
    refresh();
    return { success: true };
  });
}

/** A folder with hosts in it takes the password of who deletes it. An empty one only the confirmation. */
export async function deleteFolder(path: string, formData: FormData): Promise<ActionResult> {
  return withActionPermission(["hosts:manage"], async (user) => {
    const ctx = await context(user);
    if (await folderService.countHostsIn(ctx.tenant.id, path)) {
      const parsed = parseForm(passwordConfirmSchema, formData);
      if (!parsed.success) return parsed;
      const refused = await confirmOwnPassword(parsed.data.password);
      if (refused) return refused;
    }
    const hosts = await folderService.deleteFolder(ctx, path);
    if (!hosts) return { error: FOLDER_PROBLEMS.missing };
    await Promise.all(hosts.map((id) => dropBrowser(ctx.tenant.id, id)));
    refresh();
    return { success: true };
  });
}

/** For the list of keys in the form of a host. */
export async function loadSshKeys(): Promise<ActionResult<SshKeyInfo[]>> {
  return withActionPermission(["hosts:manage"], async (user) => ({ success: true, data: await keyService.listSshKeys((await getActiveTenant(user)).id) }));
}

/** The public key comes back, to put on a host. The private key never does. */
export async function addSshKey(formData: FormData): Promise<ActionResult<{ id: string; publicKey: string }>> {
  return withActionPermission(["hosts:manage"], async (user) => {
    const parsed = parseForm(sshKeySchema, formData);
    if (!parsed.success) return parsed;
    if (!hasVault()) return { error: NO_VAULT };
    const result = await keyService.createSshKey(await context(user), parsed.data);
    if (result === "taken") return fieldError("name", "A key with this name is here already");
    if (result === "unreadable") return fieldError("privateKey", "This key cannot be read. Check the key and its passphrase");
    refresh();
    return { success: true, data: result };
  });
}

export async function deleteSshKey(id: string): Promise<ActionResult> {
  return withActionPermission(["hosts:manage"], async (user) => {
    if (!(await keyService.deleteSshKey(await context(user), id))) return { error: "A host still uses this key, or it is gone already." };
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
