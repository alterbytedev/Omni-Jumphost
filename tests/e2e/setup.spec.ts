/** A new app is set up in the browser, on a phone. It runs on a database of its own, see setup-app.mts. */
import { spawnSync } from "node:child_process";
import { readFileSync } from "node:fs";
import AxeBuilder from "@axe-core/playwright";
import { expect, test, type Browser, type Page } from "@playwright/test";
import { Client } from "pg";
import { MAIL_PASSWORD, startMailServer } from "./mail-server";
import { getSetupDatabase, getSetupEnv, SETUP_APP, SETUP_OUTPUT } from "./setup-address";

const PASSWORD = "a-long-password";
const links: string[] = [];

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

const runSetupLink = () => spawnSync("npm", ["run", "-s", "setup:link"], { env: getSetupEnv(), encoding: "utf8" });

function makeLink() {
  const { stdout, stderr } = runSetupLink();
  const link = /http\S+\/setup#key=\S+/.exec(stdout)?.[0];
  expect(link, stderr).toBeDefined();
  links.push(link!);
  return link!;
}

/** Easy to use for everyone, and no wider than a phone. With a picture, light and dark. */
async function look(page: Page, name: string) {
  // The answer of an action draws the page again, and colours change slowly.
  await page.waitForLoadState("networkidle");
  await expect(page).toHaveTitle(/Set up/);
  await page.waitForTimeout(300);
  const { violations } = await new AxeBuilder({ page }).withTags(["wcag2a", "wcag2aa", "wcag21a", "wcag21aa", "wcag22aa", "best-practice"]).analyze();
  expect.soft(violations.map(({ id, nodes }) => `${id}: ${nodes[0].html}`), name).toEqual([]);
  expect.soft(await page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth), `${name} fits`).toBeLessThanOrEqual(0);
  for (const theme of ["dark", "light"]) {
    await page.evaluate((dark) => document.documentElement.classList.toggle("dark", dark), theme === "dark");
    await page.waitForTimeout(300);
    await page.screenshot({ path: `test-results/setup/${name}-${theme}.png`, fullPage: true });
  }
}

async function openInNewBrowser(browser: Browser, link: string) {
  const page = await (await browser.newContext({ baseURL: SETUP_APP, viewport: { width: 360, height: 740 } })).newPage();
  await page.goto(link);
  return page;
}

