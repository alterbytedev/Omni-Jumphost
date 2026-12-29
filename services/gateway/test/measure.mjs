// Time from click to a usable screen, and what each container uses: node test/measure.mjs
import { execFileSync } from "node:child_process";
import { chromium } from "@playwright/test";

process.chdir(new URL("..", import.meta.url).pathname);
process.loadEnvFile(".env");
const { PORT, ADMIN_EMAIL, ADMIN_PASSWORD } = process.env;
const ROUNDS = 10;
const url = `https://localhost:${PORT}`;
const wait = (ms) => new Promise((done) => setTimeout(done, ms));

/** The average of five samples of `docker stats`, one after the other. */
function usage(title) {
  const ids = execFileSync("docker", ["compose", "ps", "-q"], { encoding: "utf8" }).trim().split("\n");
  const sums = {};
  for (let i = 0; i < 5; i++) {
    const lines = execFileSync("docker", ["stats", "--no-stream", "--format", "{{.Name}} {{.CPUPerc}} {{.MemUsage}}", ...ids], { encoding: "utf8" });
    for (const line of lines.trim().split("\n")) {
      const [name, cpu, memory] = line.split(" ");
      (sums[name] ??= { cpu: 0 }).cpu += parseFloat(cpu) / 5;
      sums[name].memory = memory;
    }
  }
  console.log(`\n${title}`);
  for (const [name, { cpu, memory }] of Object.entries(sums).sort()) console.log(`  ${name.padEnd(26)} ${cpu.toFixed(2).padStart(6)} %  ${memory}`);
}

usage("Idle, no session");

const browser = await chromium.launch();
const page = await (await browser.newContext({ ignoreHTTPSErrors: true, viewport: { width: 1280, height: 900 } })).newPage();
await page.goto(`${url}/login?callbackUrl=/dashboard/hosts`);
await page.getByLabel("Email").fill(ADMIN_EMAIL);
await page.getByLabel("Password", { exact: true }).fill(ADMIN_PASSWORD);
await page.keyboard.press("Enter");
await page.waitForURL(({ pathname }) => pathname === "/dashboard/hosts");

// Usable: text of the server is on the screen. guacd shows an empty screen before the login is done.
await page.addInitScript(() => {
  addEventListener("click", (event) => {
    if (!event.target.closest?.("[aria-label^='Connect to']")) return;
    window.usable = null;
    const look = () => {
      for (const canvas of document.querySelectorAll("[aria-label='Remote screen'] canvas")) {
        if (!canvas.width || !canvas.height) continue;
        const { data } = canvas.getContext("2d").getImageData(0, 0, Math.min(canvas.width, 400), Math.min(canvas.height, 60));
        let bright = 0;
        for (let i = 0; i < data.length; i += 4) if (data[i] + data[i + 1] + data[i + 2] > 300 && data[i + 3]) bright++;
        // More than a cursor alone.
        if (bright > 250) { window.usable = performance.now() - event.timeStamp; return; }
      }
      requestAnimationFrame(look);
    };
    look();
  }, true);
});

const times = { lite: [], own: [] };
for (let round = 0; round <= ROUNDS; round++) {
  for (const relay of ["lite", "own"]) {
    await page.goto(`${url}/dashboard/hosts`);
    await page.getByText(relay === "lite" ? "guacamole-lite" : "Our own relay").click();
    await page.getByRole("button", { name: /^Connect to/ }).click();
    const usable = await (await page.waitForFunction(() => window.usable, null, { timeout: 20_000 })).jsonValue();
    const picture = Number(/(\d+) ms/.exec(await page.getByRole("status").first().innerText())?.[1]);
    // The first round only warms up.
    if (round > 0) times[relay].push({ usable, picture });
    if (round === ROUNDS) {
      usage(`One SSH session that waits, relay ${relay}`);
      // The loop runs on the server: `usage` blocks this script, so typing here would stop.
      await page.keyboard.type("while :; do ls -la /etc; sleep 0.15; done\n");
      await wait(2000);
      usage(`One SSH session that prints /etc about 6 times a second, relay ${relay}`);
      await page.keyboard.press("Control+C");
    }
    await page.getByRole("button", { name: "Disconnect" }).click();
    await wait(300);
  }
}
console.log(`\nMilliseconds from click, ${ROUNDS} rounds: middle (lowest to highest)`);
for (const [relay, list] of Object.entries(times)) {
  for (const what of ["picture", "usable"]) {
    const sorted = list.map((time) => Math.round(time[what])).sort((a, b) => a - b);
    console.log(`  ${relay.padEnd(5)} ${what.padEnd(8)} ${sorted[ROUNDS / 2]} (${sorted[0]} to ${sorted.at(-1)})`);
  }
}
await browser.close();
