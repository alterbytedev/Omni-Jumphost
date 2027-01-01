import { Link } from "@/components/ui/link";
import { cn } from "@/lib/utils";

const TABS = [
  { href: "/dashboard/tenant/activity", label: "Recordings" },
  { href: "/dashboard/tenant/activity/log", label: "Activity log" },
] as const;

/** The two views of what happened: the recorded sessions, and the line by line log. */
export function ActivityTabs({ current }: { current: (typeof TABS)[number]["href"] }) {
  return (
    <nav aria-label="Recordings and logs" className="overflow-x-auto border-b border-border">
      <ul className="flex w-max">
        {TABS.map(({ href, label }) => (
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
