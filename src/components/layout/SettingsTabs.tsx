"use client";

import { usePathname } from "next/navigation";
import { useTenantWords } from "@/components/providers/tenant-words-provider";
import { Link } from "@/components/ui/link";
import { dashboardNav, getCurrentNav, getSettingsItems, getVisibleNav } from "@/config/nav";
import type { Permission } from "@/lib/rbac";
import { getPageName } from "@/lib/tenant-words";
import { cn } from "@/lib/utils";

/** The pages behind the one Settings entry of the menu, as tabs above each of them. */
export function SettingsTabs({ userPermissions }: { userPermissions: readonly Permission[] }) {
  const words = useTenantWords();
  const pathname = usePathname();
  const items = getSettingsItems(getVisibleNav(dashboardNav, userPermissions), words.multiTenant);
  const found = getCurrentNav(dashboardNav, pathname)?.item;
  // A page under the hidden tab of the team, such as Groups, belongs to Users then.
  const isHidden = found?.permission === "tenant:read" && !items.some(({ href }) => href === found.href);
  const currentHref = isHidden ? "/dashboard/platform/users" : found?.href;
  if (!items.some(({ href }) => href === currentHref)) return null;

  return (
    <nav aria-label="Settings" className="shrink-0 overflow-x-auto border-b border-border px-1 md:px-2 print:hidden">
      <ul className="flex w-max">
        {items.map((item) => (
          <li key={item.href}>
            <Link
              href={item.href}
              aria-current={item.href === currentHref ? "page" : undefined}
              className={cn(
                "flex h-8 items-center border-b-2 px-2 whitespace-nowrap outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-inset pointer-coarse:h-11",
                item.href === currentHref ? "border-primary font-medium text-primary" : "border-transparent hover:bg-accent"
              )}
            >
              {getPageName(item, words)}
            </Link>
          </li>
        ))}
      </ul>
    </nav>
  );
}
