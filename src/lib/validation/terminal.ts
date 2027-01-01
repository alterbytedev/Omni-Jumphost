import { z } from "zod";

/** How the terminals of one person look. Saved with their account. */
export const terminalPrefsSchema = z.object({
  /** Words such as "down" and "up", and addresses, get a color. */
  highlight: z.boolean().default(true),
});
export type TerminalPrefs = z.infer<typeof terminalPrefsSchema>;
export const DEFAULT_TERMINAL_PREFS: TerminalPrefs = terminalPrefsSchema.parse({});
