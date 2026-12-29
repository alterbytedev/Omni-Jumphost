// What the scripts in this folder share: the settings, Docker, and a browser that is signed in.
import { execFileSync } from "node:child_process";
import { chromium } from "@playwright/test";

process.chdir(new URL("..", import.meta.url).pathname);
process.loadEnvFile(".env");
export const env = process.env;
export const url = env.PUBLIC_URL || `https://localhost:${env.PORT}`;
export const compose = (...words) => execFileSync("docker", ["compose", ...words], { encoding: "utf8", maxBuffer: 2 ** 30, stdio: ["ignore", "pipe", "ignore"] });
export const wait = (ms) => new Promise((done) => setTimeout(done, ms));

/** `watch` gets the page before the first request. */
export async function openHosts(watch = () => {}) {
  const browser = await chromium.launch();
  const context = await browser.newContext({ ignoreHTTPSErrors: true, viewport: { width: 1280, height: 900 } });
  const page = await context.newPage();
  watch(page);
  await page.goto(`${url}/login?callbackUrl=/dashboard/hosts`);
  await page.getByLabel("Email").fill(env.ADMIN_EMAIL);
  await page.getByLabel("Password", { exact: true }).fill(env.ADMIN_PASSWORD);
  await page.keyboard.press("Enter");
  await page.waitForURL(({ pathname }) => pathname === "/dashboard/hosts");
  return { browser, context, page };
}

/** The row of a host in the menu. */
export const hostRow = (page, id) => page.getByRole("treeitem", { name: env[`TARGET_${id}_LABEL`], exact: true });

/** Clicks the host, and gives the text above the terminal when the session is open or refused. */
export async function connect(page, id) {
  // The status of the session before this one must not count.
  await page.evaluate(() => document.querySelector("main [role=status]")?.setAttribute("data-before", ""));
  await hostRow(page, id).click();
  await page.getByRole("heading", { level: 1, name: env[`TARGET_${id}_LABEL`], exact: true }).waitFor();
  await page.waitForFunction(() => /^Status:(Connected|Not connected)/.test(document.querySelector("main [role=status]:not([data-before])")?.textContent ?? ""), null, { timeout: 20_000 }).catch(() => {});
  return (await page.locator("main [role=status], main [role=alert]").allInnerTexts()).join(" ").replace(/\s+/g, " ");
}
