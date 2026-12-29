// The checks of step 1 in a real browser, against the running stack: node test/step1.mjs
import { execFileSync } from "node:child_process";
import { randomBytes } from "node:crypto";
import { chromium } from "@playwright/test";

process.chdir(new URL("..", import.meta.url).pathname);
const env = process.loadEnvFile(".env") ?? process.env;
const url = `https://localhost:${env.PORT}`;
const compose = (...words) => execFileSync("docker", ["compose", ...words], { encoding: "utf8", maxBuffer: 2 ** 30, stdio: ["ignore", "pipe", "ignore"] });
const wait = (ms) => new Promise((done) => setTimeout(done, ms));
let failed = 0;
const check = (name, ok, detail = "") => {
  if (!ok) failed++;
  console.log(`${ok ? "PASS" : "FAIL"}  ${name}${detail && `  (${detail})`}`);
};

const browser = await chromium.launch();
const context = await browser.newContext({ ignoreHTTPSErrors: true, viewport: { width: 1280, height: 900 } });
const page = await context.newPage();

// Everything that crosses the wire, both ways.
const traffic = [];
const tickets = [];
page.on("request", (r) => {
  traffic.push(r.url(), JSON.stringify(r.headers()));
  // The sign-in holds the password of the person, not of the host.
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

/** Opens a WebSocket with this ticket, and says whether the gateway accepted it. */
const tryTicket = (ticket) => page.evaluate((t) => new Promise((done) => {
  const ws = new WebSocket(`wss://${location.host}/gateway?ticket=${t}`, "guacamole");
  ws.onopen = () => { ws.close(); done("opened"); };
  ws.onerror = () => done("refused");
}), ticket);
const newTicket = (relay) => page.evaluate(async (r) => (await (await fetch("/api/sessions", {
  method: "POST", headers: { "Content-Type": "application/json" },
  body: JSON.stringify({ target: "TEST", relay: r, width: 800, height: 600 }),
})).json()).data.ticket, relay);

await page.goto(`${url}/login?callbackUrl=/dashboard/hosts`);
await page.getByLabel("Email").fill(env.ADMIN_EMAIL);
await page.getByLabel("Password", { exact: true }).fill(env.ADMIN_PASSWORD);
await page.keyboard.press("Enter");
await page.waitForURL(({ pathname }) => pathname === "/dashboard/hosts");

for (const relay of ["lite", "own"]) {
  console.log(`\n== relay: ${relay}`);
  await page.goto(`${url}/dashboard/hosts`);
  await page.getByText(relay === "lite" ? "guacamole-lite" : "Our own relay").click();
  await page.getByRole("button", { name: /^Connect to/ }).click();
  const connected = page.getByText(/First picture after \d+ ms/);
  await connected.waitFor({ timeout: 20_000 }).catch(() => {});
  const status = await page.getByRole("status").first().innerText();
  check("SSH session opens", /First picture/.test(status), status);
  await wait(1500);

  // Typed in the browser, read on the server: the whole way works.
  const word = randomBytes(6).toString("hex");
  await page.keyboard.type(`echo ${word} > /tmp/${relay}; stty size > /tmp/${relay}.size; clear; echo "Hello from ${relay}"\n`);
  await wait(1500);
  const read = (file) => { try { return compose("exec", "-T", "ssh-test", "cat", file).trim(); } catch { return ""; } };
  check("typed text reaches the server", read(`/tmp/${relay}`) === word);
  await page.setViewportSize({ width: 1000, height: 700 });
  await wait(800);
  await page.keyboard.type(`stty size > /tmp/${relay}.small\n`);
  await wait(800);
  check("the terminal follows the window", read(`/tmp/${relay}.small`) !== read(`/tmp/${relay}.size`), `${read(`/tmp/${relay}.size`)} -> ${read(`/tmp/${relay}.small`)}`);
  if (process.argv[2]) await page.screenshot({ path: `${process.argv[2]}/${relay}.png` });
  await page.setViewportSize({ width: 1280, height: 900 });
  await wait(15_000);
  check("still open after 15 idle seconds", await connected.isVisible());
  await page.getByRole("button", { name: "Disconnect" }).click();
  await page.getByText("The session ended.").waitFor({ timeout: 5000 }).catch(() => {});
  check("Disconnect ends it", await page.getByText("The session ended.").isVisible());
  await wait(1000);
  check("no SSH login is left on the server", !/sshd-session: \w+@/.test(compose("top", "ssh-test")));

  check("a used ticket is refused", await tryTicket(tickets.at(-1)) === "refused");
  const old = await newTicket(relay);
  const fresh = await newTicket(relay);
  check("a fresh ticket opens", await tryTicket(fresh) === "opened");
  await wait(31_000);
  check("a ticket of 31 seconds is refused", await tryTicket(old) === "refused");
}
check("an unknown ticket is refused", await tryTicket("x".repeat(43)) === "refused");

console.log("\n== secrets");
const redeem = await context.request.post(`${url}/api/sessions/redeem`, { data: { ticket: await newTicket("own") } });
check("the browser cannot trade a ticket", redeem.status() === 404, `HTTP ${redeem.status()}`);
const wire = traffic.join("\n");
const logs = compose("logs", "--no-color");
const secrets = { "password of the host": env.TARGET_TEST_PASSWORD, "address of the host": env.TARGET_TEST_HOST, "gateway secret": env.GATEWAY_SECRET };
for (const [name, value] of Object.entries(secrets)) {
  const forms = [value, Buffer.from(value).toString("base64").replace(/=+$/, ""), encodeURIComponent(value)];
  check(`${name} is not in the browser traffic`, !forms.some((form) => wire.includes(form)), `${traffic.length} messages`);
  if (!name.startsWith("address")) check(`${name} is not in the logs`, !forms.some((form) => logs.includes(form)));
}
check("no ticket is in the logs", tickets.length > 0 && !tickets.some((ticket) => logs.includes(ticket)), `${tickets.length} tickets`);

console.log("\n== ports");
const ports = compose("ps", "--format", "{{.Service}} {{.Ports}}").split("\n").filter((line) => line.includes("->"));
check("only the proxy has a port on this computer", ports.length === 1 && ports[0].startsWith("caddy"), ports.join("; "));

await browser.close();
console.log(failed ? `\n${failed} failed` : "\nAll passed");
process.exit(failed ? 1 : 0);
