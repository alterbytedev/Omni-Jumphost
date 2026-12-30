import type { Metadata } from "next";
import { IBM_Plex_Mono, IBM_Plex_Sans } from "next/font/google";
import { cookies } from "next/headers";
import { Toaster } from "sonner";
import { AppNameProvider } from "@/components/providers/app-name-provider";
import { QueryProvider } from "@/components/providers/query-provider";
import { WebVitals } from "@/components/providers/web-vitals";
import { CookieNotice } from "@/components/layout/CookieNotice";
import { BackToTop } from "@/components/ui";
import { env } from "@/config/env";
import { siteConfig } from "@/config/site";
import { getAppName } from "@/lib/server/settings";
import { getTheme, THEME_COOKIE } from "@/lib/theme";
import "./globals.css";

// Self-hosted by Next at build time, so the browser never calls Google.
const plexSans = IBM_Plex_Sans({
  subsets: ["latin"],
  weight: ["400", "500", "600"],
  variable: "--font-plex-sans",
});
const plexMono = IBM_Plex_Mono({
  subsets: ["latin"],
  weight: "400",
  variable: "--font-plex-mono",
  preload: false,
});

export async function generateMetadata(): Promise<Metadata> {
  const name = await getAppName();
  return {
    metadataBase: new URL(env.APP_URL),
    title: { default: name, template: `%s · ${name}` },
    description: siteConfig.description,
    openGraph: { siteName: name, description: siteConfig.description, type: "website" },
  };
}

export default async function RootLayout({
  children,
}: Readonly<{
  children: React.ReactNode;
}>) {
  const theme = getTheme((await cookies()).get(THEME_COOKIE)?.value);

  return (
    <html lang="en" className={`${theme === "dark" ? "dark" : ""} ${plexSans.variable} ${plexMono.variable}`}>
      <body className="text-sm antialiased">
        <AppNameProvider name={await getAppName()}>
          <QueryProvider>{children}</QueryProvider>
        </AppNameProvider>
        <BackToTop />
        <CookieNotice />
        <WebVitals />
        <Toaster position="top-right" theme={theme} richColors />
      </body>
    </html>
  );
}
