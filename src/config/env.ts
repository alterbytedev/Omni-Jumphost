import { z } from "zod";
import { readTargets } from "./targets";

/**
 * Single validated server/runtime env surface. Import from server code and route handlers only.
 */
const emptyToUndefined = z.preprocess(
  (v: unknown) => (v === "" || v === undefined ? undefined : v),
  z.string().optional()
);

const envSchema = z.object({
  NODE_ENV: z.enum(["development", "production", "test"]).default("development"),
  DATABASE_URL: z.string().min(1, "DATABASE_URL is required"),
  /** The same database without a pooler such as PgBouncer between. Migrations and live updates need it. */
  DATABASE_DIRECT_URL: emptyToUndefined,
  /** Most connections of this server. All servers together stay below what the database allows. */
  DATABASE_POOL_MAX: z.preprocess((v) => (v === "" || v === undefined ? 10 : v), z.coerce.number().int().min(1)),
  APP_URL: z.preprocess(
    (v) => (v === "" || v === undefined ? (process.env.NODE_ENV === "production" ? undefined : "http://localhost:3000") : v),
    z.string("APP_URL is required on a deployed site, such as https://app.example.com").url()
  ),
  /** Better Auth signing secret (generate with `npx @better-auth/cli secret`) */
  BETTER_AUTH_SECRET: z
    .string()
    .min(32, "BETTER_AUTH_SECRET is required (min 32 chars)")
    // Everyone can read .env.example. With its text as secret, anyone can make links that change accounts.
    .refine((value) => !value.startsWith("replace-with"), "BETTER_AUTH_SECRET is still the example. Make one with `openssl rand -base64 32`"),
  /** Base URL for Better Auth (defaults to APP_URL) */
  BETTER_AUTH_URL: z.preprocess(
    (v) => (v === "" || v === undefined ? undefined : v),
    z.string().url().optional()
  ),
  /** Email, file storage and push can also be set in the dashboard. Read these only in src/lib/server/settings.ts */
  SMTP_HOST: emptyToUndefined,
  /** 587 when left out, see settings.ts */
  SMTP_PORT: z.preprocess((value) => (value === "" ? undefined : value), z.coerce.number().int().optional().catch(undefined)),
  SMTP_USER: emptyToUndefined,
  SMTP_PASS: emptyToUndefined,
  /** Timed jobs run in this server. Set to false on all but one server when several run. */
  CRON_ENABLED: z.preprocess((value) => value !== "false" && value !== false, z.boolean()),
  /** Lets the scheduler of the host start a job at /api/cron/<name>. Vercel sends it by itself. */
  CRON_SECRET: emptyToUndefined,
  /** No default: mail services refuse a sender from a domain that is not yours. */
  SMTP_FROM: emptyToUndefined,
  R2_ACCOUNT_ID: emptyToUndefined,
  R2_ACCESS_KEY_ID: emptyToUndefined,
  R2_SECRET_ACCESS_KEY: emptyToUndefined,
  R2_BUCKET_NAME: emptyToUndefined,
  R2_PUBLIC_URL: emptyToUndefined,
  /** Signing in through another website, see docs/guide/single-sign-on.md. Read by src/config/sso.ts */
  SSO_NAME: emptyToUndefined,
  SSO_ISSUER: emptyToUndefined,
  SSO_CLIENT_ID: emptyToUndefined,
  SSO_CLIENT_SECRET: emptyToUndefined,
  SSO_LOGIN_URL: emptyToUndefined,
  SSO_PUBLIC_KEY: emptyToUndefined,
  SSO_JWKS_URL: emptyToUndefined,
  // automation:start
  /** The Python service in services/automation, see docs/guide/other-systems.md. Read by src/config/systems.ts */
  AUTOMATION_URL: emptyToUndefined,
  AUTOMATION_SECRET: emptyToUndefined,
  // automation:end
  /** Shared with services/gateway: signs the request that trades a ticket for the settings of a session. */
  GATEWAY_SECRET: z.preprocess((v) => (v === "" ? undefined : v), z.string().regex(/^whsec_[A-Za-z0-9+/]{32,}={0,2}$/, "Make one: echo \"whsec_$(openssl rand -base64 32)\"").optional()),
  /** Where guacd writes the screen recordings, shared with it. Without it they cannot be watched. */
  RECORDINGS_DIR: emptyToUndefined,
  /** More addresses of this site at which sessions may start, besides APP_URL. Separated by commas. */
  MORE_URLS: emptyToUndefined,
  /** The service that runs the browsers, services/browser-runner, and the secret that signs requests to it. */
  RUNNER_URL: emptyToUndefined,
  RUNNER_SECRET: z.preprocess((v) => (v === "" ? undefined : v), z.string().regex(/^whsec_[A-Za-z0-9+/]{32,}={0,2}$/, "Make one: echo \"whsec_$(openssl rand -base64 32)\"").optional()),
  /** Encrypts the passwords of hosts, see src/lib/server/vault.ts. 32 random bytes as base64. */
  VAULT_KEY: z.preprocess((v) => (v === "" ? undefined : v), z.string().regex(/^[A-Za-z0-9+/]{43}=$/, "Make one: openssl rand -base64 32").optional()),
  /** Push notifications: all three, or none and the app makes its own keys */
  VAPID_PUBLIC_KEY: emptyToUndefined,
  VAPID_PRIVATE_KEY: emptyToUndefined,
  /** The push services write here when something is wrong, such as mailto:you@example.com */
  VAPID_SUBJECT: emptyToUndefined,
  // payments:start
  /** Payments, see src/config/payments.ts. The keys stay here, never in the database. */
  STRIPE_SECRET_KEY: emptyToUndefined,
  STRIPE_WEBHOOK_SECRET: emptyToUndefined,
  XENDIT_SECRET_KEY: emptyToUndefined,
  /** Xendit sends it back with every message, so a message from anyone else is refused. */
  XENDIT_CALLBACK_TOKEN: emptyToUndefined,
  // payments:end
  /** Set by Vercel. The error log keeps them, to know which version failed. */
  VERCEL_GIT_COMMIT_SHA: emptyToUndefined,
  VERCEL_ENV: emptyToUndefined,
});

