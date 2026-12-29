import type { MetadataRoute } from "next";
import { siteConfig } from "@/config/site";
import { getAppName } from "@/lib/server/settings";

/** The web app manifest: what the browser shows when the site is added to the home screen. */
export default async function manifest(): Promise<MetadataRoute.Manifest> {
  const name = await getAppName();
  return {
    name,
    short_name: name,
    description: siteConfig.description,
    start_url: "/dashboard",
    display: "standalone",
    background_color: "#ffffff",
    theme_color: "#005597",
    icons: [
      { src: "/icons/app-192.png", sizes: "192x192", type: "image/png" },
      { src: "/icons/app-512.png", sizes: "512x512", type: "image/png" },
      // Android cuts its own shape out of this one, so the mark keeps away from the edge.
      { src: "/icons/app-maskable-512.png", sizes: "512x512", type: "image/png", purpose: "maskable" },
    ],
  };
}
