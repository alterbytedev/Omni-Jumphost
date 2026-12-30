import "server-only";

import { randomUUID } from "node:crypto";
import { cache } from "react";
import { siteConfig } from "@/config/site";
import { prisma } from "@/lib/server/prisma";
import { hashPassword } from "@/lib/server/password";
import { changeWithRules, RuleError, type Tx } from "@/lib/server/rules";
import { getSiteConfig } from "@/lib/server/site-config";
import { MAX_NAME } from "@/lib/validation/user";
import { switchTenancy } from "./tenancy.service";

/**
 * Setting up a new app in the browser, at /setup: as long as there is no super admin, whoever opens the app
 * makes the first account. Used by that page and by the seed.
 */

/** Always the same id, so there is one row. */
const ID = "site";

function findSuperAdmin(db: Tx) {
  return db.user.findFirst({ where: { superAdmin: true }, select: { id: true } });
}

/** Closed, or it has a super admin. */
export const isSetUp = cache(async (): Promise<boolean> => {
  const setup = await prisma.setup.findUnique({ where: { id: ID }, select: { finishedAt: true } });
  if (setup?.finishedAt) return true;
  return (await findSuperAdmin(prisma)) !== null;
});

/**
 * The first super admin, in an app for one team with sign-up closed. Both can be changed in Site settings.
 * There is one first admin, also when two requests arrive at the same moment.
 */
export async function makeFirstAdmin(account: { email: string; password: string }): Promise<void> {
  const passwordHash = await hashPassword(account.password);
  // Makes the row when nobody opened a page yet.
  const { id } = await getSiteConfig();
  await changeWithRules(async (tx) => {
    const setup = await tx.setup.findUnique({ where: { id: ID }, select: { finishedAt: true } });
    if (setup?.finishedAt || (await findSuperAdmin(tx))) throw new RuleError("There is an admin already. Sign in instead.");
    const adminId = await saveAdminAccount(tx, account.email, passwordHash);
    await giveTenant(tx, adminId, siteConfig.name, true);
    await switchTenancy(tx, false);
    await tx.siteConfig.update({ where: { id }, data: { signupEnabled: false } });
    await skipSetup(tx);
  });
}

/**
 * Makes a verified super admin. Someone may have signed up with this address first: then their password, second
 * step and passkeys go, and they are signed out, so that only whoever chose the new password gets in.
 */
export async function saveAdminAccount(tx: Tx, email: string, passwordHash: string): Promise<string> {
  const name = email.split("@")[0].slice(0, MAX_NAME) || "Admin";
  const account = { providerId: "credential", issuer: "local:credential", password: passwordHash };
  const existing = await tx.user.findFirst({ where: { email: { equals: email, mode: "insensitive" } }, select: { id: true } });
  const id = existing?.id ?? randomUUID();
  const isAdmin = { email, name, superAdmin: true, emailVerified: true, twoFactorEnabled: false };
  if (existing) {
    const own = { where: { userId: id } };
    await tx.session.deleteMany(own);
    await tx.twoFactor.deleteMany(own);
    await tx.passkey.deleteMany(own);
    // Also a sign-in through another website: it belongs to whoever was here first.
    await tx.account.deleteMany(own);
    await tx.user.update({ where: { id }, data: isAdmin });
  } else {
    await tx.user.create({ data: { id, ...isAdmin } });
  }
  await tx.account.create({ data: { id: randomUUID(), accountId: id, userId: id, ...account } });
  return id;
}

/**
 * A tenant with this person as its admin. Someone who is in one stays there. Never puts them in one that
 * exists: that can be of a customer. Only `isOneTeam` does, because then everyone works in the same one.
 */
export async function giveTenant(tx: Tx, userId: string, name: string, isOneTeam = false): Promise<void> {
  if (await tx.tenantMember.findUnique({ where: { userId }, select: { id: true } })) return;
  const first = isOneTeam ? await tx.tenant.findFirst({ orderBy: { createdAt: "asc" }, select: { id: true } }) : null;
  const { id: tenantId } = first ?? (await tx.tenant.create({ data: { name }, select: { id: true } }));
  await tx.tenantMember.create({ data: { userId, tenantId, role: "admin" } });
}

const closed = () => ({ finishedAt: new Date(), browserHash: null, linkHash: null });

/** Closes /setup for good. */
export async function skipSetup(tx: Tx): Promise<void> {
  await tx.setup.upsert({ where: { id: ID }, create: { id: ID, ...closed() }, update: closed() });
}