const LOCAL_ADDRESS = /^https?:\/\/(localhost|127\.0\.0\.1)(?=[:/]|$)/;

/**
 * On Vercel a missing address, or the localhost one of .env.example, becomes the
 * address Vercel gives the site. Links in emails would lead nowhere otherwise.
 */
function deployedUrl(url: string | undefined): string | undefined {
  if (url && !LOCAL_ADDRESS.test(url)) return url;
  const { VERCEL_ENV } = process.env;
  const host =
    VERCEL_ENV === "production"
      ? process.env.VERCEL_PROJECT_PRODUCTION_URL
      : VERCEL_ENV === "preview"
        ? process.env.VERCEL_BRANCH_URL || process.env.VERCEL_URL
        : undefined;
  return host ? `https://${host}` : url;
}

/** Half a set-up is an error at the start, not a notification that never arrives. */
function checkPush(publicKey?: string, privateKey?: string, subject?: string) {
  if (!publicKey && !privateKey && !subject) return;
  if (!publicKey || !privateKey || !subject) {
    throw new Error("Set VAPID_PUBLIC_KEY, VAPID_PRIVATE_KEY and VAPID_SUBJECT, or none of them. See docs/guide/getting-started.md");
  }
  if (!subject.startsWith("mailto:")) throw new Error("VAPID_SUBJECT is an address such as mailto:you@example.com");
}