test("a new app is set up in the browser, once", async ({ page, browser }) => {
  test.setTimeout(6 * 60_000);
  const mail = await startMailServer();
  const heading = (name: string) => page.getByRole("heading", { level: 1, name });

  await test.step("without a link there is only how to get one", async () => {
    await page.goto("/login");
    await expect(page).toHaveURL(/\/setup$/, { timeout: 90_000 });
    await expect(page.getByText("npm run setup:link")).toBeVisible();
    await expect(page.locator("form")).toHaveCount(0);
    await page.getByRole("region", { name: "Cookies" }).getByRole("button", { name: "OK" }).click();
    await look(page, "no-link");
    // In a tab that shows this page already.
    await page.goto("/setup#key=wrong");
    await expect(page.getByText("does not work any more")).toBeVisible();
    await expect(page).toHaveURL(/\/setup$/);
  });

  await test.step("the link opens once, and leaves the address", async () => {
    const replaced = makeLink();
    const link = makeLink();
    const late = await openInNewBrowser(browser, replaced);
    await expect(late.getByText("does not work any more")).toBeVisible();
    await page.goto(link);
    await expect(heading("Your account")).toBeVisible();
    await expect(page).toHaveURL(/\/setup$/);
    await late.goto(link);
    await expect(late.getByText("does not work any more")).toBeVisible();
    await late.context().close();
  });

  await test.step("two requests for the first admin at the same moment make one", async () => {
    await page.getByRole("button", { name: "Make account" }).click();
    await expect(page.getByText("Enter a valid email address")).toBeVisible();
    await look(page, "1-account");
    const other = await browser.newContext({ baseURL: SETUP_APP });
    await other.addCookies(await page.context().cookies(`${SETUP_APP}/setup`));
    const second = await other.newPage();
    await second.goto("/setup");
    for (const [index, tab] of [page, second].entries()) {
      await tab.getByLabel("Email").fill(`admin${index}@example.com`);
      await tab.getByLabel("Password", { exact: true }).fill(PASSWORD);
    }
    await Promise.all([page, second].map((tab) => tab.getByRole("button", { name: "Make account" }).click()));
    // One goes on, and the other reads why not.
    const refusal = /at the same time|done already/;
    const outcomes = [page, second].map(async (tab) => {
      const isRefused = tab.locator("form").getByText(refusal);
      await expect(isRefused.or(tab.getByRole("heading", { level: 1, name: "Your app" }))).toBeVisible({ timeout: 60_000 });
      return isRefused.isVisible();
    });
    expect((await Promise.all(outcomes)).sort()).toEqual([false, true]);
    expect(await query('SELECT id FROM "User" WHERE "superAdmin"')).toHaveLength(1);
    await other.close();
  });

  await test.step("goes on where it was, also in another browser", async () => {
    await page.reload();
    await expect(heading("Your app")).toBeVisible();
    const moved = await openInNewBrowser(browser, makeLink());
    await expect(moved.getByRole("heading", { level: 1, name: "Your app" })).toBeVisible();
    await moved.context().close();
    await page.reload();
    await expect(page.getByText("npm run setup:link")).toBeVisible();
    await page.goto(makeLink());
    await expect(heading("Your app")).toBeVisible();
  });

  await test.step("one team with sign-up closed, when only the name is filled in", async () => {
    await expect(page.getByRole("radio", { name: "One company or team" })).toBeChecked();
    await expect(page.getByRole("radio", { name: "Only people you invite" })).toBeChecked();
    await page.getByLabel("Name of the app").fill("Acme Works");
    await look(page, "2-app");
    await page.getByRole("button", { name: "Continue" }).click();
    await expect(heading("Email")).toBeVisible();
    expect(await query('SELECT multi_tenant, signup_enabled FROM "SiteConfig"')).toEqual([{ multi_tenant: false, signup_enabled: false }]);
    expect(await query('SELECT t.name, m.role, u."superAdmin" FROM "Tenant" t JOIN "TenantMember" m ON m."tenantId" = t.id JOIN "User" u ON u.id = m."userId"')).toEqual([
      { name: "Acme Works", role: "admin", superAdmin: true },
    ]);
  });

  await test.step("a test email says what is wrong, and then arrives", async () => {
    await page.getByLabel("Mail server", { exact: true }).fill("localhost");
    await page.getByLabel("Port").fill(String(mail.port));
    await page.getByLabel("User").fill("mailer");
    await page.getByLabel("Password of the mail server").fill("wrong-password");
    await page.getByLabel("Sender").fill("noreply@example.com");
    await page.getByRole("button", { name: "Save and send test email" }).click();
    await expect(page.getByText("refused the user or password")).toBeVisible();
    await look(page, "3-email-refused");
    await page.getByLabel("Password of the mail server").fill(MAIL_PASSWORD);
    await page.getByRole("button", { name: "Save and send test email" }).click();
    await expect(page.getByText("The test is on its way")).toBeVisible();
    await look(page, "3-email-sent");
    expect(mail.messages).toHaveLength(1);
    expect(mail.messages[0]).toContain("Email works at Acme Works");
    const saved = JSON.stringify(await query('SELECT * FROM "AppSetting"'));
    expect(saved).toContain("SMTP_PASS");
    expect(saved).not.toContain(MAIL_PASSWORD);
  });

  await test.step("closes for good, with the name everywhere", async () => {
    const used = await page.context().cookies(`${SETUP_APP}/setup`);
    await page.getByRole("button", { name: "Finish" }).click();
    await expect(page).toHaveURL(/\/(dashboard|login)/, { timeout: 90_000 });
    if (page.url().includes("/login")) {
      // The other request made the admin, so this browser is not signed in.
      const [{ email }] = await query('SELECT email FROM "User" WHERE "superAdmin"');
      await page.getByLabel("Email").fill(email);
      await page.getByLabel("Password", { exact: true }).fill(PASSWORD);
      await page.getByRole("button", { name: "Sign in" }).click();
      await expect(page).toHaveURL(/\/dashboard/, { timeout: 90_000 });
    }
    await expect(page).toHaveTitle(/Acme Works/);
    await page.setViewportSize({ width: 1280, height: 800 });
    await expect(page.getByRole("link", { name: "Acme Works" }).first()).toBeVisible();
    // Also with the cookie that was right until now.
    await page.context().addCookies(used);
    await page.goto("/setup");
    await expect(page).toHaveURL(/\/dashboard/);
    const again = runSetupLink();
    expect(again.status).toBe(1);
    expect(again.stderr).toContain("is set up already");
  });

  await test.step("no key is in the output of the server", async () => {
    const output = readFileSync(SETUP_OUTPUT, "utf8");
    // The output is there, and has the calls.
    expect(output).toContain("/setup");
    for (const link of links) expect(output).not.toContain(link.split("#key=")[1]);
    expect(output).not.toContain(PASSWORD);
    expect(output).not.toContain(MAIL_PASSWORD);
  });

  mail.stop();
});
