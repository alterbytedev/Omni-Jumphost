import "server-only";

import type { Prisma } from "@/generated/prisma";
import type { Permission } from "@/lib/rbac";
import { prisma } from "@/lib/server/prisma";
import { logActivity, type ActivityContext } from "@/lib/server/services/activity.service";
import type { AccessInfo, GroupRow } from "@/lib/types";
import type { GrantInput, GrantTarget, GroupInput } from "@/lib/validation/grant";

/**
 * Who may see and open which host. This is the one place that decides it. Every query names the tenant.
 */

/** A person who looks. `seesAll`: they manage hosts or access, and need no grant. */
export interface Viewer {
  userId: string;
  seesAll: boolean;
}

export const seesAllHosts = (permissions: readonly Permission[]): boolean =>
  permissions.includes("hosts:manage") || permissions.includes("hosts:grant");

/** The grants that count now for a person: their own, and those of their groups. */
const grantsOf = (tenantId: string, userId: string): Prisma.HostGrantWhereInput => ({
  tenantId,
  AND: [
    { OR: [{ member: { userId } }, { group: { members: { some: { member: { userId } } } } }] },
    { OR: [{ until: null }, { until: { gt: new Date() } }] },
  ],
});

/** What to add to the `where` of a query for hosts. Nothing granted: no host. */
export async function visibleTo(tenantId: string, { userId, seesAll }: Viewer): Promise<Prisma.HostWhereInput> {
  if (seesAll) return {};
  // All: one person's grants in one tenant.
  const grants = await prisma.hostGrant.findMany({ where: grantsOf(tenantId, userId), select: { hostId: true, folder: true } });
  const hostIds = grants.flatMap(({ hostId }) => (hostId ? [hostId] : []));
  const folders = [...new Set(grants.flatMap(({ folder }) => (folder ? [folder] : [])))];
  return {
    OR: [
      ...(hostIds.length ? [{ id: { in: hostIds } }] : []),
      ...(folders.length ? [{ folder: { in: folders } }] : []),
      // And the folders below them.
      ...folders.map((folder) => ({ folder: { startsWith: `${folder}/` } })),
    ],
  };
}

/** The folder itself and the ones it is in: `a/b/c`, `a/b`, `a`. */
const upwards = (folder: string): string[] => folder.split("/").map((_, at, parts) => parts.slice(0, at + 1).join("/")).filter(Boolean);

export async function listGroups(tenantId: string): Promise<GroupRow[]> {
  // All: the groups of a tenant are few, and the page shows each.
  const groups = await prisma.peopleGroup.findMany({
    where: { tenantId },
    select: { id: true, name: true, members: { select: { memberId: true, member: { select: { user: { select: { name: true } } } } } } },
    orderBy: { name: "asc" },
  });
  return groups.map(({ id, name, members }) => ({
    id, name,
    memberIds: members.map(({ memberId }) => memberId),
    memberNames: members.map(({ member }) => member.user.name).sort((a, b) => a.localeCompare(b)),
  }));
}

/** The people of the tenant, to choose from. */
export async function listPeople(tenantId: string): Promise<{ id: string; name: string; email: string }[]> {
  // All: the people of one tenant, to choose from.
  const members = await prisma.tenantMember.findMany({
    where: { tenantId },
    select: { id: true, user: { select: { name: true, email: true } } },
    orderBy: { user: { name: "asc" } },
  });
  return members.map(({ id, user }) => ({ id, ...user }));
}

/** Only members of this tenant: an id of someone else is left out. */
const ownMembers = async (tenantId: string, ids: readonly string[]) =>
  // All: only the ids that were chosen.
  prisma.tenantMember.findMany({ where: { tenantId, id: { in: [...ids] } }, select: { id: true } });

/** "name" when another group has it. */
export async function createGroup(ctx: ActivityContext, { name, memberIds }: GroupInput): Promise<"saved" | "name"> {
  const tenantId = ctx.tenant.id;
  if (await prisma.peopleGroup.findFirst({ where: { tenantId, name }, select: { id: true } })) return "name";
  const members = await ownMembers(tenantId, memberIds);
  await prisma.peopleGroup.create({ data: { tenantId, name, members: { create: members.map(({ id }) => ({ tenantId, memberId: id })) } } });
  await logActivity(ctx, "group.created", `made the group “${name}” with ${members.length} people`);
  return "saved";
}

export async function updateGroup(ctx: ActivityContext, id: string, { name, memberIds }: GroupInput): Promise<"saved" | "name" | "missing"> {
  const tenantId = ctx.tenant.id;
  const group = await prisma.peopleGroup.findFirst({ where: { id, tenantId }, select: { id: true } });
  if (!group) return "missing";
  if (await prisma.peopleGroup.findFirst({ where: { tenantId, name, id: { not: id } }, select: { id: true } })) return "name";
  const members = await ownMembers(tenantId, memberIds);
  await prisma.$transaction([
    prisma.peopleGroup.updateMany({ where: { id, tenantId }, data: { name } }),
    prisma.peopleGroupMember.deleteMany({ where: { groupId: id, tenantId } }),
    prisma.peopleGroupMember.createMany({ data: members.map((member) => ({ tenantId, groupId: id, memberId: member.id })) }),
  ]);
  await logActivity(ctx, "group.updated", `changed the group “${name}”, now ${members.length} people`);
  return "saved";
}

