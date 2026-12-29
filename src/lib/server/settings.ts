import "server-only";

import { cache } from "react";
import { connection } from "next/server";
import { generateVAPIDKeys } from "web-push";
import { env } from "@/config/env";
import { siteConfig } from "@/config/site";
import type { ConnectionStatus, SettingsStatus } from "@/lib/types";
import { prisma } from "./prisma";
import { reportError } from "./report-error";
import type { Tx } from "./rules";
import { decryptSecret, encryptSecret } from "./secret-box";

/**
 * What a super admin sets up in the dashboard: the app name, email, file storage and push notifications.
 * Everything reads it here. The environment wins, for a whole group at once: with a mix, a password from the
 * database could go to a server from the environment. Read again for each request, so a change works at once
 * on every server.
 */
const GROUPS = {
  email: { SMTP_HOST: "text", SMTP_PORT: "text", SMTP_USER: "text", SMTP_PASS: "secret", SMTP_FROM: "text" },
  storage: { R2_ACCOUNT_ID: "text", R2_ACCESS_KEY_ID: "text", R2_SECRET_ACCESS_KEY: "secret", R2_BUCKET_NAME: "text", R2_PUBLIC_URL: "optional" },
} as const;

type Groups = typeof GROUPS;
export type SettingGroup = keyof Groups;
type NameIn<G extends SettingGroup> = keyof Groups[G] & string;
type SettingName = NameIn<"email"> | NameIn<"storage">;
type SettingValues<G extends SettingGroup> = Partial<Record<NameIn<G>, string>>;

const SECRETS = new Set<string>(
  Object.values(GROUPS).flatMap((group) => Object.entries(group).flatMap(([name, kind]) => (kind === "secret" ? [name] : [])))
);
const APP_NAME = "APP_NAME";
/** Both keys in one row, so two servers can never save half of each pair. */
const PUSH_KEYS = "VAPID_KEYS";
const DEFAULT_SMTP_PORT = 587;

const readRows = cache(async () => {
  // All: one row for each setting, about ten.
  const rows = await prisma.appSetting.findMany();
  return new Map(rows.map(({ key, value }) => [key, value]));
});

/** The values of a group, where they come from, and what is wrong with them. Holds secrets: never send it to a browser. */
export async function readGroup<G extends SettingGroup>(group: G) {
  const kinds = Object.entries(GROUPS[group]) as [NameIn<G>, "text" | "secret" | "optional"][];
  const fromEnvironment = kinds.some(([name]) => env[name as SettingName] !== undefined);
  const rows = fromEnvironment ? new Map<string, string>() : await readRows();

  const values: SettingValues<G> = {};
  const unreadable: string[] = [];
  for (const [name, kind] of kinds) {
    const saved = fromEnvironment ? env[name as SettingName] : rows.get(name);
    if (saved === undefined) continue;
    const text = String(saved);
    const value = !fromEnvironment && kind === "secret" ? decryptSecret(name, text) : text;
    if (value === null) unreadable.push(name);
    else values[name] = value;
  }
  const isUsed = Object.keys(values).length + unreadable.length > 0;
  if (group === "email" && isUsed) (values as SettingValues<"email">).SMTP_PORT ??= String(DEFAULT_SMTP_PORT);
  const missing = isUsed ? kinds.flatMap(([name, kind]) => (kind === "optional" || name in values || unreadable.includes(name) ? [] : [name])) : [];
  const source: ConnectionStatus["source"] = fromEnvironment ? "environment" : isUsed ? "database" : "none";
  return { values, source, missing, unreadable, isComplete: isUsed && missing.length + unreadable.length === 0 };
}

export interface EmailSettings {
  host: string;
  port: number;
  user: string;
  password: string;
  from: string;
}

export function toEmailSettings({ SMTP_HOST, SMTP_PORT, SMTP_USER, SMTP_PASS, SMTP_FROM }: SettingValues<"email">): EmailSettings {
  return { host: SMTP_HOST ?? "", port: Number(SMTP_PORT), user: SMTP_USER ?? "", password: SMTP_PASS ?? "", from: SMTP_FROM ?? "" };
}

/** Null when email is not set up, or not completely. */
export async function getEmailSettings(): Promise<EmailSettings | null> {
  const { values, isComplete } = await readGroup("email");
  return isComplete ? toEmailSettings(values) : null;
}

/** Null when file storage is not set up, or not completely. */
export async function getStorageSettings() {
  const { values, isComplete } = await readGroup("storage");
  if (!isComplete) return null;
  return {
    accountId: values.R2_ACCOUNT_ID ?? "",
    accessKeyId: values.R2_ACCESS_KEY_ID ?? "",
    secretAccessKey: values.R2_SECRET_ACCESS_KEY ?? "",
    bucket: values.R2_BUCKET_NAME ?? "",
    publicUrl: values.R2_PUBLIC_URL,
  };
}

/** For text outside a page, such as an email. Also works in a timed job. */
export async function readAppName(): Promise<string> {
  try {
    return (await readRows()).get(APP_NAME) ?? siteConfig.name;
  } catch (error) {
    // The name is on every page, also on the one that says that something is wrong.
    await reportError(error, "settings");
    return siteConfig.name;
  }
}

/** For a page: made on request, or it would keep the name it had during the build. */
export async function getAppName(): Promise<string> {
  await connection();
  return readAppName();
}

