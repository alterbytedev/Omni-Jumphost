/** The name and description of the app, for every page. */
export const siteConfig = {
  name: "Alterbyte",
  description:
    "People and roles, sign-in, background work and notifications, ready for your product on day one.",
  // home:start
  githubUrl: "https://github.com/alterbytedev/alterbyte-saas-kit",
  // home:end
} as const;

// home:start
/** Links of the public header and footer. The text of the homepage is in `home.ts`. */
export const marketingNavLinks = [
  { href: "/home#features", label: "Features" },
  // automation:start
  { href: "/home#systems", label: "Python link" },
  // automation:end
  { href: "/home#start", label: "Get started" },
  { href: "/home/userguide", label: "Developer guide" },
  { href: "/dashboard", label: "Dashboard" },
] as const;
// home:end
