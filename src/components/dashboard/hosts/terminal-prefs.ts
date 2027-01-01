/** How terminals look, for all that are open. Read from the account once, and saved on every change. */
import { useEffect, useSyncExternalStore } from "react";
import { toast } from "sonner";
import { loadTerminalPrefs, saveTerminalPrefs } from "@/lib/server/preference-actions";
import { DEFAULT_TERMINAL_PREFS, type TerminalPrefs } from "@/lib/validation/terminal";

let prefs = DEFAULT_TERMINAL_PREFS;
let isAsked = false;
let isChanged = false;
const listeners = new Set<() => void>();
const subscribe = (listener: () => void) => {
  listeners.add(listener);
  return () => void listeners.delete(listener);
};
const apply = (next: TerminalPrefs) => {
  prefs = next;
  listeners.forEach((listener) => listener());
};

export const getTerminalPrefs = (): TerminalPrefs => prefs;
export const onTerminalPrefs = subscribe;

export function changeTerminalPrefs(change: Partial<TerminalPrefs>) {
  isChanged = true;
  apply({ ...prefs, ...change });
  void saveTerminalPrefs(prefs).then((result) => { if (result?.error) toast.error(result.error); });
}

export function useTerminalPrefs(): TerminalPrefs {
  useEffect(() => {
    if (isAsked) return;
    isAsked = true;
    // Without an answer the defaults do. A choice made meanwhile wins.
    void loadTerminalPrefs().then((result) => { if (result?.data && !isChanged) apply(result.data); });
  }, []);
  return useSyncExternalStore(subscribe, getTerminalPrefs, () => DEFAULT_TERMINAL_PREFS);
}
