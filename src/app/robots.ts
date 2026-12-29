import type { MetadataRoute } from "next";
import { env } from "@/config/env";

// Asked for at run time: an image or build made elsewhere does not know the address of this site.
export const dynamic = "force-dynamic";

/** Public pages may be found; the dashboard, the API, sign-in and pages for one group of people may not. */
export default function robots(): MetadataRoute.Robots {
  return {
    rules: {
      userAgent: "*",
      allow: "/",
      disallow: [
        "/dashboard", "/api", "/sso", "/login", "/signup", "/welcome", "/forbidden", "/verify-email", "/reset-password", "/forgot-password",
        // samples:start
        "/survey",
        // samples:end
      ],
    },
    sitemap: `${env.APP_URL.replace(/\/$/, "")}/sitemap.xml`,
  };
}
