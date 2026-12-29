import type { MetadataRoute } from "next";
import { env } from "@/config/env";

// See robots.ts.
export const dynamic = "force-dynamic";

/** The public pages of the site. Add a page here when it should be found by search engines. */
const PUBLIC_PAGES: { path: string; priority: number }[] = [
  // home:start
  { path: "/home", priority: 1 },
  { path: "/home/userguide", priority: 0.6 },
  // home:end
];

export default function sitemap(): MetadataRoute.Sitemap {
  const base = env.APP_URL.replace(/\/$/, "");
  return PUBLIC_PAGES.map(({ path, priority }) => ({ url: `${base}${path}`, changeFrequency: "weekly", priority }));
}
