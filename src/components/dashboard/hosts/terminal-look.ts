/** What xterm.js gets for the choices of `TerminalPrefs`. */
import type { ITheme } from "@xterm/xterm";
import type { TerminalPrefs } from "@/lib/validation/terminal";

const THEMES: Record<TerminalPrefs["theme"], ITheme> = {
  // The ground comes from the page around it.
  default: {},
  black: { background: "#000000", foreground: "#e5e5e5" },
  solarized: {
    background: "#002b36", foreground: "#93a1a1", cursor: "#93a1a1",
    black: "#073642", red: "#dc322f", green: "#859900", yellow: "#b58900", blue: "#268bd2", magenta: "#d33682", cyan: "#2aa198", white: "#eee8d5",
    brightBlack: "#586e75", brightRed: "#cb4b16", brightGreen: "#859900", brightYellow: "#b58900", brightBlue: "#839496", brightMagenta: "#6c71c4", brightCyan: "#93a1a1", brightWhite: "#fdf6e3",
  },
  // Every color dark enough to read on white.
  light: {
    background: "#ffffff", foreground: "#1f2328", cursor: "#1f2328", cursorAccent: "#ffffff", selectionBackground: "#b4d5fe",
    black: "#24292f", red: "#b42318", green: "#116329", yellow: "#7a5200", blue: "#0550ae", magenta: "#8250df", cyan: "#0a6c74", white: "#6e7781",
    brightBlack: "#57606a", brightRed: "#a40e26", brightGreen: "#1a7f37", brightYellow: "#633c01", brightBlue: "#0969da", brightMagenta: "#8250df", brightCyan: "#1b7c83", brightWhite: "#424a53",
  },
};

/** `page`: the font and ground of the element the terminal is in. */
export function terminalLook({ theme, font, fontSize }: TerminalPrefs, page: { fontFamily: string; background: string }) {
  const fontFamily = font === "system" ? "ui-monospace, SFMono-Regular, Menlo, Consolas, monospace" : font === "courier" ? "'Courier New', Courier, monospace" : page.fontFamily;
  return { fontFamily, fontSize, theme: { background: page.background, ...THEMES[theme] } };
}
