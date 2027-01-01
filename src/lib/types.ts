import type { FolderColor } from "@/lib/host-folders";
import type { Prisma } from "@/generated/prisma";
import type { Rank, TenantRole } from "@/lib/rbac";

export type SiteConfig = Prisma.SiteConfigGetPayload<Record<string, never>>;
/** How email or file storage is set up, for the screen. Never holds a secret. */
export interface ConnectionStatus {
  source: "environment" | "database" | "none";
  /** By the name in the environment, such as SMTP_HOST. Without the secret. */
  values: Record<string, string>;
  missing: string[];
  /** Saved with another BETTER_AUTH_SECRET. */
  unreadable: string[];
  isComplete: boolean;
}

export interface SettingsStatus {
  appName: string;
  email: ConnectionStatus;
  storage: ConnectionStatus;
  push: { fromEnvironment: boolean; isUnreadable: boolean };
}

export type UserSummary = Prisma.UserGetPayload<{
  select: {
    id: true;
    name: true;
    email: true;
    superAdmin: true;
    emailVerified: true;
    createdAt: true;
    updatedAt: true;
    membership: { select: { role: true; tenant: { select: { name: true } } } };
  };
}>;

/** One line of the error list. Built by `listErrorPage`, shown by `ErrorTable`. */
export interface ErrorIssueRow {
  id: string;
  name: string;
  message: string;
  location: string | null;
  route: string | null;
  count: number;
  lastSeenAt: Date;
  resolved: boolean;
}

export type BackgroundTaskStatus = "running" | "paused" | "succeeded" | "failed" | "cancelled";

/** One line of `TaskList`. Built by `listTasks`. */
export interface BackgroundTaskRow {
  id: string;
  title: string;
  status: BackgroundTaskStatus;
  done: number;
  total: number;
  error: string | null;
  /** False for work of another system. */
  canPause: boolean;
  createdAt: Date;
}

/** A host as a browser may see it: never its address, username or password. */
export interface HostInfo {
  id: string;
  label: string;
  /** Folders in the menu, with a slash between them. Empty: at the top. */
  folder: string;
  type: string;
  oldAlgorithms: boolean;
  /** What the person types to connect, when the host has no saved password. `both`: the username too. */
  asksLogin?: "password" | "both";
  /** From its folder: a color to tell it apart, and whether it is production. */
  color?: FolderColor;
  isProduction?: boolean;
  /** Chosen by this person, and when they last opened it. */
  isFavorite?: boolean;
  lastOpenedAt?: Date;
  /** A session with it is recorded: people are told before they connect. */
  isRecorded?: boolean;
  /** Its public browser runs. `canDisable`: this person started it, or may manage hosts. */
  running?: { canDisable: boolean };
}

/** The tenant that a request works in, with the role of the person in it. */
export interface ActiveTenant {
  id: string;
  name: string;
  role: TenantRole;
  /** The role, or "super-admin". Show this one, and ask it who may be managed. */
  rank: Rank;
  /** The zone that screens show times in. */
  timeZone: string;
}

export interface TenantMemberRow {
  id: string;
  name: string;
  email: string;
  role: TenantRole;
  rank: Rank;
  /** Names of the groups they are in. */
  groups: string[];
}

/** An invitation as the invited person sees it. */
export interface InviteForMe {
  id: string;
  role: TenantRole;
  tenantName: string;
}

/** One tenant as a super admin sees it. */
export interface TenantRow {
  id: string;
  name: string;
  createdAt: Date;
  memberCount: number;
  admins: string[];
  /** Open invitations for an admin. */
  invitedAdmins: string[];
}

/** One line under the bell. */
export interface NotificationRow {
  id: string;
  title: string;
  text: string | null;
  href: string | null;
  isRead: boolean;
  createdAt: Date;
}

/** The same record as the browser gets it from an API route: JSON has no dates. */
export type FromApi<T> = { [Key in keyof T]: T[Key] extends Date ? string : T[Key] };

/** A group of people, as the Groups page shows it. */
export interface GroupRow {
  id: string;
  name: string;
  memberIds: string[];
  memberNames: string[];
}

/** Who has access to a host or folder, and who can get it. */
export interface AccessInfo {
  /** `from`: the folder above that gives it. Null: given here. */
  grants: { id: string; who: string; until: Date | null; from: string | null }[];
  groups: { id: string; name: string }[];
  people: { id: string; name: string; email: string }[];
}

/** A saved SSH key, without the private part. `hosts`: how many sign in with it. */
export interface SshKeyInfo {
  id: string;
  name: string;
  publicKey: string;
  hosts: number;
}

/** Who a host showed to be, by fingerprint. `changed`: another key that was refused. */
export interface KnownHostKey {
  type: string;
  fingerprint: string;
  since: string;
  changed?: { type: string; fingerprint: string; seen: string };
}

/** A session that the gateway holds open now, as an admin sees it. */
export interface RunningSession {
  id: string;
  who: string;
  host: string;
  type: string;
  notes: string;
  since: Date;
  idleSeconds: number;
  /** Always-on: it stays when its person leaves. */
  kept: boolean;
  /** The last lines of a terminal, only for who may watch. */
  preview?: string;
}
