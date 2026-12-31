import { execFileSync, spawnSync } from "node:child_process";
import { mkdtempSync, readFileSync, rmSync, statSync } from "node:fs";
import { tmpdir } from "node:os";
import { join, resolve } from "node:path";
import { afterEach, beforeEach, describe, expect, it } from "vitest";

/** Only what the script writes: NO_START keeps Docker out of it, and the settings file is a temporary one. */
const SCRIPT = resolve("scripts/install-jumphost.sh");
const SECRETS = ["POSTGRES_PASSWORD", "BETTER_AUTH_SECRET", "VAULT_KEY", "GATEWAY_SECRET", "RUNNER_SECRET"];

let folder: string;
let file: string;
beforeEach(() => {
  folder = mkdtempSync(join(tmpdir(), "jumphost-install-"));
  file = join(folder, ".env");
});
afterEach(() => rmSync(folder, { recursive: true, force: true }));

const env = (answers: Record<string, string>): NodeJS.ProcessEnv => ({ ...process.env, ENV_FILE: file, NO_START: "1", COMPOSE_PROJECT_NAME: "jumphost-unit-test", MODE: "", ADDRESS: "", PORT: "", BIND: "", ...answers });
function install(answers: Record<string, string>) {
  execFileSync("bash", [SCRIPT], { env: env(answers), stdio: "pipe" });
  return Object.fromEntries(
    readFileSync(file, "utf8").split("\n").filter((line) => line && !line.startsWith("#")).map((line) => [line.slice(0, line.indexOf("=")), line.slice(line.indexOf("=") + 1)])
  );
}
const refused = (answers: Record<string, string>) => spawnSync("bash", [SCRIPT], { env: env(answers), input: "" }).status !== 0;

describe.skipIf(process.platform !== "linux")("the installer of the jump host", () => {
  const byIp = { MODE: "ip", ADDRESS: "10.9.9.9", PORT: "18443" };

  it("opens by IP address and port, with a certificate for that address", () => {
    expect(install(byIp)).toMatchObject({
      BIND_ADDRESS: "0.0.0.0", PORT: "18443", PUBLIC_URL: "https://10.9.9.9:18443", SITE_ADDRESS: "https://10.9.9.9:18443", DEFAULT_SNI: "10.9.9.9",
    });
  });

  it("leaves port 443 out of the address, as a browser does", () => {
    expect(install({ ...byIp, PORT: "443" }).PUBLIC_URL).toBe("https://10.9.9.9");
  });

  it("speaks plain HTTP behind a load balancer on a domain", () => {
    expect(install({ MODE: "proxy", ADDRESS: "https://jump.example.com/", PORT: "18443", BIND: "10.0.0.20" })).toMatchObject({
      BIND_ADDRESS: "10.0.0.20", PUBLIC_URL: "https://jump.example.com", SITE_ADDRESS: "http://:18443", DEFAULT_SNI: "localhost",
    });
  });

  it("makes its secrets once, readable by the owner only", () => {
    const first = install(byIp);
    for (const name of SECRETS) expect(first[name]?.length, name).toBeGreaterThanOrEqual(32);
    expect(first.GATEWAY_SECRET).toMatch(/^whsec_[A-Za-z0-9+/]{43}=$/);
    expect(statSync(file).mode & 0o077).toBe(0);
    const second = install({ MODE: "proxy", ADDRESS: "jump.example.com", PORT: "18443", BIND: "127.0.0.1" });
    for (const name of SECRETS) expect(second[name], name).toBe(first[name]);
    expect(readFileSync(file, "utf8").match(/^PORT=/gm)).toHaveLength(1);
  });

  it.each([
    { MODE: "proxy", ADDRESS: "example.com/jump", PORT: "18443" },
    { MODE: "ip", ADDRESS: "jump.example.com", PORT: "18443" },
    { MODE: "ip", ADDRESS: "10.9.9.9", PORT: "70000" },
    { MODE: "ip", ADDRESS: "10.9.9.9", PORT: "abc" },
    { MODE: "other", ADDRESS: "10.9.9.9", PORT: "18443" },
  ])("refuses %o", (answers) => {
    expect(refused(answers)).toBe(true);
  });

  it("does not guess answers without a terminal", () => {
    expect(refused({})).toBe(true);
  });
});
