/**
 * Claude Code runs this when it wants to stop (`.claude/settings.json`). Did code change that is not on `main`
 * yet? Then the types must be right, about ten seconds. The same code is not checked twice.
 */
import { execFileSync, spawnSync } from "node:child_process";
import { createHash } from "node:crypto";
import { existsSync, mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { dirname, join } from "node:path";

const root = join(import.meta.dirname, "..");
const passedFile = join(root, "node_modules/.cache/types-passed");
const code = ["*.ts", "*.tsx", "*.mts", "*.prisma", "tsconfig.json", "package.json"];

const git = (...args) => execFileSync("git", args, { cwd: root, encoding: "utf8", maxBuffer: 1e9, stdio: ["ignore", "pipe", "ignore"] });

/** What differs from `main`, committed or not. Empty when no code changed. */
function readChanges() {
  let base = "HEAD";
  try {
    base = git("merge-base", "origin/main", "HEAD").trim();
  } catch {
    // No origin/main in this copy: then only what is not committed.
  }
  const added = git("ls-files", "-z", "--others", "--exclude-standard", "--", ...code).split("\0").filter(Boolean);
  return git("diff", base, "--", ...code) + added.map((path) => path + readFileSync(join(root, path), "utf8")).join("");
}

const { stop_hook_active: wasStoppedBefore } = JSON.parse(readFileSync(0, "utf8"));
const changes = readChanges();
const fingerprint = createHash("sha256").update(changes).digest("hex");
const hasPassed = existsSync(passedFile) && readFileSync(passedFile, "utf8") === fingerprint;

if (changes && !hasPassed && existsSync(join(root, "node_modules/.bin/tsc"))) {
  const { status, stdout, stderr } = spawnSync("npm", ["run", "--silent", "typecheck"], { cwd: root, encoding: "utf8" });
  if (status === 0) {
    mkdirSync(dirname(passedFile), { recursive: true });
    writeFileSync(passedFile, fingerprint);
  } else if (wasStoppedBefore) {
    // Once is enough: Claude may stop and say what it cannot solve, but the user has to know.
    console.log(JSON.stringify({ systemMessage: "The types are still wrong: npm run typecheck fails." }));
  } else {
    const reason = `Not done: the types are wrong. Fix the cause, or tell the user why you cannot.\n${(stdout + stderr).slice(0, 4000)}`;
    console.log(JSON.stringify({ decision: "block", reason }));
  }
}
