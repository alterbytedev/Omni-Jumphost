"use client";

import { Palette } from "lucide-react";
import { Button, DropdownMenu, DropdownMenuContent, DropdownMenuTrigger } from "@/components/ui";
import { DropdownMenuCheckboxItem, DropdownMenuGroup, DropdownMenuLabel, DropdownMenuRadioGroup, DropdownMenuRadioItem, DropdownMenuSeparator } from "@/components/ui/dropdown-menu";
import { TERMINAL_FONTS, TERMINAL_SIZES, TERMINAL_THEMES, type TerminalPrefs } from "@/lib/validation/terminal";
import { changeTerminalPrefs } from "./terminal-prefs";

/** One choice of a few. */
function Choices<T extends string | number>({ label, value, options, onChange }: { label: string; value: T; options: [T, string][]; onChange: (value: T) => void }) {
  return (
    <DropdownMenuGroup>
      <DropdownMenuLabel>{label}</DropdownMenuLabel>
      <DropdownMenuRadioGroup value={value} onValueChange={(next) => onChange(next as T)}>
        {options.map(([option, name]) => <DropdownMenuRadioItem key={option} value={option}>{name}</DropdownMenuRadioItem>)}
      </DropdownMenuRadioGroup>
    </DropdownMenuGroup>
  );
}

/** How the terminals of this person look. */
export function TerminalViewMenu({ prefs }: { prefs: TerminalPrefs }) {
  return (
    <DropdownMenu>
      <DropdownMenuTrigger render={<Button variant="ghost" size="sm" />}>
        <Palette /><span className="max-sm:sr-only">View</span>
      </DropdownMenuTrigger>
      <DropdownMenuContent align="end" className="w-auto min-w-56">
        <DropdownMenuCheckboxItem checked={prefs.highlight} onCheckedChange={(highlight) => changeTerminalPrefs({ highlight })}>Highlight words and addresses</DropdownMenuCheckboxItem>
        <DropdownMenuSeparator />
        <Choices label="Theme" value={prefs.theme} options={Object.entries(TERMINAL_THEMES) as [TerminalPrefs["theme"], string][]} onChange={(theme) => changeTerminalPrefs({ theme })} />
        <DropdownMenuSeparator />
        <Choices label="Font" value={prefs.font} options={Object.entries(TERMINAL_FONTS) as [TerminalPrefs["font"], string][]} onChange={(font) => changeTerminalPrefs({ font })} />
        <DropdownMenuSeparator />
        <Choices label="Size" value={prefs.fontSize} options={TERMINAL_SIZES.map((size) => [size, `${size} px`])} onChange={(fontSize) => changeTerminalPrefs({ fontSize })} />
      </DropdownMenuContent>
    </DropdownMenu>
  );
}
