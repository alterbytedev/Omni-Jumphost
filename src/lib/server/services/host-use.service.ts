import "server-only";

import type { Viewer } from "@/lib/server/services/grant.service";
import { findVisibleHost } from "@/lib/server/services/host.service";
import { prisma } from "@/lib/server/prisma";

/** What a person did with hosts: their favorites, and when each was last opened. */

export async function noteHostUse(tenantId: string, userId: string, hostId: string): Promise<void> {
  const lastAt = new Date();
  await prisma.hostUse.upsert({ where: { userId_hostId: { userId, hostId } }, create: { tenantId, userId, hostId, lastAt }, update: { lastAt } });
}

/** False for a host that this person may not see. */
export async function setFavorite(tenantId: string, viewer: Viewer, hostId: string, isFavorite: boolean): Promise<boolean> {
  if (!(await findVisibleHost(tenantId, viewer, hostId))) return false;
  const userId = viewer.userId;
  await prisma.hostUse.upsert({ where: { userId_hostId: { userId, hostId } }, create: { tenantId, userId, hostId, isFavorite }, update: { isFavorite } });
  return true;
}

/** Each host with what this person did with it. */
export async function addOwnUse<H extends { id: string }>(tenantId: string, userId: string, hosts: readonly H[]) {
  // All: one row for each host that this person used.
  const rows = await prisma.hostUse.findMany({ where: { tenantId, userId }, select: { hostId: true, isFavorite: true, lastAt: true } });
  const found = new Map(rows.map((row) => [row.hostId, row]));
  return hosts.map((host): H & { isFavorite?: boolean; lastOpenedAt?: Date } => {
    const use = found.get(host.id);
    return { ...host, ...(use?.isFavorite && { isFavorite: true }), ...(use?.lastAt && { lastOpenedAt: use.lastAt }) };
  });
}

/** When anyone last opened each host of the tenant, by id. Only for who manages hosts. */
export async function readLastUses(tenantId: string): Promise<Record<string, Date>> {
  const rows = await prisma.hostUse.groupBy({ by: ["hostId"], where: { tenantId, lastAt: { not: null } }, _max: { lastAt: true } });
  return Object.fromEntries(rows.map(({ hostId, _max }) => [hostId, _max.lastAt!]));
}
