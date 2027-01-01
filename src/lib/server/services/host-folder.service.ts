import "server-only";

import { allFolders, inFolder, markOf, parentFolder, type FolderColor, type FolderMark } from "@/lib/host-folders";
import { prisma } from "@/lib/server/prisma";
import { logActivity, type ActivityContext } from "@/lib/server/services/activity.service";
import type { FolderMarkInput } from "@/lib/validation/host";

/** Folders of hosts. A host and a grant name their folder by its path, so a new name is written in all three. */

const MOST_PATH = 200;

/** The made ones and the ones that hosts are in. */
export async function listFolders(tenantId: string): Promise<string[]> {
  const [made, used] = await Promise.all([
    // All: a team has some hundreds of folders at most.
    prisma.hostFolder.findMany({ where: { tenantId }, select: { path: true } }),
    prisma.host.findMany({ where: { tenantId }, select: { folder: true }, distinct: ["folder"] }),
  ]);
  return allFolders([...made.map(({ path }) => path), ...used.map(({ folder }) => folder)]);
}

export async function createFolder(ctx: ActivityContext, parent: string, name: string): Promise<"saved" | "taken" | "missing" | "long"> {
  const tenantId = ctx.tenant.id;
  const folders = await listFolders(tenantId);
  if (parent && !folders.includes(parent)) return "missing";
  const path = parent ? `${parent}/${name}` : name;
  if (path.length > MOST_PATH) return "long";
  if (folders.includes(path)) return "taken";
  await prisma.hostFolder.createMany({ data: [{ tenantId, path }], skipDuplicates: true });
  await logActivity(ctx, "folder.created", `made the folder “${path}”`);
  return "saved";
}

/** The marks of folders that have any. */
async function readMarks(tenantId: string, paths?: string[]): Promise<Record<string, FolderMark>> {
  // All: one row a folder, as in `listFolders`.
  const rows = await prisma.hostFolder.findMany({ where: { tenantId, ...(paths && { path: { in: paths } }), OR: [{ color: { not: "" } }, { production: true }] }, select: { path: true, color: true, production: true } });
  return Object.fromEntries(rows.map(({ path, color, production }) => [path, { ...(color && { color: color as FolderColor }), ...(production && { isProduction: true }) }]));
}

/**
 * Each host with the marks of its folders, and the marks by folder. Who does not manage hosts gets only those
 * on the way to a host of theirs: a name of a folder is not for everyone.
 */
export async function markHosts<H extends { folder: string }>(tenantId: string, hosts: readonly H[], canManage: boolean) {
  const marks = await readMarks(tenantId, canManage ? undefined : allFolders(hosts.map(({ folder }) => folder)));
  return { marks, hosts: hosts.map((host): H & FolderMark => ({ ...host, ...markOf(host.folder, marks) })) };
}

export async function markFolder(ctx: ActivityContext, path: string, { color, isProduction }: FolderMarkInput): Promise<"saved" | "missing"> {
  const tenantId = ctx.tenant.id;
  if (!(await listFolders(tenantId)).includes(path)) return "missing";
  const data = { color, production: isProduction };
  await prisma.hostFolder.upsert({ where: { tenantId_path: { tenantId, path } }, create: { tenantId, path, ...data }, update: data });
  await logActivity(ctx, "folder.marked", `marked the folder “${path}”: ${color || "no color"}, ${isProduction ? "production" : "not production"}`);
  return "saved";
}

/** With all that is in it, and its grants. */
export async function renameFolder(ctx: ActivityContext, path: string, name: string): Promise<"saved" | "taken" | "missing" | "long"> {
  const tenantId = ctx.tenant.id;
  const folders = await listFolders(tenantId);
  if (!folders.includes(path)) return "missing";
  const parent = parentFolder(path);
  const next = parent ? `${parent}/${name}` : name;
  if (next === path) return "saved";
  if (folders.includes(next)) return "taken";
  const moved = folders.filter((folder) => inFolder(folder, path)).map((folder) => [folder, next + folder.slice(path.length)] as const);
  if (moved.some(([, to]) => to.length > MOST_PATH)) return "long";
  const marks = await readMarks(tenantId, moved.map(([from]) => from));
  await prisma.$transaction([
    prisma.hostFolder.deleteMany({ where: { tenantId, path: { in: moved.map(([from]) => from) } } }),
    prisma.hostFolder.createMany({ data: moved.map(([from, to]) => ({ tenantId, path: to, color: marks[from]?.color ?? "", production: marks[from]?.isProduction ?? false })), skipDuplicates: true }),
    ...moved.flatMap(([from, to]) => [
      prisma.host.updateMany({ where: { tenantId, folder: from }, data: { folder: to } }),
      prisma.hostGrant.updateMany({ where: { tenantId, folder: from }, data: { folder: to } }),
    ]),
  ]);
  await logActivity(ctx, "folder.renamed", `renamed the folder “${path}” to “${next}”`);
  return "saved";
}

/** How many hosts are in this folder, and in the folders in it. */
export async function countHostsIn(tenantId: string, path: string): Promise<number> {
  return prisma.host.count({ where: { tenantId, OR: [{ folder: path }, { folder: { startsWith: `${path}/` } }] } });
}

/**
 * The folder with all in it: folders, hosts and the access given on them. Access goes too, else a new folder of
 * this name would get it. The ids of the deleted hosts, or null when the folder is not there.
 */
export async function deleteFolder(ctx: ActivityContext, path: string): Promise<string[] | null> {
  const tenantId = ctx.tenant.id;
  const folders = await listFolders(tenantId);
  if (!folders.includes(path)) return null;
  const inside = { OR: [{ folder: path }, { folder: { startsWith: `${path}/` } }] };
  // All: what one folder holds.
  const hosts = await prisma.host.findMany({ where: { tenantId, ...inside }, select: { id: true } });
  await prisma.$transaction([
    prisma.host.deleteMany({ where: { tenantId, id: { in: hosts.map(({ id }) => id) } } }),
    prisma.hostFolder.deleteMany({ where: { tenantId, path: { in: folders.filter((folder) => inFolder(folder, path)) } } }),
    prisma.hostGrant.deleteMany({ where: { tenantId, ...inside } }),
  ]);
  await logActivity(ctx, "folder.deleted", `deleted the folder “${path}”${hosts.length ? ` with ${hosts.length === 1 ? "1 host" : `${hosts.length} hosts`} in it` : ""}`);
  return hosts.map(({ id }) => id);
}