export async function deleteGroup(ctx: ActivityContext, id: string): Promise<boolean> {
  const tenantId = ctx.tenant.id;
  const group = await prisma.peopleGroup.findFirst({ where: { id, tenantId }, select: { name: true } });
  if (!group) return false;
  await prisma.peopleGroup.deleteMany({ where: { id, tenantId } });
  await logActivity(ctx, "group.deleted", `deleted the group “${group.name}”`);
  return true;
}

/** What people call the target of a grant. Null when the tenant has no such host or folder. */
async function nameTarget(tenantId: string, target: GrantTarget): Promise<string | null> {
  if ("hostId" in target) {
    const host = await prisma.host.findFirst({ where: { id: target.hostId, tenantId }, select: { name: true } });
    return host && `the host “${host.name}”`;
  }
  const inside = await prisma.host.findFirst({ where: { tenantId, OR: [{ folder: target.folder }, { folder: { startsWith: `${target.folder}/` } }] }, select: { id: true } });
  return inside && `the folder “${target.folder}”`;
}

/** The grants of a host or folder, also those that come from a folder above, and who can get one. */
export async function readAccess(tenantId: string, target: GrantTarget): Promise<AccessInfo | null> {
  if (!(await nameTarget(tenantId, target))) return null;
  const host = "hostId" in target ? await prisma.host.findFirst({ where: { id: target.hostId, tenantId }, select: { folder: true } }) : null;
  const folders = upwards("folder" in target ? target.folder : (host?.folder ?? ""));
  const [grants, groups, people] = await Promise.all([
    // All: the grants of one host and the folders above it.
    prisma.hostGrant.findMany({
      where: { tenantId, OR: [...("hostId" in target ? [{ hostId: target.hostId }] : []), { folder: { in: folders } }] },
      select: { id: true, hostId: true, folder: true, until: true, group: { select: { name: true } }, member: { select: { user: { select: { name: true } } } } },
      orderBy: { createdAt: "asc" },
    }),
    listGroups(tenantId),
    listPeople(tenantId),
  ]);
  return {
    grants: grants.map(({ id, folder, until, group, member }) => ({
      id,
      who: group ? `Group ${group.name}` : (member?.user.name ?? ""),
      until,
      /** Set when it is changed somewhere else: on a folder above. */
      from: folder && !("folder" in target && folder === target.folder) ? folder : null,
    })),
    groups: groups.map(({ id, name }) => ({ id, name })),
    people,
  };
}

/** "missing": no such host or folder. "who": no such person or group in this tenant. */
export async function addGrant(ctx: ActivityContext, target: GrantTarget, { who, until }: GrantInput): Promise<"saved" | "missing" | "who"> {
  const tenantId = ctx.tenant.id;
  const what = await nameTarget(tenantId, target);
  if (!what) return "missing";
  const [kind, id = ""] = who.split(":");
  const name = kind === "group"
    ? (await prisma.peopleGroup.findFirst({ where: { id, tenantId }, select: { name: true } }))?.name
    : (await prisma.tenantMember.findFirst({ where: { id, tenantId }, select: { user: { select: { email: true } } } }))?.user.email;
  if (name === undefined) return "who";
  const data = { tenantId, ...target, ...(kind === "group" ? { groupId: id } : { memberId: id }) };
  // A second grant of the same takes the place of the first: one end date each.
  await prisma.$transaction([
    prisma.hostGrant.deleteMany({ where: { ...data, tenantId } }),
    // The last day counts as a whole.
    prisma.hostGrant.create({ data: { ...data, tenantId, createdBy: ctx.user.email, until: until ? new Date(Date.parse(until) + 86_400_000) : null } }),
  ]);
  await logActivity(ctx, "grant.added", `gave ${kind === "group" ? `the group “${name}”` : name} access to ${what}${until ? ` until ${until}` : ""}`);
  return "saved";
}

export async function removeGrant(ctx: ActivityContext, grantId: string): Promise<boolean> {
  const tenantId = ctx.tenant.id;
  const grant = await prisma.hostGrant.findFirst({
    where: { id: grantId, tenantId },
    select: { folder: true, host: { select: { name: true } }, group: { select: { name: true } }, member: { select: { user: { select: { email: true } } } } },
  });
  if (!grant) return false;
  await prisma.hostGrant.deleteMany({ where: { id: grantId, tenantId } });
  const who = grant.group ? `the group “${grant.group.name}”` : grant.member?.user.email;
  await logActivity(ctx, "grant.removed", `removed the access of ${who} to ${grant.host ? `the host “${grant.host.name}”` : `the folder “${grant.folder}”`}`);
  return true;
}
