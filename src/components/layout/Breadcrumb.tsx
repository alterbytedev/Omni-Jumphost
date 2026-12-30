"use client";

import { usePathname } from "next/navigation";
import { ChevronRight } from "lucide-react";
import { useTenantWords } from "@/components/providers/tenant-words-provider";
import { dashboardNav, getCurrentNav } from "@/config/nav";
import { getPageName } from "@/lib/tenant-words";

/** The head of the panel around a page: where the user is, read from the menu in `config/nav.ts`. */
export function Breadcrumb() {
  const words = useTenantWords();
  const current = getCurrentNav(dashboardNav, usePathname());
  if (!current) return null;

  return (
    <nav aria-label="Breadcrumb" className="flex h-9 min-w-0 shrink-0 items-center gap-1.5 rounded-t-lg border-b border-border bg-muted px-3 text-xs font-medium text-muted-foreground uppercase md:px-4 group-has-data-fill/app:hidden print:hidden">
      {current.section && (
        <>
          <span className="max-sm:hidden">{current.section}</span>
          <ChevronRight className="size-3.5 max-sm:hidden" aria-hidden="true" />
        </>
      )}
      <span className="truncate font-semibold text-foreground">{getPageName(current.item, words)}</span>
    </nav>
  );
}
