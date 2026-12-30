"use client";

import { useRouter } from "next/navigation";
import { Moon, Sun } from "lucide-react";
import { Button } from "@/components/ui/button";
import { THEME_COOKIE, type Theme } from "@/lib/theme";

/** Switches this browser between light and dark. The icon is the one you switch to. */
export function ThemeSwitch() {
  const router = useRouter();

  const switchTheme = () => {
    const theme: Theme = document.documentElement.classList.toggle("dark") ? "dark" : "light";
    document.cookie = `${THEME_COOKIE}=${theme}; path=/; max-age=31536000; samesite=lax`;
    // For what the server draws with the theme, such as the toasts.
    router.refresh();
  };

  return (
    <Button variant="ghost" size="icon" aria-label="Switch between light and dark" title="Light or dark" onClick={switchTheme}>
      <Sun className="hidden text-muted-foreground dark:block" />
      <Moon className="text-muted-foreground dark:hidden" />
    </Button>
  );
}
