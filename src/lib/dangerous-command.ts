/**
 * Commands that a person may not want to send to production by a slip of the hand. A brake against typos, not
 * security: a script, an alias or a short form gets past it.
 */

/** Where a command can start: the line, a prompt, after another command, or `sudo`. */
const START = String.raw`(?:^|[#$>%\]]|[;&|]|\bsudo\b|\bdo\b)\s*`;

const DANGEROUS = [
  // Both in one or apart: -rf, -fr, -r -f, --recursive --force.
  String.raw`rm(?=(?:\s+[^\s;&|]+)*?\s+(?:-[a-z]*r|--recursive))(?=(?:\s+[^\s;&|]+)*?\s+(?:-[a-z]*f|--force))\s+\S`,
  String.raw`(?:reload|reboot|poweroff|halt|shutdown)(?![\w-])`,
  String.raw`init\s+[06](?!\d)`,
  String.raw`(?:write\s+erase|erase\s+(?:startup|nvram|flash|disk)\S*|format\s+(?:flash|disk|bootflash)\S*)`,
  String.raw`mkfs(?:\.\w+)?\s`,
  String.raw`dd\s[^;&|]*of=/dev/`,
  String.raw`(?:drop|truncate)\s+(?:database|table|schema)\s`,
  // Junos and Palo Alto, Fortinet, Huawei, MikroTik.
  String.raw`request\s+(?:system\s+(?:reboot|halt|zeroize|power-off|private-data-reset)|restart\s+system|shutdown\s+system)`,
  String.raw`(?:execute|exec)\s+(?:reboot|shutdown|factoryreset|formatlogdisk)`,
  String.raw`reset\s+saved-configuration`,
  String.raw`/?system\s+(?:reset-configuration|reboot|shutdown)`,
].map((command) => new RegExp(START + command, "i"));

export const isDangerous = (line: string): boolean => DANGEROUS.some((pattern) => pattern.test(line));

/**
 * Looks at what is about to be sent. `screenLine` is the line at the cursor, which also has what came from the
 * history of the host. The line that would run and is dangerous, or null. `typed` is what was typed since the last
 * Enter, for a host that has not shown it yet.
 */
export function createBrake() {
  let typed = "";
  return (data: string, screenLine: () => string): string | null => {
    const lines = data.split("\r");
    if (lines.length === 1) {
      // A key that moves or erases: then only the screen knows the line.
      if (data === "\x7f" || data === "\b") typed = typed.slice(0, -1);
      else if (data.startsWith("\x1b") || data < " ") typed = "";
      else typed = (typed + data).slice(-500);
      return null;
    }
    const first = lines[0]!;
    const candidates = [screenLine() + first, typed + first, ...lines.slice(1, -1)];
    typed = lines.at(-1)!;
    return candidates.find(isDangerous)?.trim() ?? null;
  };
}
