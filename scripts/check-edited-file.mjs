/**
 * Claude Code runs this after it changed a file (`.claude/settings.json`): ESLint on that file only, about two
 * seconds, so a mistake is seen at once. Exit code 2 shows the errors to Claude, and does not undo the change.
 */
import { spawnSync } from "node:child_process";
import { existsSync, readFileSync } from "node:fs";
import { join, relative } from "node:path";

const root = join(import.meta.dirname, "..");
const eslint = join(root, "node_modules/.bin/eslint");
const path = JSON.parse(readFileSync(0, "utf8")).tool_input?.file_path ?? "";

if (/\.(ts|tsx|mts|mjs)$/.test(path) && !relative(root, path).startsWith("..") && existsSync(path) && existsSync(eslint)) {
  const { status, stdout } = spawnSync(eslint, ["--quiet", "--no-warn-ignored", path], { cwd: root, encoding: "utf8" });
  // 1 is a mistake in the file. Anything else is a problem of ESLint itself, which `npm run check:changed` shows.
  if (status === 1) {
    console.error(stdout);
    process.exitCode = 2;
  }
}
