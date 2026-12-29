/**
 * Prints the secret link that opens the setup wizard of a new app: `npm run setup:link`. Works for the
 * database and address in the settings of this computer or server. A new link ends the one before it.
 */
import "dotenv/config";

/** What is printed during a build stays in a log that others can read. */
if (process.env.CI || process.env.VERCEL) {
  console.error("Not in a build: the link would stay in its log. Run this in a terminal.");
  process.exit(1);
}

async function main() {
  const { env } = await import("@/config/env");
  const { prisma } = await import("@/lib/server/prisma");
  const { createSetupLink } = await import("@/lib/server/services/setup.service");
  try {
    const key = await createSetupLink();
    if (!key) {
      console.error(`${env.APP_URL} is set up already. Sign in at ${env.APP_URL}/login`);
      process.exitCode = 1;
      return;
    }
    console.log(`\nOpen this link to set up the app. It works once, for 24 hours. Keep it secret:\n\n  ${env.APP_URL}/setup#key=${key}\n`);
  } finally {
    await prisma.$disconnect();
  }
}

main().catch((error: unknown) => {
  console.error(error);
  process.exitCode = 1;
});
