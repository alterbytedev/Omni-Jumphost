import "server-only";

import { prisma } from "@/lib/server/prisma";
import { DEFAULT_TERMINAL_PREFS, terminalPrefsSchema, type TerminalPrefs } from "@/lib/validation/terminal";

/** What one person chose for themselves. Their own row, in every tenant. */

export async function readTerminalPrefs(userId: string): Promise<TerminalPrefs> {
  const saved = (await prisma.user.findUnique({ where: { id: userId }, select: { terminalPrefs: true } }))?.terminalPrefs;
  if (!saved) return DEFAULT_TERMINAL_PREFS;
  // Written by this file only. A choice that is gone since falls back to its default.
  return terminalPrefsSchema.catch(DEFAULT_TERMINAL_PREFS).parse(JSON.parse(saved));
}

export async function saveTerminalPrefs(userId: string, prefs: TerminalPrefs): Promise<void> {
  await prisma.user.update({ where: { id: userId }, data: { terminalPrefs: JSON.stringify(prefs) } });
}
