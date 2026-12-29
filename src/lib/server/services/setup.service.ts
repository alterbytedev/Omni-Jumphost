import "server-only";

import { createHash, randomBytes, randomUUID } from "node:crypto";
import { cache } from "react";
import { prisma } from "@/lib/server/prisma";
import { hashPassword } from "@/lib/server/password";
import { changeWithRules, RuleError, type Tx } from "@/lib/server/rules";
import { saveSettings } from "@/lib/server/settings";
import { getSiteConfig } from "@/lib/server/site-config";
import { MAX_NAME } from "@/lib/validation/user";
import { switchTenancy } from "./tenancy.service";

/**
 * Setting up a new app in the browser, at /setup. A secret link opens it for one browser, which then has a key
 * in a cookie. The database only holds hashes of both. Used by the wizard, `npm run setup:link` and the seed.
 */

/** Always the same id, so there is one row. */
const ID = "site";
const LINK_HOURS = 24;
export const SETUP_STEPS = { account: 1, app: 2, email: 3 } as const;
export type SetupStep = (typeof SETUP_STEPS)[keyof typeof SETUP_STEPS];
export const LINK_ENDED = "This link does not work any more. Make a new one.";

/** 32 random bytes, so a fast hash is enough: there is nothing to guess. */
const makeKey = () => randomBytes(32).toString("base64url");
const hash = (key: string) => createHash("sha256").update(key).digest("hex");

/** Finished, or it has a super admin whom the wizard did not make. */
export const isSetUp = cache(async (): Promise<boolean> => {
  const setup = await prisma.setup.findUnique({ where: { id: ID }, select: { finishedAt: true, adminId: true } });
  if (setup?.finishedAt) return true;
  return (await findOtherSuperAdmin(prisma, setup?.adminId)) !== null;
});

function findOtherSuperAdmin(db: Tx, adminId?: string | null) {
  return db.user.findFirst({ where: { superAdmin: true, ...(adminId && { id: { not: adminId } }) }, select: { id: true } });
}

/** A new key for the link. Ends the link before it, and the browser that used it. Null when the app is set up. */
export async function createSetupLink(): Promise<string | null> {
  if (await isSetUp()) return null;
  const key = makeKey();
  const change = { linkHash: hash(key), browserHash: null, expiresAt: new Date(Date.now() + LINK_HOURS * 3_600_000) };
  await prisma.setup.upsert({ where: { id: ID }, create: { id: ID, ...change }, update: change });
  return key;
}

/** Uses up the key of the link, and gives this browser a key of its own. Null for a key that is wrong, used or old. */
export async function openSetup(linkKey: string): Promise<{ browserKey: string; expiresAt: Date } | null> {
  if (await isSetUp()) return null;
  const browserKey = makeKey();
  const where = { id: ID, linkHash: hash(linkKey), finishedAt: null, expiresAt: { gt: new Date() } };
  // One statement: of two browsers at the same moment, one gets in.
  const [row] = await prisma.setup.updateManyAndReturn({ where, data: { linkHash: null, browserHash: hash(browserKey) } });
  return row?.expiresAt ? { browserKey, expiresAt: row.expiresAt } : null;
}

/** Where the browser with this key is, or null when it may not go on. */
export async function getSetupStep(browserKey: string | undefined): Promise<{ step: SetupStep; admin: { id: string; email: string } | null } | null> {
  if (!browserKey || (await isSetUp())) return null;
  const where = { id: ID, browserHash: hash(browserKey), finishedAt: null, expiresAt: { gt: new Date() } };
  const row = await prisma.setup.findFirst({ where, select: { step: true, adminId: true } });
  if (!row) return null;
  const admin = row.adminId ? await prisma.user.findUnique({ where: { id: row.adminId }, select: { id: true, email: true } }) : null;
  return { step: row.step as SetupStep, admin };
}

/** Saves that a step is done. Another request that did it first, holds the row: this one is then refused. */
async function leaveStep(tx: Tx, step: SetupStep, data: { step?: SetupStep; finishedAt?: Date; browserHash?: null; linkHash?: null }) {
  const { count } = await tx.setup.updateMany({ where: { id: ID, step, finishedAt: null }, data });
  if (count === 0) throw new RuleError("This step is done already. Load the page again.");
}

/** Step 1. There is one first admin, also when two requests arrive at the same moment. */
export async function makeFirstAdmin(account: { email: string; password: string }): Promise<void> {
  const passwordHash = await hashPassword(account.password);
  await changeWithRules(async (tx) => {
    await leaveStep(tx, SETUP_STEPS.account, { step: SETUP_STEPS.app });
    if (await findOtherSuperAdmin(tx)) throw new RuleError("There is an admin already. Sign in instead.");
    const adminId = await saveAdminAccount(tx, account.email, passwordHash);
    await tx.setup.update({ where: { id: ID }, data: { adminId } });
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

/** Step 2: the name, for whom the app is and who can sign up. */
export async function saveSetupApp({ name, multiTenant, signupEnabled }: { name: string; multiTenant: boolean; signupEnabled: boolean }): Promise<void> {
  // Makes the row when nobody opened a page yet.
  const { id } = await getSiteConfig();
  await changeWithRules(async (tx) => {
    await leaveStep(tx, SETUP_STEPS.app, { step: SETUP_STEPS.email });
    const { adminId } = await tx.setup.findUniqueOrThrow({ where: { id: ID } });
    if (!adminId) throw new RuleError("Make the admin first.");
    await giveTenant(tx, adminId, name, !multiTenant);
    await switchTenancy(tx, multiTenant);
    // After the switch, which has an opinion about it.
    await tx.siteConfig.update({ where: { id }, data: { signupEnabled } });
    await saveSettings({ APP_NAME: name }, tx);
  });
}

/** Closes the wizard for good, after step 3. */
export async function finishSetup(): Promise<void> {
  await changeWithRules((tx) => leaveStep(tx, SETUP_STEPS.email, closed()));
}

const closed = () => ({ finishedAt: new Date(), browserHash: null, linkHash: null });

/** For an app that got its admin in another way: the wizard never shows. */
export async function skipSetup(tx: Tx): Promise<void> {
  await tx.setup.upsert({ where: { id: ID }, create: { id: ID, ...closed() }, update: closed() });
}
