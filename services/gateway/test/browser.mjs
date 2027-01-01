// What the scripts in this folder share: the settings, Docker, and a browser that is signed in.
import { execFileSync } from "node:child_process";
import { chromium } from "@playwright/test";

process.chdir(new URL("..", import.meta.url).pathname);
process.loadEnvFile(".env");
// The test servers are behind a profile of compose.yaml, and `docker compose exec` has to see them.
process.env.COMPOSE_PROFILES ||= "test";
export const env = process.env;
export const url = env.PUBLIC_URL || `https://localhost:${env.PORT}`;
export const compose = (...words) => execFileSync("docker", ["compose", ...words], { encoding: "utf8", maxBuffer: 2 ** 30, stdio: ["ignore", "pipe", "ignore"] });
export const wait = (ms) => new Promise((done) => setTimeout(done, ms));

let failed = 0;
export function check(name, ok, detail = "") {
  if (!ok) failed++;
  console.log(`${ok ? "PASS" : "FAIL"}  ${name}${detail && `  (${detail})`}`);
}
export function finish() {
  console.log(failed ? `\n${failed} failed` : "\nAll passed");
  process.exit(failed ? 1 : 0);
}

/** Collects everything that crosses the wire, both ways, and the tickets. */
export function record(page, traffic, tickets = []) {
  page.on("request", (r) => {
    traffic.push(r.url(), JSON.stringify(r.headers()));
    if (r.postData()) traffic.push(r.postData());
  });
  page.on("response", async (r) => {
    traffic.push(JSON.stringify(r.headers()));
    const body = await r.text().catch(() => "");
    traffic.push(body);
    if (r.url().endsWith("/api/sessions")) tickets.push(JSON.parse(body).data?.ticket);
  });
  page.on("websocket", (ws) => {
    traffic.push(ws.url());
    ws.on("framesent", ({ payload }) => traffic.push(String(payload)));
    ws.on("framereceived", ({ payload }) => traffic.push(String(payload)));
  });
}

/** Passwords, addresses and tickets must stay out of the browser and the logs. */
export function checkSecrets(traffic, tickets, addresses) {
  const wire = traffic.join("\n");
  const logs = compose("logs", "--no-color");
  const secrets = { "password of the host": env.TARGET_TEST_PASSWORD, "gateway secret": env.GATEWAY_SECRET };
  for (const [name, value] of Object.entries(secrets)) {
    const forms = [value, Buffer.from(value).toString("base64").replace(/=+$/, ""), encodeURIComponent(value)];
    check(`${name} is not in the browser traffic`, !forms.some((form) => wire.includes(form)), `${traffic.length} messages`);
    check(`${name} is not in the logs`, !forms.some((form) => logs.includes(form)));
  }
  check("no address of a host is in the browser traffic", !addresses.some((address) => wire.includes(address)));
  check("no ticket is in the logs", tickets.length > 0 && !tickets.some((ticket) => logs.includes(ticket)), `${tickets.length} tickets`);
}

export function checkPorts() {
  const ports = compose("ps", "--format", "{{.Service}} {{.Ports}}").split("\n").filter((line) => line.includes("->"));
  check("only the proxy has a port on this computer", ports.length === 1 && ports[0].startsWith("caddy"), ports.join("; "));
}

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
  // A list without hosts gets the test servers of `.env`.
  const importHosts = page.getByRole("button", { name: /^Import \d+ hosts/ });
  if (await importHosts.isVisible()) {
    await importHosts.click();
    await hostRow(page, "TEST").waitFor();
  }
  return { browser, context, page };
}

/** The row of a host in the menu. */
export const hostRow = (page, id) => page.getByRole("treeitem", { name: env[`TARGET_${id}_LABEL`], exact: true });

/** The session on show. Sessions in other tabs stay on the page, hidden. */
export const active = (page) => page.locator("main [data-pane=active]");

/** Clicks the host, and gives the text above the terminal when the session is open or refused. */
export async function connect(page, id) {
  // The status of the session before this one must not count.
  await page.evaluate(() => document.querySelector("main [data-pane=active] [role=status]")?.setAttribute("data-before", ""));
  await hostRow(page, id).click();
  await active(page).getByRole("heading", { level: 2, name: env[`TARGET_${id}_LABEL`], exact: true }).waitFor();
  // Notes are asked before every connect. A tab that is open already asks nothing.
  const ask = active(page).getByRole("button", { name: "Connect", exact: true });
  if (await ask.isVisible()) await ask.click();
  await page.waitForFunction(() => /^Status:(Connected|Not connected)/.test(document.querySelector("main [data-pane=active] [role=status]:not([data-before])")?.textContent ?? ""), null, { timeout: 20_000 }).catch(() => {});
  return (await active(page).locator("[role=status], [role=alert]").allInnerTexts()).join(" ").replace(/\s+/g, " ");
}
