/**
 * Claude Code runs this before it changes a file or runs a command (`.claude/settings.json`). It refuses what is
 * hard to take back: `.env`, a migration that was pushed, and commands that go around the migrations.
 * The rules: AGENTS.md and docs/ai/release.md#database-changes.
 */
import { execFileSync } from "node:child_process";
import { readFileSync } from "node:fs";
import { basename, dirname } from "node:path";

/** On a branch of the remote. A new folder, or one outside git, has nothing that was pushed. */
function wasPushed(path) {
  try {
    const args = ["-C", dirname(path), "log", "--remotes", "-1", "--format=%h", "--", basename(path)];
    return execFileSync("git", args, { encoding: "utf8", stdio: ["ignore", "pipe", "ignore"] }) !== "";
  } catch {
    return false;
  }
}

function findReasonForFile(path) {
  const name = basename(path);
  if (/^\.env(\.|$)/.test(name) && name !== ".env.example") {
    return `${name} holds the secrets of this computer. Tell the user which line to change`;
  }
  if (/\/prisma\/migrations\/.+\.sql$/.test(path) && wasPushed(path)) {
    return "this migration was pushed, so databases ran it already. Make a new migration";
  }
}

function findReasonForCommand(command) {
  // Only at the start of a command: a search for these words, or a text about them, does no harm.
  for (const part of command.split(/&&|\|\|?|[;\n()]|(?<!>)&(?!&)/)) {
    const start = /^\s*(?:\w+=\S*\s+)*(?:npx\s+(?:-\S+\s+)*)?(?:\S*\/)?/.source;
    if (new RegExp(`${start}prisma\\s+db\\s+push\\b|^\\s*(?:\\w+=\\S*\\s+)*npm run (?:-\\S+ )*db:push\\b`).test(part)) {
      return "db push changes the database without a migration. Use npm run db:migrate";
    }
    if (new RegExp(`${start}prisma\\s+migrate\\s+reset\\b`).test(part)) {
      return "migrate reset deletes all data. The user runs it in a terminal";
    }
  }
}

const { tool_input: input } = JSON.parse(readFileSync(0, "utf8"));
const reason = input?.file_path ? findReasonForFile(input.file_path) : findReasonForCommand(input?.command ?? "");
if (reason) {
  const permissionDecisionReason = `Refused: ${reason}. Do not go around this.`;
  console.log(JSON.stringify({ hookSpecificOutput: { hookEventName: "PreToolUse", permissionDecision: "deny", permissionDecisionReason } }));
}
