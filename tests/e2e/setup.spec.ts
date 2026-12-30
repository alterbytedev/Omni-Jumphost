/** A new app is set up in the browser, on a phone. It runs on a database of its own, see setup-app.mts. */
import AxeBuilder from "@axe-core/playwright";
import { expect, test } from "@playwright/test";
import { Client } from "pg";
import { getSetupDatabase, SETUP_APP } from "./setup-address";

test.use({ baseURL: SETUP_APP, viewport: { width: 360, height: 740 } });

async function query(sql: string) {
  const client = new Client({ connectionString: getSetupDatabase() });
  await client.connect();
  try {
    return (await client.query(sql)).rows;
  } finally {
    await client.end();
  }
}

test("the first visitor makes the admin, and then the page is closed", async ({ page }) => {
  test.setTimeout(6 * 60_000);
  await page.goto("/");
  await expect(page).toHaveURL(/\/setup$/, { timeout: 90_000 });
  await page.getByRole("region", { name: "Cookies" }).getByRole("button", { name: "OK" }).click();
  const { violations } = await new AxeBuilder({ page }).withTags(["wcag2a", "wcag2aa", "wcag21aa", "wcag22aa"]).analyze();
  expect.soft(violations.map(({ id }) => id)).toEqual([]);
  await page.screenshot({ path: "test-results/setup/account.png", fullPage: true });

  await page.getByLabel("Email").fill("admin@example.com");
  await page.getByLabel("Password", { exact: true }).fill("a-long-password");
  await page.getByRole("button", { name: "Make account" }).click();
  await expect(page).toHaveURL(/\/dashboard/, { timeout: 90_000 });

  expect(await query('SELECT multi_tenant, signup_enabled FROM "SiteConfig"')).toEqual([{ multi_tenant: false, signup_enabled: false }]);
  expect(await query('SELECT m.role, u."superAdmin" FROM "TenantMember" m JOIN "User" u ON u.id = m."userId"')).toEqual([{ role: "admin", superAdmin: true }]);
  await page.goto("/setup");
  await expect(page).toHaveURL(/\/dashboard/);
});
