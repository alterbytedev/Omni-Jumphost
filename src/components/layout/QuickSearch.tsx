"use client";

import { useEffect, useState, useSyncExternalStore, useTransition } from "react";
import { usePathname, useRouter } from "next/navigation";
import { LogOut, Search } from "lucide-react";
import { PROTOCOL_ICONS } from "@/components/dashboard/hosts/protocol-icons";
import { connectSession, showInAddress } from "@/components/dashboard/hosts/session-store";
import { Button, CommandPalette, Kbd, LoadingBar, type CommandItem } from "@/components/ui";
import { useTenantWords } from "@/components/providers/tenant-words-provider";
import { dashboardNav, getVisibleNav } from "@/config/nav";
import { useSignOut } from "@/hooks/use-sign-out";
import type { Permission } from "@/lib/rbac";
import type { HostInfo } from "@/lib/types";
import type { HostProtocol } from "@/lib/validation/host";
import { getPageName } from "@/lib/tenant-words";

/** As many of the last opened hosts stand on top. */
const RECENT = 5;

/** Favorites first, then the last opened, then the rest: each host once. */
export function groupHosts(hosts: readonly HostInfo[]): { host: HostInfo; group: string }[] {
  const favorites = hosts.filter(({ isFavorite }) => isFavorite);
  const recent = hosts
    .filter(({ isFavorite, lastOpenedAt }) => !isFavorite && lastOpenedAt)
    .sort((a, b) => b.lastOpenedAt!.getTime() - a.lastOpenedAt!.getTime())
    .slice(0, RECENT);
  const above = new Set([...favorites, ...recent]);
  return [
    ...favorites.map((host) => ({ host, group: "Favorites" })),
    ...recent.map((host) => ({ host, group: "Recent" })),
    ...hosts.filter((host) => !above.has(host)).map((host) => ({ host, group: "Hosts" })),
  ];
}

const never = () => () => {};
const isMac = () => /Mac|iPhone|iPad/.test(navigator.userAgent);

/** Connects to any host, or opens any page of the menu, by name with Ctrl+K or ⌘K. New pages in `config/nav.ts` are in it by themselves. */
export function QuickSearch({ userPermissions, hosts = [] }: { userPermissions: readonly Permission[]; hosts?: readonly HostInfo[] }) {
  const pathname = usePathname();
  const words = useTenantWords();
  const router = useRouter();
  const [open, setOpen] = useState(false);
  const [pending, startTransition] = useTransition();
  const { signOut } = useSignOut();
  const mac = useSyncExternalStore(never, isMac, () => false);

  useEffect(() => {
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key.toLowerCase() !== "k" || !(event.metaKey || event.ctrlKey) || event.shiftKey || event.altKey) return;
      // In an editor these keys make a link.
      if (event.defaultPrevented) return;
      event.preventDefault();
      // Not on top of a form or question that is open.
      if (!document.querySelector("dialog[open]")) setOpen(true);
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, []);

  const items: CommandItem[] = [
    ...groupHosts(hosts).map(({ host: { id, label, folder, type }, group }) => ({
      id: `host-${id}`,
      label,
      icon: PROTOCOL_ICONS[type as HostProtocol],
      group,
      keywords: `${folder} ${type}`,
      onSelect: () => {
        connectSession(id);
        if (pathname === "/dashboard/hosts") showInAddress(id);
        else startTransition(() => router.push(`/dashboard/hosts?host=${id}`));
      },
    })),
    ...getVisibleNav(dashboardNav, userPermissions).flatMap(({ label: group = "Pages", items: pages }) =>
      pages.map(({ href, icon, ...page }) => ({
        id: href.replaceAll("/", "-"),
        label: getPageName(page, words),
        icon,
        group,
        onSelect: () => startTransition(() => router.push(href)),
      }))
    ),
    { id: "sign-out", label: "Sign out", icon: LogOut, group: "Account", keywords: "log out leave", onSelect: signOut },
  ];

  return (
    <>
      {pending && <LoadingBar />}
      <Button variant="outline" aria-keyshortcuts="Control+K Meta+K" className="text-muted-foreground max-md:ml-auto max-md:w-8 max-md:px-0 md:order-last md:w-full md:justify-start md:group-data-collapsed/side:w-6 md:group-data-collapsed/side:px-0 pointer-coarse:max-md:w-10" onClick={() => setOpen(true)}>
        <Search />
        <span className="max-md:sr-only md:group-data-collapsed/side:sr-only">Jump to…</span>
        <span className="ml-auto max-md:hidden md:group-data-collapsed/side:hidden"><Kbd>{mac ? "⌘K" : "Ctrl K"}</Kbd></span>
      </Button>
      <CommandPalette open={open} onOpenChange={setOpen} title="Go to" placeholder="Host or page" items={items} />
    </>
  );
}
