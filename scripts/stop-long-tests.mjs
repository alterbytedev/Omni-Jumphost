/**
 * Claude Code runs this before every command (`.claude/settings.json`). A test that takes minutes and was
 * not limited to what changed is refused: only the user starts those, in a terminal. Not "ask": that does
 * not hold a command back in every permission mode. The rule: docs/ai/quality.md#how-much-to-run.
 */
import { readFileSync } from "node:fs";

const MAX_PAGES = 3;

/** Why this command is long, or nothing. */
function findReason(command) {
  if (/npm run (-\S+ )*check:full|check\.sh\s+--full/.test(command)) return "check:full runs everything, about 11 minutes";
  if (/\bSAMPLES=1/.test(command)) return "SAMPLES=1 also opens every sample";
  if (/npm run (-\S+ )*speed\b/.test(command)) return "npm run speed measures the whole app";
  // One command at a time: a name in the next one says nothing about this one.
  for (const part of command.split(/&&|\|\|?|[;\n()]|(?<!>)&(?!&)/)) {
    if (/vitest\b.*vitest\.speed\.config/.test(part) && !/\s(-t|--testNamePattern)[\s=]/.test(part)) return "this measures the whole app";
    const args = /(?:\bplaywright test|npm run (?:-\S+ )*test:e2e)(.*)/.exec(part)?.[1];
    if (args === undefined) continue;
    const names = args
      // Where the output goes, and options with a value, are no names of tests.
      .replace(/\d?>+\s*[^\s>]+|\s--(trace|reporter|project|grep|retries|workers|config)\s+\S+/g, "")
      .split(/\s+/)
      .filter((word) => word && !word.startsWith("-"));
    if (names.length === 0) return "no test is named, so all browser tests run";
    if (names.some((name) => /(^|\/)pages(\.spec\.ts)?$/.test(name))) {
      const pages = /\bPAGES=["']?([^\s"']+)/.exec(command)?.[1].split(",").length ?? Infinity;
      if (pages > MAX_PAGES) return `PAGES= has to name at most ${MAX_PAGES} pages, only those that changed`;
    }
  }
}

const { tool_input: input } = JSON.parse(readFileSync(0, "utf8"));
const reason = findReason(input?.command ?? "");
if (reason) {
  const permissionDecisionReason = `Long test: ${reason}. Name only what changed. Everything after all? The user runs it in a terminal; do not go around this.`;
  console.log(JSON.stringify({ hookSpecificOutput: { hookEventName: "PreToolUse", permissionDecision: "deny", permissionDecisionReason } }));
}
