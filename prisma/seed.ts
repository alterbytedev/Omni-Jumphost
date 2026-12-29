import "dotenv/config";
import { prisma } from "@/lib/server/prisma";
import { hashPassword } from "@/lib/server/password";
import { giveTenant, saveAdminAccount, skipSetup } from "@/lib/server/services/setup.service";
import { findSiteConfig } from "@/lib/server/site-config";
import { siteConfig } from "@/config/site";

const DEV_ADMIN_EMAIL = "admin@admin.com";
const DEV_ADMIN_PASSWORD = "admin123";

function getAdminCredentials(): { email: string; password: string } | null {
  const email = process.env.ADMIN_EMAIL;
  const password = process.env.ADMIN_PASSWORD;

  if (email && password) {
    return { email, password };
  }

  if (process.env.NODE_ENV === "development") {
    return { email: DEV_ADMIN_EMAIL, password: DEV_ADMIN_PASSWORD };
  }

  return null;
}

/** For an install without a person. Else the first admin is made in the browser, with `npm run setup:link`. */
async function main() {
  const creds = getAdminCredentials();
  if (!creds) {
    console.log("No ADMIN_EMAIL and ADMIN_PASSWORD, so no admin was made. On a new site: npm run setup:link");
    return;
  }

  const email = creds.email.toLowerCase().trim();
  const existing = await prisma.user.findFirst({
    where: { email: { equals: email, mode: "insensitive" }, superAdmin: true, accounts: { some: { providerId: "credential" } } },
    select: { id: true },
  });
  // This runs on every deploy. A super admin keeps the password they chose.
  const passwordHash = existing ? undefined : await hashPassword(creds.password);

  await prisma.$transaction(async (tx) => {
    const id = passwordHash ? await saveAdminAccount(tx, email, passwordHash) : existing!.id;
    // A first tenant, so the super admin can try everything at once. An app for one team keeps its only one.
    const isOneTeam = (await findSiteConfig(tx))?.multiTenant === false;
    await giveTenant(tx, id, siteConfig.name, isOneTeam);
    await skipSetup(tx);
  });
  console.log(existing ? "Admin already exists, left as it is." : `Admin made: ${email}`);
}

main()
  .catch((e) => {
    console.error(e);
    process.exit(1);
  })
  .finally(async () => {
    await prisma.$disconnect();
  });
