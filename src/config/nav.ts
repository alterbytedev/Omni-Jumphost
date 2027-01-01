import type { LucideIcon } from "lucide-react";
import {
  Bug,
  ShieldCheck,
  Building,
  Building2,
  History,
  ScrollText,
  HeartPulse,
  Server,
  SlidersHorizontal,
  UserRound,
  Users,
} from "lucide-react";
import type { TenantRole } from "@/lib/rbac/roles";

export interface NavItem {
  href: string;
  label: string;
  icon: LucideIcon;
  /** Opens the page, as `resource:action`. Every page under /dashboard needs one. */
  permission?: string;
  /** Lowest role in a tenant that can open it. Higher roles can too. Left out: only tenant admins. */
  from?: TenantRole;
  /** Only for super admins, the people who run the platform. No role in a tenant opens it. */
  platform?: boolean;
  /** What people can do on the page besides opening it: permission, its name on the Roles page, and the lowest role. */
  actions?: Readonly<Record<string, { label: string; from: TenantRole }>>;
  /** Shown next to the permission on the Roles page. */
  note?: string;
}

export interface NavSection {
  /** Heading above the items; also the first step of the breadcrumb. */
  label?: string;
  /** A part of Settings: one entry in the menu, its pages are tabs above the page. */
  settings?: boolean;
  items: readonly NavItem[];
}

/**
 * Every dashboard page, in menu order. Add a page here and the menu, the
 * breadcrumb, its permissions and the Roles page follow. `from` is the start:
 * super admins can change it on the Roles page. What they save points to the
 * permissions, so never rename one that is in use.
 */
const sections = [
  {
    items: [
      {
        href: "/dashboard/hosts",
        label: "All Hosts",
        icon: Server,
        permission: "hosts:connect",
        from: "operator",
        actions: {
          "hosts:manage": { label: "Add, change and delete hosts", from: "admin" },
          "hosts:grant": { label: "Make groups and give people access to hosts", from: "admin" },
        },
      },
      {
        href: "/dashboard/tenant/activity",
        label: "Recordings & logs",
        icon: History,
        permission: "tenant:activity",
        from: "admin",
        note: "Who connected where, the recorded sessions, and who changed what.",
        actions: {
          "sessions:watch": { label: "See and watch the running sessions of others", from: "admin" },
          "sessions:end": { label: "End the running session of someone", from: "admin" },
          "records:delete": { label: "Delete recordings and lines of the activity log", from: "admin" },
        },
      },
    ],
  },
  {
    settings: true,
    label: "Account",
    items: [
      {
        href: "/dashboard/tenant",
        label: "Tenant",
        icon: Building,
        permission: "tenant:read",
        from: "viewer",
        actions: {
          "tenant:manage": { label: "Manage people with a lower role, change the name", from: "admin" },
        },
      },
      {
        href: "/dashboard/settings",
        label: "Account settings",
        icon: UserRound,
        permission: "app:account",
        from: "viewer",
        note: "Without it, people cannot change their password while signed in.",
      },
      {
        href: "/dashboard/tenant/logs",
        label: "Logs",
        icon: ScrollText,
        permission: "tenant:activity",
        from: "admin",
      },
    ],
  },
  {
    settings: true,
    label: "Platform",
    items: [
      {
        href: "/dashboard/platform/tenants",
        label: "Tenants",
        icon: Building2,
        permission: "platform:tenants",
        platform: true,
      },
      {
        href: "/dashboard/platform/users",
        label: "Users",
        icon: Users,
        permission: "platform:users",
        platform: true,
      },
      {
        href: "/dashboard/platform/site",
        label: "Site settings",
        icon: SlidersHorizontal,
        permission: "platform:site",
        platform: true,
      },
      {
        href: "/dashboard/platform/health",
        label: "Health",
        icon: HeartPulse,
        permission: "platform:health",
        platform: true,
      },
      {
        href: "/dashboard/platform/errors",
        label: "Errors",
        icon: Bug,
        permission: "platform:errors",
        platform: true,
      },
      {
        href: "/dashboard/platform/security",
        label: "Security log",
        icon: ShieldCheck,
        permission: "platform:errors",
        platform: true,
      },
    ],
  },
] as const satisfies readonly NavSection[];

export const dashboardNav: readonly NavSection[] = sections;

type Item = (typeof sections)[number]["items"][number];
type DashboardItem = Extract<Item, { permission: string }>;
type ActionOf<T> = T extends { actions: infer Actions } ? keyof Actions & string : never;

/** Everything a role can allow. */
export type Permission = DashboardItem["permission"] | ActionOf<DashboardItem>;

/** Address of a page in the menu. */
export type DashboardPath = DashboardItem["href"];

/** Keeps the items the user may open. A section left without items is dropped. */
export function getVisibleNav(
  sections: readonly NavSection[],
  permissions: readonly string[]
): NavSection[] {
  return sections
    .map((section) => ({
      ...section,
      items: section.items.filter(
        ({ permission }) => !permission || permissions.includes(permission)
      ),
    }))
    .filter((section) => section.items.length > 0);
}

/**
 * The pages behind Settings, in the order of their tabs. With one team, who manages every user
 * has no use for the tab of the team: Users shows the same people.
 */
export const getSettingsItems = (sections: readonly NavSection[], multiTenant = true): NavItem[] => {
  const items = sections.filter(({ settings }) => settings).flatMap(({ items }) => items);
  const seesAll = items.some(({ permission }) => permission === "platform:users");
  return !multiTenant && seesAll ? items.filter(({ permission }) => permission !== "tenant:read") : items;
};

/** The current page: the item with the longest matching href, so a page inside another one wins. */
export function getCurrentNav(
  sections: readonly NavSection[],
  pathname: string
): { section?: string; item: NavItem } | undefined {
  return sections
    .flatMap(({ label, settings, items }) => items.map((item) => ({ section: settings ? "Settings" : label, item })))
    .filter(
      ({ item }) => pathname === item.href || pathname.startsWith(`${item.href}/`)
    )
    .sort((a, b) => b.item.href.length - a.item.href.length)[0];
}
