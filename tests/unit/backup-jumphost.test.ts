import { spawnSync } from "node:child_process";
import { chmodSync, existsSync, mkdirSync, mkdtempSync, readdirSync, readFileSync, rmSync, statSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join, resolve } from "node:path";
import { gzipSync } from "node:zlib";
import { afterEach, beforeEach, describe, expect, it } from "vitest";

/** With a `docker` of our own, which only notes what it was asked. */
const SCRIPT = resolve("scripts/backup-jumphost.sh");

let folder: string;
beforeEach(() => {
  folder = mkdtempSync(join(tmpdir(), "jumphost-backup-"));
  mkdirSync(join(folder, "bin"));
  writeFileSync(join(folder, "bin/docker"), `#!/usr/bin/env bash\necho "$*" >> "${folder}/asked"\n[[ "$*" == *fail-me* ]] && exit 1\n[[ "$*" == *pg_dump* && -e "${folder}/broken" ]] && exit 1\n[[ "$*" == *psql* ]] && cat > "${folder}/restored"\necho data\n`);
  chmodSync(join(folder, "bin/docker"), 0o755);
  writeFileSync(join(folder, ".env"), "VAULT_KEY=one\n");
});
afterEach(() => rmSync(folder, { recursive: true, force: true }));

const run = (args: string[] = [], env: Record<string, string> = {}) =>
  spawnSync("bash", [SCRIPT, ...args], {
    env: { ...process.env, PATH: `${folder}/bin:${process.env.PATH}`, ENV_FILE: join(folder, ".env"), BACKUP_DIR: join(folder, "saved"), ...env },
    input: "no\n",
  });
const backups = () => readdirSync(join(folder, "saved")).sort();
const asked = () => (existsSync(join(folder, "asked")) ? readFileSync(join(folder, "asked"), "utf8") : "");

/** A backup as the script makes it. */
function saved(name: string, key = "one") {
  const path = join(folder, "saved", name);
  mkdirSync(path, { recursive: true });
  writeFileSync(join(path, "database.sql.gz"), gzipSync("SELECT 1;\n"));
  writeFileSync(join(path, "gateway-data.tar.gz"), "keys");
  writeFileSync(join(path, "env"), `VAULT_KEY=${key}\n`);
  return path;
}

describe.skipIf(process.platform !== "linux")("the backup of the jump host", () => {
  it("saves the database, the settings and the host keys, for this account only", () => {
    expect(run().status).toBe(0);
    const [name] = backups();
    expect(readdirSync(join(folder, "saved", name!)).sort()).toEqual(["database.sql.gz", "env", "gateway-data.tar.gz"]);
    expect(statSync(join(folder, "saved", name!, "env")).mode & 0o077).toBe(0);
  });

  it("keeps only the newest ones, and touches nothing else in the folder", () => {
    saved("20200101-000000");
    saved("20200102-000000");
    saved("mine");
    expect(run([], { KEEP: "2" }).status).toBe(0);
    expect(backups()).toEqual(["20200102-000000", expect.stringMatching(/^\d{8}-\d{6}$/), "mine"]);
  });

  it("is no backup when the database could not be read", () => {
    writeFileSync(join(folder, "broken"), "");
    expect(run().status).not.toBe(0);
    expect(backups().every((name) => name.endsWith(".partial"))).toBe(true);
  });

  it("restores only after a yes, and never with another VAULT_KEY", () => {
    expect(run(["restore", saved("20200101-000000")]).status).not.toBe(0);
    expect(run(["restore", saved("20200102-000000", "two")], { YES: "1" }).status).not.toBe(0);
    expect(asked()).toBe("");
    expect(run(["restore", saved("20200103-000000")], { YES: "1" }).status).toBe(0);
    expect(readFileSync(join(folder, "restored"), "utf8")).toBe("DROP SCHEMA public CASCADE; CREATE SCHEMA public;\nSELECT 1;\n");
    expect(asked()).toMatch(/stop app gateway[\s\S]*psql[\s\S]*up -d app gateway/);
  });
});
