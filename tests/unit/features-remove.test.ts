import { execFileSync, spawnSync } from "node:child_process";
import { copyFileSync, existsSync, mkdirSync, mkdtempSync, readdirSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { delimiter, dirname, join } from "node:path";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { findLostData, getMigrationTime, hasBrokenMark, isMarkedFile, isUnder, removeBlocks, removeFromMap } from "../../scripts/remove-features.mjs";

interface Feature {
  paths: string[];
  packages: string[];
  scripts: string[];
  words: string[];
  env: string[];
  usedBy: { feature: string; where: string }[];
  note?: string;
}

describe("the lines of a feature", () => {
  it("go with their marks and one empty line before them, and those of another feature stay", () => {
    const text = "a\n\n// fruit:start\nb\n// fruit:end\nc\n// shop:start\nd\n// shop:end\ne\n";
    expect(removeBlocks(text, ["fruit"])).toBe("a\nc\n// shop:start\nd\n// shop:end\ne\n");
    expect(removeBlocks(text, ["fruit", "shop"])).toBe("a\nc\ne\n");
    expect(removeBlocks("# fruit:start\na\n# fruit:end\nb\n", ["fruit"])).toBe("b\n");
    expect(removeBlocks("| a |\n| b | <!-- fruit:start, fruit:end -->\n| c |", ["fruit"])).toBe("| a |\n| c |");
  });

  it("need both marks, in turn", () => {
    expect(["fruit:start fruit:end", "", "fruit:start fruit:end fruit:start fruit:end"].map((text) => hasBrokenMark(text, "fruit"))).toEqual([false, false, false]);
    expect(["fruit:start", "fruit:end fruit:start", "fruit:start fruit:start fruit:end fruit:end"].map((text) => hasBrokenMark(text, "fruit"))).toEqual([true, true, true]);
  });
});

it("a migration comes after the newest one, also when that one is from the future", () => {
  const now = new Date("2026-12-28T10:00:00Z");
  expect(getMigrationTime(["20261201000000_a", "migration_lock.toml"], now)).toBe("20261228100000");
  expect(getMigrationTime(["20270101235959_a"], now)).toBe("20270102000000");
});

it("says which data a migration deletes", () => {
  const sql = 'ALTER TABLE "Site" DROP COLUMN "color",\nDROP COLUMN "size";\n\n-- DropTable\nDROP TABLE "Fruit";';
  expect(findLostData(sql)).toEqual(["everything in the table Fruit", "color of Site", "size of Site"]);
});

describe("npm run features:remove", () => {
  let folder: string;
  const at = (path: string) => join(folder, path);
  const write = (path: string, text: string, mode?: number) => {
    mkdirSync(dirname(at(path)), { recursive: true });
    writeFileSync(at(path), text, { mode });
  };
  const read = (path: string) => readFileSync(at(path), "utf8");
  const git = (...args: string[]) =>
    execFileSync("git", ["-c", "user.name=Test", "-c", "user.email=test@example.com", "-C", folder, ...args], { encoding: "utf8", stdio: ["ignore", "pipe", "ignore"] });
  const commit = () => (git("add", "-A"), git("commit", "-qm", "x"));
  const remove = (...names: string[]) => {
    const env = { ...process.env, TMPDIR: at("node_modules"), PATH: `${at("node_modules/.bin")}${delimiter}${process.env.PATH}` };
    const { status, stdout, stderr } = spawnSync(process.execPath, [at("scripts/remove-features.mjs"), ...names], { encoding: "utf8", env });
    return { status, text: stdout + stderr };
  };
  /** Refused, and every file is as it was. */
  const expectRefused = (names: string[], ...reasons: string[]) => {
    const before = git("status", "--porcelain", "--untracked-files=all");
    const { status, text } = remove(...names);
    expect(status).toBe(1);
    for (const reason of ["Nothing was removed", ...reasons]) expect(text).toContain(reason);
    expect(git("status", "--porcelain", "--untracked-files=all")).toBe(before);
  };

  beforeEach(() => {
    folder = mkdtempSync(join(tmpdir(), "features-"));
    mkdirSync(at("scripts"));
    copyFileSync("scripts/remove-features.mjs", at("scripts/remove-features.mjs"));
    const fruit = { paths: ["src/fruit", "docs/fruit.md"], packages: ["pear"], scripts: ["fruit:count"], words: ["fruit"], env: ["FRUIT_KEY", "FRUIT_COLOR"], usedBy: [{ feature: "shop", where: "src/shop" }], note: "Eat it first." };
    const shop = { paths: ["src/shop"], packages: [], scripts: [], words: ["shop"], env: [], usedBy: [] };
    write("scripts/features.json", JSON.stringify({ fruit, shop }));
    write("package.json", JSON.stringify({ name: "x", scripts: { dev: "x", "fruit:count": "y" }, dependencies: { pear: "1" } }));
    write(".gitignore", ".env\nnode_modules\n");
    write(".env", "FRUIT_KEY=very-secret\nOTHER=1\n");
    write("src/fruit/pear.ts", "pear");
    write("src/shop/index.ts", "pear");
    write("docs/fruit.md", "pear");
    write("src/app.ts", "one\n// fruit:start\ntwo\n// fruit:end\nthree\n");
    write("prisma/schema.prisma", "model A {}\n\n// fruit:start\nmodel Fruit {}\n// fruit:end\n");
    write("prisma/migrations/20260101000000_first/migration.sql", "SELECT 1;");
    // Stand-ins: the real ones take seconds, and npm would change the packages of this app.
    write("node_modules/.bin/npm", `#!/bin/sh\necho "npm $*" >> "${at("node_modules/calls")}"\n`, 0o755);
    write("node_modules/.bin/prisma", `#!/bin/sh\n[ "$1" = generate ] && exit 0\ngrep -q "relation to Fruit" "$6" && { echo "Fruit is missing" >&2; exit 1; }\necho 'DROP TABLE "Fruit";'\n`, 0o755);
    git("init", "-q");
    commit();
  });
  afterEach(() => rmSync(folder, { recursive: true, force: true }));

  it("takes out files, lines, scripts, packages and tables, and says what is next", () => {
    const { status, text } = remove("shop", "fruit");
    expect(status, text).toBe(0);
    expect([existsSync(at("src/fruit")), existsSync(at("src/shop")), existsSync(at("docs/fruit.md"))]).toEqual([false, false, false]);
    expect(read("src/app.ts")).toBe("one\nthree\n");
    expect(read("prisma/schema.prisma")).toBe("model A {}\n");
    expect(JSON.parse(read("package.json")).scripts).toEqual({ dev: "x" });
    expect(read("node_modules/calls")).toMatch(/^npm uninstall .*pear\n$/);
    expect(JSON.parse(read("scripts/features.json"))).toEqual({});
    const migrations = readdirSync(at("prisma/migrations")).sort();
    expect(migrations).toHaveLength(2);
    expect(migrations[1]).toMatch(/^\d{14}_remove_shop_fruit$/);
    expect(read(`prisma/migrations/${migrations[1]}/migration.sql`)).toContain("DROP TABLE");
    for (const part of ["Eat it first.", "everything in the table Fruit", "npm run check", "FRUIT_KEY"]) expect(text).toContain(part);
    // Not set, so not named. And a value is never shown.
    expect(text).not.toMatch(/FRUIT_COLOR|very-secret/);
    expect(read(".env")).toContain("very-secret");
  });

  it("removes one that nothing uses, and then the other", () => {
    expect(remove("shop").status).toBe(0);
    expect(JSON.parse(read("scripts/features.json")).fruit.usedBy).toEqual([]);
    expect(readdirSync(at("prisma/migrations"))).toHaveLength(1);
    commit();
    expect(remove("fruit").status).toBe(0);
  });

  it("lists what can go, and refuses a name it does not know", () => {
    expect(remove()).toMatchObject({ status: 0, text: expect.stringContaining("fruit (used by shop") });
    expectRefused(["shop", "toys"], '"toys"', "What can go", "fruit");
  });

  it("refuses while something else needs it, with the command that takes both", () => {
    expectRefused(["fruit"], "src/shop", "npm run features:remove shop fruit");
  });

  it("refuses with a changed or a new file, and without git", () => {
    write("src/app.ts", "mine");
    expectRefused(["shop"], "src/app.ts");
    expect(read("src/app.ts")).toBe("mine");
    git("restore", ".");
    write("src/new.ts", "mine");
    expectRefused(["shop"], "src/new.ts");
    rmSync(at(".git"), { recursive: true });
    expect(remove("shop")).toMatchObject({ status: 1, text: expect.stringContaining("not a git repository") });
    expect(existsSync(at("src/shop"))).toBe(true);
  });

  it("refuses a mark without its partner, also when a block cuts one of another feature in two", () => {
    write("src/broken.ts", "// fruit:start\nx\n");
    commit();
    expectRefused(["shop", "fruit"], "src/broken.ts");
    write("src/broken.ts", "// shop:start\n// fruit:start\n// shop:end\n// fruit:end\n");
    commit();
    expectRefused(["shop"], "src/broken.ts");
  });

  it("refuses when the schema would not be right", () => {
    write("prisma/schema.prisma", "// relation to Fruit\n// fruit:start\nmodel Fruit {}\n// fruit:end\n");
    commit();
    expectRefused(["shop", "fruit"], "Fruit is missing");
    expect(readdirSync(at("node_modules")), "A temporary folder stayed").toEqual([".bin"]);
  });

  it("says how to go on when npm fails halfway", () => {
    write("node_modules/.bin/npm", "#!/bin/sh\necho offline >&2\nexit 1\n", 0o755);
    const { status, text } = remove("shop", "fruit");
    expect(status).toBe(1);
    for (const part of ["offline", "npm uninstall", "git restore . && git clean -fd && npm install"]) expect(text).toContain(part);
  });
});

/** The map against the files of this app: what it forgets, stays behind in an app without the feature. */
describe.runIf(existsSync(".git"))("every feature that can go", () => {
  const features: Record<string, Feature> = JSON.parse(readFileSync("scripts/features.json", "utf8"));
  const names = Object.keys(features);
  const files = execFileSync("git", ["ls-files", "--cached", "--others", "--exclude-standard"], { encoding: "utf8", maxBuffer: 1e8 })
    .split("\n")
    .filter((path) => path && existsSync(path));
  const texts = files.filter(isMarkedFile).map((path) => ({ path, text: readFileSync(path, "utf8") })).filter(({ text }) => !text.includes("\0"));
  const pkg = JSON.parse(readFileSync("package.json", "utf8"));

  /** With the features that use it, and those that use them: it cannot go alone. */
  const withUsers = (name: string): string[] => [...new Set([name, ...features[name].usedBy.flatMap(({ feature }) => withUsers(feature))])];

  it("names only what exists", () => {
    const missing = names.flatMap((name) => {
      const { paths, packages, scripts, usedBy } = features[name];
      return [
        ...[...paths, ...usedBy.map(({ where }) => where)].filter((path) => !existsSync(path)),
        ...packages.filter((one) => !pkg.dependencies[one] && !pkg.devDependencies[one]),
        ...scripts.filter((one) => !pkg.scripts[one]),
        ...usedBy.map(({ feature }) => feature).filter((one) => !features[one]),
      ].map((one) => `${name}: ${one}`);
    });
    expect(missing, "Change scripts/features.json").toEqual([]);
  });

  it("has a partner for every mark", () => {
    const broken = texts.flatMap(({ path, text }) => names.filter((name) => hasBrokenMark(text, name)).map((name) => `${path}: ${name}`));
    expect(broken).toEqual([]);
  });

  it("leaves nothing behind", () => {
    const left = names.flatMap((name) => {
      const gone = withUsers(name);
      const paths = gone.flatMap((one) => features[one].paths);
      const scripts = Object.entries(pkg.scripts).filter(([script]) => !gone.some((one) => features[one].scripts.includes(script)));
      const packages = Object.keys({ ...pkg.dependencies, ...pkg.devDependencies }).filter((one) => !gone.some((user) => features[user].packages.includes(one)));
      const rest = [
        ...texts
          // npm changes the last one by itself. Migrations that ran are never changed.
          .filter(({ path }) => !isUnder(path, [...paths, "prisma/migrations", "package.json", "package-lock.json"]))
          .map(({ path, text }) => ({ path, text: removeBlocks(text, gone) as string })),
        { path: "package.json", text: [...scripts.flat(), ...packages].join("\n") },
        { path: "scripts/features.json", text: JSON.stringify(removeFromMap(features, gone), null, 2) },
      ];
      const words = features[name].words.map((word) => word.toLowerCase());
      return rest.flatMap(({ path, text }) =>
        text.split("\n").flatMap((line) => (words.some((word) => line.toLowerCase().includes(word)) ? [`${name}: ${path}: ${line.trim().slice(0, 120)}`] : []))
      );
    });
    expect(left, "Put it between marks, or its path in scripts/features.json. See docs/ai/features.md").toEqual([]);
  });
});
