"use client";

import { createContext, useContext, type ReactNode } from "react";
import { siteConfig } from "@/config/site";

const AppNameContext = createContext<string>(siteConfig.name);

/** Around every page, in the root layout. */
export function AppNameProvider({ name, children }: { name: string; children: ReactNode }) {
  return <AppNameContext value={name}>{children}</AppNameContext>;
}

/** The name a super admin gave the app. On the server: `getAppName` or `readAppName` in settings.ts. */
export const useAppName = () => useContext(AppNameContext);