/** Saves what is given and leaves the rest. Null removes a value. Part of a larger change: pass its `tx`. */
export async function saveSettings(change: Partial<Record<SettingName | typeof APP_NAME, string | null>>, tx?: Tx): Promise<void> {
  if (!tx) return prisma.$transaction((own) => saveSettings(change, own));
  const entries = Object.entries(change) as [string, string | null][];
  const removed = entries.flatMap(([key, value]) => (value === null ? [key] : []));
  await tx.appSetting.deleteMany({ where: { key: { in: removed } } });
  await Promise.all(
    entries.flatMap(([key, text]) => {
      if (text === null) return [];
      const value = SECRETS.has(key) ? encryptSecret(key, text) : text;
      return [tx.appSetting.upsert({ where: { key }, create: { key, value }, update: { value } })];
    })
  );
}

/** A secret belongs to this server. Another one: it is asked for again, so it is never sent there. */
const SECRET_OF = {
  email: { secret: "SMTP_PASS", server: ["SMTP_HOST", "SMTP_PORT"] },
  storage: { secret: "R2_SECRET_ACCESS_KEY", server: ["R2_ACCOUNT_ID", "R2_ACCESS_KEY_ID"] },
} as const;

export const SET_BY_ENVIRONMENT = "This is set by the environment. Change it there, then restart the app.";

type NewValues = Record<string, string | number | undefined>;

/**
 * What a form would change in a group, by name, and all its values after that, or why it may not. An empty secret keeps the saved one.
 * Does not save: the caller first asks for what it needs, such as the password of the person.
 */
export async function planChange(
  group: SettingGroup,
  data: NewValues
): Promise<{ change: Record<string, string | null>; after: Record<string, string>; error?: never } | { error: string; field?: string }> {
  const { values, source } = await readGroup(group);
  if (source === "environment") return { error: SET_BY_ENVIRONMENT };
  const before = values as Record<string, string | undefined>;
  const { secret, server } = SECRET_OF[group];
  if (!data[secret]) {
    if (before[secret] === undefined) return { error: "Enter it", field: secret };
    if (server.some((name) => String(data[name]) !== before[name])) {
      return { error: "Enter it again: the saved one belongs to the server that was set before", field: secret };
    }
  }
  const change = Object.fromEntries(
    Object.keys(GROUPS[group]).flatMap((name) => {
      const value = data[name] === undefined || data[name] === "" ? null : String(data[name]);
      if (name === secret && value === null) return [];
      return value === (before[name] ?? null) ? [] : [[name, value]];
    })
  );
  const after = Object.entries({ ...before, ...change }).filter((entry): entry is [string, string] => typeof entry[1] === "string");
  return { change, after: Object.fromEntries(after) };
}

export async function removeGroup(group: SettingGroup): Promise<void> {
  await saveSettings(Object.fromEntries(Object.keys(GROUPS[group]).map((name) => [name, null])));
}

/** The push services write here when something is wrong. Apple refuses an address on localhost. */
function getPushSubject(): string {
  if (env.APP_URL.startsWith("https:")) return env.APP_URL;
  const { hostname } = new URL(env.APP_URL);
  return `mailto:push@${hostname.includes(".") && !/^[\d.]+$/.test(hostname) ? hostname : "example.com"}`;
}

const makePair = () => encryptSecret(PUSH_KEYS, JSON.stringify(generateVAPIDKeys()));

/**
 * The keys that sign push notifications. Makes them the first time. Null when they cannot be read any more:
 * a new pair ends push on every device, so a super admin decides that.
 */
export async function getPushKeys(): Promise<{ publicKey: string; privateKey: string; subject: string } | null> {
  const { VAPID_PUBLIC_KEY: publicKey, VAPID_PRIVATE_KEY: privateKey, VAPID_SUBJECT: subject } = env;
  if (publicKey && privateKey && subject) return { publicKey, privateKey, subject };
  let saved = (await readRows()).get(PUSH_KEYS);
  if (!saved) {
    // Two servers at the same moment: the first one saves, and both read that pair.
    await prisma.appSetting.createMany({ data: [{ key: PUSH_KEYS, value: makePair() }], skipDuplicates: true });
    saved = (await prisma.appSetting.findUniqueOrThrow({ where: { key: PUSH_KEYS } })).value;
  }
  const text = decryptSecret(PUSH_KEYS, saved);
  return text === null ? null : { ...(JSON.parse(text) as { publicKey: string; privateKey: string }), subject: getPushSubject() };
}

/** Every device has to turn on push again: the browser ties it to the keys. */
export async function replacePushKeys(): Promise<void> {
  const value = makePair();
  await prisma.$transaction([
    prisma.appSetting.upsert({ where: { key: PUSH_KEYS }, create: { key: PUSH_KEYS, value }, update: { value } }),
    prisma.pushSubscription.deleteMany(),
  ]);
}

async function getStatus(group: SettingGroup): Promise<ConnectionStatus> {
  const { values, source, missing, unreadable, isComplete } = await readGroup(group);
  const shown = Object.fromEntries(Object.entries(values).filter(([name]) => !SECRETS.has(name))) as Record<string, string>;
  return { source, missing, unreadable, isComplete, values: shown };
}

/** For the screen. Never holds a secret, only whether it is there. */
export async function getSettingsStatus(): Promise<SettingsStatus> {
  const [appName, email, storage, rows] = await Promise.all([readAppName(), getStatus("email"), getStatus("storage"), readRows()]);
  const pushPair = rows.get(PUSH_KEYS);
  return {
    appName,
    email,
    storage,
    push: { fromEnvironment: Boolean(env.VAPID_PUBLIC_KEY), isUnreadable: pushPair !== undefined && decryptSecret(PUSH_KEYS, pushPair) === null },
  };
}
