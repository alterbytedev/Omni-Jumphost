import "server-only";

import { allFolders, inFolder, parentFolder } from "@/lib/host-folders";
import { prisma } from "@/lib/server/prisma";
import { logActivity, type ActivityContext } from "@/lib/server/services/activity.service";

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
  await prisma.$transaction([
    prisma.hostFolder.deleteMany({ where: { tenantId, path: { in: moved.map(([from]) => from) } } }),
    prisma.hostFolder.createMany({ data: moved.map(([, to]) => ({ tenantId, path: to })), skipDuplicates: true }),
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
