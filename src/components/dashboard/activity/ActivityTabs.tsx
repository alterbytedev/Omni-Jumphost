import { Link } from "@/components/ui/link";
import { cn } from "@/lib/utils";

const TABS = [
  { href: "/dashboard/tenant/activity", label: "Recordings" },
  { href: "/dashboard/tenant/activity/log", label: "Activity log" },
  { href: "/dashboard/tenant/activity/live", label: "Live" },
] as const;

/** The views of what happens: the recorded sessions, the line by line log, and for `canWatch` the screens of now. */
export function ActivityTabs({ current, canWatch }: { current: (typeof TABS)[number]["href"]; canWatch: boolean }) {
  return (
    <nav aria-label="Recordings and logs" className="overflow-x-auto border-b border-border">
      <ul className="flex w-max">
        {TABS.filter(({ label }) => canWatch || label !== "Live").map(({ href, label }) => (
          <li key={href}>
            <Link
              href={href}
              aria-current={href === current ? "page" : undefined}
              className={cn(
                "flex h-8 items-center border-b-2 px-3 whitespace-nowrap outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-inset pointer-coarse:h-11",
                href === current ? "border-primary font-medium text-primary" : "border-transparent text-muted-foreground hover:bg-accent hover:text-foreground"
              )}
            >
              {label}
            </Link>
          </li>
        ))}
      </ul>
    </nav>
  );
}
