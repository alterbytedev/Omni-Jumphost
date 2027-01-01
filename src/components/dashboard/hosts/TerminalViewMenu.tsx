"use client";

import { Palette } from "lucide-react";
import { Button, DropdownMenu, DropdownMenuContent, DropdownMenuTrigger } from "@/components/ui";
import { DropdownMenuCheckboxItem } from "@/components/ui/dropdown-menu";
import type { TerminalPrefs } from "@/lib/validation/terminal";
import { changeTerminalPrefs } from "./terminal-prefs";

/** How the terminals of this person look. */
export function TerminalViewMenu({ prefs }: { prefs: TerminalPrefs }) {
  return (
    <DropdownMenu>
      <DropdownMenuTrigger render={<Button variant="ghost" size="sm" />}>
        <Palette /><span className="max-sm:sr-only">View</span>
      </DropdownMenuTrigger>
      <DropdownMenuContent align="end" className="w-auto min-w-56">
        <DropdownMenuCheckboxItem checked={prefs.highlight} onCheckedChange={(highlight) => changeTerminalPrefs({ highlight })}>Highlight words and addresses</DropdownMenuCheckboxItem>
      </DropdownMenuContent>
    </DropdownMenu>
  );
}
