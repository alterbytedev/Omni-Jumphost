import { z } from "zod";

export const TERMINAL_THEMES = { default: "Dark", black: "Black", solarized: "Solarized dark", light: "Light" } as const;
export const TERMINAL_FONTS = { plex: "IBM Plex Mono", system: "System", courier: "Courier" } as const;
export const TERMINAL_SIZES = [11, 12, 13, 14, 16, 18] as const;

/** How the terminals of one person look. Saved with their account. */
export const terminalPrefsSchema = z.object({
  /** Words such as "down" and "up", and addresses, get a color. */
  highlight: z.boolean().default(true),
  theme: z.enum(Object.keys(TERMINAL_THEMES) as [keyof typeof TERMINAL_THEMES]).default("default"),
  font: z.enum(Object.keys(TERMINAL_FONTS) as [keyof typeof TERMINAL_FONTS]).default("plex"),
  fontSize: z.literal(TERMINAL_SIZES).default(12),
});
export type TerminalPrefs = z.infer<typeof terminalPrefsSchema>;
export const DEFAULT_TERMINAL_PREFS: TerminalPrefs = terminalPrefsSchema.parse({});
