// automation:start
import { existsSync } from "node:fs";
// automation:end
import { readdirSync } from "node:fs";
import { loadEnvConfig } from "@next/env";
import { defineConfig, devices } from "@playwright/test";
import { SETUP_APP } from "./tests/e2e/setup-address";
import { OTHER_WEBSITE } from "./tests/e2e/other-website-address";

// So e2e helpers (e.g. DB updates) see the same DATABASE_URL as `npm run dev`.
loadEnvConfig(process.cwd());

/** An app that runs already, such as the one of scripts/dev-service.sh. Its pages are compiled, so nothing is started. */
const running = process.env.E2E_URL;

/** The tests that were asked for by name. None named: all of them. */
const named = readdirSync("tests/e2e")
  .flatMap((file) => /^(.+)\.spec\.ts$/.exec(file)?.[1] ?? [])
  .filter((name) => process.argv.some((word) => word.split("/").pop()!.replace(/\.spec\.ts$/, "") === name));
/** Other programs start only for their own test: their port can be taken. */
const runs = (name: string) => named.length === 0 || named.includes(name);

/** Both ways of docs/guide/single-sign-on.md. The fast one runs always. */
const sso: Record<string, string> =
  process.env.SSO_WAY === "oidc"
    ? { SSO_NAME: "Other website", SSO_ISSUER: OTHER_WEBSITE, SSO_CLIENT_ID: "app", SSO_CLIENT_SECRET: "only-for-this-test" }
    : { SSO_NAME: "Other website", SSO_LOGIN_URL: `${OTHER_WEBSITE}/sso`, SSO_JWKS_URL: `${OTHER_WEBSITE}/jwks` };

// automation:start
/** The Python service, for systems.spec.ts. Without its packages that test is skipped. */
const PYTHON = "services/automation/.venv/bin/python";
const AUTOMATION_SECRET = "whsec_b25seSBmb3IgdGhlIGJyb3dzZXIgdGVzdHMgb2YgdGhpcw==";
const automation: Record<string, string> = runs("systems") && existsSync(PYTHON) ? { AUTOMATION_URL: "http://localhost:3998", AUTOMATION_SECRET } : {};
// automation:end

export default defineConfig({
  testDir: "./tests/e2e",
  // One worker avoids two specs hitting the same Next/DB concurrently (flaky signup/login).
  fullyParallel: false,
  forbidOnly: !!process.env.CI,
  retries: process.env.CI ? 2 : 0,
  workers: 1,
  reporter: process.env.CI ? [["github"], ["line"]] : "html",
  // The development server compiles a page the first time someone opens it, which takes longer than the 5 seconds by default.
  expect: { timeout: 20_000 },
  use: {
    baseURL: running ?? "http://localhost:3000",
    trace: "on-first-retry",
  },
  projects: [{ name: "chromium", use: { ...devices["Desktop Chrome"] } }],
  webServer: running ? [] : [
    // The other website of sso.spec.ts.
    ...(runs("sso") ? [{ command: "npx tsx tests/e2e/other-website.mts", url: `${OTHER_WEBSITE}/jwks`, reuseExistingServer: false }] : []),
    // An empty app of its own, for setup.spec.ts.
    ...(runs("setup") ? [{ command: "npx tsx tests/e2e/setup-app.mts", url: `${SETUP_APP}/api/health`, reuseExistingServer: false, timeout: 180_000 }] : []),
    // automation:start
    ...(automation.AUTOMATION_URL
      ? [
          {
            command: `${PYTHON} -m uvicorn main:app --app-dir services/automation --port 3998`,
            url: "http://localhost:3998/health",
            reuseExistingServer: false,
            env: { AUTOMATION_SECRET, APP_URL: "http://localhost:3000" },
          },
        ]
      : []),
    // automation:end
    {
      command: "npm run dev",
      url: "http://localhost:3000",
      // When true, your manual server must be `npm run dev:e2e`, or auth rate limits can block signup/login e2e,
      // and needs `sso` below for sso.spec.ts.
      // When Playwright starts the server itself (nothing on :3000), `env` below always applies.
      reuseExistingServer: !process.env.CI,
      timeout: 180_000,
      env: {
        ...(process.env as Record<string, string>),
        E2E_SKIP_AUTH_RATE_LIMIT: "1",
        ...sso,
        // automation:start
        ...automation,
        // automation:end
      },
    },
  ],
});
