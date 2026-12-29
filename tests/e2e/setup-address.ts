import { tmpdir } from "node:os";
import { join } from "node:path";

/** Where setup-app.mts listens. Is the port taken by another app? `E2E_SETUP_PORT=4997 npx playwright test setup` */
export const SETUP_PORT = Number(process.env.E2E_SETUP_PORT || 3997);
export const SETUP_APP = `http://localhost:${SETUP_PORT}`;
/** Everything the app wrote in the terminal. */
export const SETUP_OUTPUT = join(tmpdir(), `setup-app-${SETUP_PORT}.log`);

/** An empty database next to the one in DATABASE_URL. It is deleted every time, so never near real data. */
export function getSetupDatabase(): string {
  const url = new URL(process.env.DATABASE_URL!);
  if (!["localhost", "127.0.0.1", "[::1]"].includes(url.hostname)) {
    throw new Error(`setup.spec.ts only works with a PostgreSQL on this computer, not with ${url.hostname}.`);
  }
  url.pathname = "/setup_check";
  return url.href;
}

/** As on a new server: only the three settings that are required. */
export function getSetupEnv(): NodeJS.ProcessEnv {
  const env: NodeJS.ProcessEnv = {
    ...process.env,
    DATABASE_URL: getSetupDatabase(),
    APP_URL: SETUP_APP,
    BETTER_AUTH_SECRET: process.env.SETUP_SECRET || "only-for-the-test-of-the-setup-wizard",
  };
  // Empty, or Next.js takes them from .env.
  for (const name of ["DATABASE_DIRECT_URL", "BETTER_AUTH_URL", "ADMIN_EMAIL", "ADMIN_PASSWORD", "SSO_NAME"]) env[name] = "";
  // automation:start
  env.AUTOMATION_URL = "";
  // automation:end
  for (const name of ["HOST", "PORT", "USER", "PASS", "FROM"]) env[`SMTP_${name}`] = "";
  for (const name of ["ACCOUNT_ID", "ACCESS_KEY_ID", "SECRET_ACCESS_KEY", "BUCKET_NAME", "PUBLIC_URL"]) env[`R2_${name}`] = "";
  for (const name of ["PUBLIC_KEY", "PRIVATE_KEY", "SUBJECT"]) env[`VAPID_${name}`] = "";
  // `setup:link` refuses in a build, and this is none.
  delete env.CI;
  delete env.VERCEL;
  return env;
}
