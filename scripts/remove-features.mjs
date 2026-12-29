/**
 * Takes a feature out of the app completely: `npm run features:remove <name> [<name>...]`.
 * Without a name it lists what can go.
 *
 * `features.json` says what belongs to each feature. In a file that stays, the lines between `<name>:start` and
 * `<name>:end` go. Everything is checked before a file changes, so a refusal leaves the app as it was. It never
 * connects to a database, never writes `.env` and commits nothing: `git diff` shows exactly what changed.
 */
import { execFileSync } from "node:child_process";
import { existsSync, mkdirSync, mkdtempSync, readdirSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";

const root = join(dirname(fileURLToPath(import.meta.url)), "..");
const MAP = "scripts/features.json";
const SCHEMA = "prisma/schema.prisma";
const MIGRATIONS = "prisma/migrations";

/** Specs are a record of what was decided, and these three are about the marks themselves. */
const NOT_MARKED = /^(docs\/specs\/|scripts\/remove-features\.mjs$|scripts\/features\.json$|tests\/unit\/features-remove\.test\.ts$)/;

export const isMarkedFile = (path) => !NOT_MARKED.test(path);

export const isUnder = (path, folders) => folders.some((folder) => path === folder || path.startsWith(`${folder}/`));

/** Whether every start of this feature is followed by its end, before the next start. */
export function hasBrokenMark(text, name) {
  const marks = [...text.matchAll(new RegExp(`\\b${name}:(start|end)\\b`, "g"))].map(([, kind]) => kind);
  return marks.length % 2 === 1 || marks.some((kind, index) => kind !== (index % 2 ? "end" : "start"));
}

/** The text without the lines of these features. The lines with the marks go too, and one empty line before them. */
export function removeBlocks(text, names) {
  return names.reduce((rest, name) => {
    const lines = `[^\\n]*\\b${name}:start\\b[\\s\\S]*?\\b${name}:end\\b[^\\n]*`;
    return rest.replace(new RegExp(`^${lines}\\n?`), "").replace(new RegExp(`(?:\\n[ \\t]*)?\\n${lines}(?=\\n|$)`, "g"), "");
  }, text);
}

/** The map without these features. A path that also belonged to one of them is gone already. */
export function removeFromMap(features, names) {
  const gone = names.flatMap((name) => features[name].paths);
  return Object.fromEntries(
    Object.entries(features)
      .filter(([name]) => !names.includes(name))
      .map(([name, feature]) => [name, { ...feature, paths: feature.paths.filter((path) => !isUnder(path, gone)), usedBy: feature.usedBy.filter((user) => !names.includes(user.feature)) }])
  );
}

/** Later than every migration there is, also when one was made on a computer with a wrong clock. */
export function getMigrationTime(folders, now = new Date()) {
  const newest = folders.flatMap((name) => /^(\d{4})(\d\d)(\d\d)(\d\d)(\d\d)(\d\d)_/.exec(name)?.slice(1).join("") ?? []).sort().at(-1);
  const toText = (date) => date.toISOString().replace(/\D/g, "").slice(0, 14);
  if (!newest || toText(now) > newest) return toText(now);
  const [, y, m, d, h, min, s] = /(....)(..)(..)(..)(..)(..)/.exec(newest).map(Number);
  return toText(new Date(Date.UTC(y, m - 1, d, h, min, s + 1)));
}

const read = (path) => readFileSync(join(root, path), "utf8");
const toJson = (value) => `${JSON.stringify(value, null, 2)}\n`;

function stop(message) {
  console.error(`Nothing was removed. ${message}`);
  process.exit(1);
}

function git(...args) {
  return execFileSync("git", ["-C", root, ...args], { encoding: "utf8", stdio: ["ignore", "pipe", "ignore"], maxBuffer: 1e8 });
}

function prisma(...args) {
  return execFileSync(join(root, "node_modules/.bin/prisma"), args, { cwd: root, encoding: "utf8", stdio: ["ignore", "pipe", "pipe"] });
}

function assertNames(features, names) {
  const unknown = names.filter((name) => !Object.hasOwn(features, name));
  if (unknown.length === 0) return;
  stop(`There is no feature ${unknown.map((name) => `"${name}"`).join(", ")}, or it was removed already.\n${describe(features)}`);
}

/** With nothing else changed, git can always bring everything back. */
function assertClean() {
  let changes;
  try {
    changes = git("status", "--porcelain", "--untracked-files=all").split("\n").filter(Boolean);
  } catch {
    stop("This folder is not a git repository, so nobody could undo it. Run: git init && git add -A && git commit -m start");
  }
  if (changes.length === 0) return;
  const shown = changes.slice(0, 5).map((line) => `  ${line}`).join("\n");
  stop(`These changes are not committed yet:\n${shown}${changes.length > 5 ? `\n  and ${changes.length - 5} more` : ""}\nCommit them first, or run: git stash -u`);
}

function assertNotUsed(features, names) {
  const users = names.flatMap((name) =>
    features[name].usedBy.filter(({ feature }) => !names.includes(feature)).map(({ feature, where }) => ({ name, feature, where }))
  );
  if (users.length === 0) return;
  const reasons = users.map(({ name, feature, where }) => `"${feature}" uses "${name}", in ${where}.`).join("\n");
  const all = [...new Set([...users.map(({ feature }) => feature), ...names])];
  stop(`${reasons}\nTake both out: npm run features:remove ${all.join(" ")}`);
}

/** The files that stay and lose lines. Also refuses a block that cuts one of another feature in two. */
function cleanFiles(features, names, paths) {
  const cleaned = git("ls-files", "-z")
    .split("\0")
    .filter((path) => path && isMarkedFile(path) && !isUnder(path, paths) && existsSync(join(root, path)))
    .map((path) => ({ path, before: read(path) }))
    .filter(({ before }) => !before.includes("\0") && names.some((name) => before.includes(`${name}:`)))
    .map((file) => ({ ...file, after: removeBlocks(file.before, names) }));
  const broken = cleaned.filter(({ before, after }) =>
    names.some((name) => hasBrokenMark(before, name)) || Object.keys(features).some((name) => hasBrokenMark(after, name))
  );
  if (broken.length > 0) stop(`A start or end mark has no partner in: ${broken.map(({ path }) => path).join(", ")}`);
  return cleaned.filter(({ before, after }) => before !== after);
}

/** The migration for the lines that leave the schema, or nothing. Compares two files, so it needs no database. */
function writeSql(files) {
  const schema = files.find(({ path }) => path === SCHEMA);
  if (!schema) return null;
  const folder = mkdtempSync(join(tmpdir(), "features-remove-"));
  let problem;
  try {
    const next = join(folder, "schema.prisma");
    writeFileSync(next, schema.after);
    return prisma("migrate", "diff", "--from-schema", join(root, SCHEMA), "--to-schema", next, "--script");
  } catch (error) {
    problem = error.stderr || error.message;
  } finally {
    rmSync(folder, { recursive: true, force: true });
  }
  // Not in the catch: it ends the program, and the folder would stay.
  stop(`The schema would not be right without these lines:\n${problem}`);
}

/** What the migration deletes, in words. */
export function findLostData(sql) {
  const tables = [...sql.matchAll(/DROP TABLE "(\w+)"/g)].map(([, table]) => `everything in the table ${table}`);
  const columns = [...sql.matchAll(/ALTER TABLE "(\w+)"([^;]*)/g)].flatMap(([, table, change]) =>
    [...change.matchAll(/DROP COLUMN "(\w+)"/g)].map(([, column]) => `${column} of ${table}`)
  );
  return [...tables, ...columns];
}

/** Names only: a value of `.env` is never printed. */
function findUnusedSettings(names) {
  if (!existsSync(join(root, ".env"))) return [];
  const set = [...read(".env").matchAll(/^\s*(?:export\s+)?(\w+)\s*=/gm)].map(([, name]) => name);
  return names.filter((name) => set.includes(name));
}

function describe(features) {
  const names = Object.keys(features);
  if (names.length === 0) return "Every feature that can go is gone.";
  const lines = names.map((name) => {
    const users = features[name].usedBy.map(({ feature }) => feature);
    return `  ${name}${users.length > 0 ? ` (used by ${users.join(", ")}: remove it first, or in the same command)` : ""}`;
  });
  return `What can go:\n${lines.join("\n")}\nRun: npm run features:remove <name> [<name>...]`;
}

/** After the first change. Git has everything, because nothing was left uncommitted. */
function run(what, retry, action) {
  try {
    action();
  } catch (error) {
    console.error(`${error.stderr || error.message}\nThe files are changed, but ${what} failed. Run it again: ${retry}\nOr take everything back: git restore . && git clean -fd && npm install`);
    process.exit(1);
  }
}

function main(args) {
  const features = JSON.parse(read(MAP));
  const names = [...new Set(args)];
  if (names.length === 0) return console.log(describe(features));

  assertNames(features, names);
  assertClean();
  assertNotUsed(features, names);
  const collect = (key) => [...new Set(names.flatMap((name) => features[name][key]))];
  const paths = collect("paths");
  const files = cleanFiles(features, names, paths);
  const sql = writeSql(files);

  for (const { path, after } of files) {
    writeFileSync(join(root, path), after);
    console.log(`Cleaned ${path}`);
  }
  // Build output still lists the old pages.
  for (const path of [...paths, ".next"]) rmSync(join(root, path), { recursive: true, force: true });
  for (const path of paths) console.log(`Deleted ${path}`);

  const pkg = JSON.parse(read("package.json"));
  for (const script of collect("scripts")) delete pkg.scripts[script];
  writeFileSync(join(root, "package.json"), toJson(pkg));
  writeFileSync(join(root, MAP), toJson(removeFromMap(features, names)));

  let migration;
  if (sql) {
    migration = `${MIGRATIONS}/${getMigrationTime(readdirSync(join(root, MIGRATIONS)))}_remove_${names.join("_").replace(/\W/g, "_")}`;
    mkdirSync(join(root, migration));
    writeFileSync(join(root, migration, "migration.sql"), sql);
    console.log(`Wrote ${migration}`);
    run("prisma generate", "npx prisma generate", () => prisma("generate"));
  }
  const packages = collect("packages");
  if (packages.length > 0) {
    const uninstall = ["uninstall", "--no-audit", "--no-fund", ...packages];
    run("removing the packages", `npm ${uninstall.join(" ")}`, () =>
      execFileSync("npm", uninstall, { cwd: root, encoding: "utf8", stdio: ["ignore", "pipe", "pipe"], shell: process.platform === "win32" })
    );
    console.log(`Removed the packages ${packages.join(", ")}`);
  }

  const lost = sql ? findLostData(sql) : [];
  const settings = findUnusedSettings(collect("env"));
  const notes = names.flatMap((name) => features[name].note || []);
  const steps = [
    "Read what changed: git status && git diff",
    "npm run check",
    ...(migration ? [`npm run db:migrate. It deletes ${lost.join(", ")}. A live site runs it with the next deploy: make a backup first.`] : []),
    ...(settings.length > 0 ? [`Take these out of .env, nothing reads them any more: ${settings.join(", ")}`] : []),
    "Commit.",
  ];
  console.log(`\nRemoved: ${names.join(", ")}.${notes.map((note) => `\n${note}`).join("")}\n\nNext:\n${steps.map((step, index) => `  ${index + 1}. ${step}`).join("\n")}`);
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) main(process.argv.slice(2));