function loadEnv() {
  const result = envSchema.safeParse({
    NODE_ENV: process.env.NODE_ENV,
    DATABASE_URL: process.env.DATABASE_URL,
    DATABASE_DIRECT_URL: process.env.DATABASE_DIRECT_URL,
    DATABASE_POOL_MAX: process.env.DATABASE_POOL_MAX,
    APP_URL: deployedUrl(process.env.APP_URL),
    BETTER_AUTH_SECRET: process.env.BETTER_AUTH_SECRET,
    BETTER_AUTH_URL: process.env.BETTER_AUTH_URL && deployedUrl(process.env.BETTER_AUTH_URL),
    SMTP_HOST: process.env.SMTP_HOST,
    SMTP_PORT: process.env.SMTP_PORT,
    SMTP_USER: process.env.SMTP_USER,
    SMTP_PASS: process.env.SMTP_PASS,
    CRON_ENABLED: process.env.CRON_ENABLED,
    CRON_SECRET: process.env.CRON_SECRET,
    SMTP_FROM: process.env.SMTP_FROM,
    R2_ACCOUNT_ID: process.env.R2_ACCOUNT_ID,
    R2_ACCESS_KEY_ID: process.env.R2_ACCESS_KEY_ID,
    R2_SECRET_ACCESS_KEY: process.env.R2_SECRET_ACCESS_KEY,
    R2_BUCKET_NAME: process.env.R2_BUCKET_NAME,
    R2_PUBLIC_URL: process.env.R2_PUBLIC_URL,
    SSO_NAME: process.env.SSO_NAME,
    SSO_ISSUER: process.env.SSO_ISSUER,
    SSO_CLIENT_ID: process.env.SSO_CLIENT_ID,
    SSO_CLIENT_SECRET: process.env.SSO_CLIENT_SECRET,
    SSO_LOGIN_URL: process.env.SSO_LOGIN_URL,
    SSO_PUBLIC_KEY: process.env.SSO_PUBLIC_KEY,
    SSO_JWKS_URL: process.env.SSO_JWKS_URL,
    // automation:start
    AUTOMATION_URL: process.env.AUTOMATION_URL,
    AUTOMATION_SECRET: process.env.AUTOMATION_SECRET,
    // automation:end
    GATEWAY_SECRET: process.env.GATEWAY_SECRET,
    RECORDINGS_DIR: process.env.RECORDINGS_DIR,
    MORE_URLS: process.env.MORE_URLS,
    RUNNER_URL: process.env.RUNNER_URL,
    RUNNER_SECRET: process.env.RUNNER_SECRET,
    VAULT_KEY: process.env.VAULT_KEY,
    VAPID_PUBLIC_KEY: process.env.VAPID_PUBLIC_KEY,
    VAPID_PRIVATE_KEY: process.env.VAPID_PRIVATE_KEY,
    VAPID_SUBJECT: process.env.VAPID_SUBJECT,
    // payments:start
    STRIPE_SECRET_KEY: process.env.STRIPE_SECRET_KEY,
    STRIPE_WEBHOOK_SECRET: process.env.STRIPE_WEBHOOK_SECRET,
    XENDIT_SECRET_KEY: process.env.XENDIT_SECRET_KEY,
    XENDIT_CALLBACK_TOKEN: process.env.XENDIT_CALLBACK_TOKEN,
    // payments:end
    VERCEL_GIT_COMMIT_SHA: process.env.VERCEL_GIT_COMMIT_SHA,
    VERCEL_ENV: process.env.VERCEL_ENV,
  });

  if (!result.success) {
    const lines = result.error.issues.map(
      (issue) => `  - ${issue.path.length ? issue.path.join(".") : "env"}: ${issue.message}`
    );
    throw new Error(
      `Invalid environment variables:\n${lines.join("\n")}\nCopy .env.example to .env and see docs/guide/getting-started.md (Settings).`
    );
  }

  const d = result.data;
  checkPush(d.VAPID_PUBLIC_KEY, d.VAPID_PRIVATE_KEY, d.VAPID_SUBJECT);
  const betterAuthUrl = d.BETTER_AUTH_URL ?? d.APP_URL;
  // A real site, not `npm run dev` and not a build that is tried on this computer.
  const isDeployed = d.NODE_ENV === "production" && !LOCAL_ADDRESS.test(d.APP_URL);
  // env.development is in git, so everyone knows the secret in it.
  if (isDeployed && d.BETTER_AUTH_SECRET.startsWith("only-for-development")) {
    throw new Error("BETTER_AUTH_SECRET is the one for development. Make your own with `openssl rand -base64 32`");
  }
  return {
    ...d,
    /** The machines to connect to, with their passwords: never send this to a browser. */
    targets: readTargets(process.env),
    BETTER_AUTH_URL: betterAuthUrl,
    isProduction: d.NODE_ENV === "production",
    isDevelopment: d.NODE_ENV === "development",
    isDeployed,
  };
}

export const env = loadEnv();
