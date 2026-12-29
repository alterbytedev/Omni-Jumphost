// Time from click to a usable screen, and what each container uses: node test/measure.mjs
import { execFileSync } from "node:child_process";
import { connect, openHosts, url, wait } from "./browser.mjs";

const ROUNDS = 10;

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

// Usable: the prompt of the SSH server, or the white terminal of the RDP server, is on the screen.
const { browser, page } = await openHosts((opened) => opened.addInitScript(() => {
  addEventListener("click", (event) => {
    if (!event.target.closest?.("[role=treeitem]:not([aria-expanded])")) return;
    window.usable = null;
    const white = () => [...document.querySelectorAll("main [role=application] canvas")].some((canvas) => {
      const pixel = canvas.width > 200 && canvas.getContext("2d").getImageData(100, 100, 1, 1).data;
      return pixel && pixel[0] > 240 && pixel[3] > 0;
    });
    const look = () => {
      if (/\$\s*$/.test(document.querySelector(".xterm-rows")?.innerText ?? "") || white()) window.usable = performance.now() - event.timeStamp;
      else requestAnimationFrame(look);
    };
    look();
  }, true);
}));

for (const [id, protocol] of [["TEST", "SSH"], ["OLD"], ["WIN", "RDP"]]) {
  // The test server for RDP keeps its screen of 1024x768, so the window gives it exactly that room.
  if (id === "WIN") await page.setViewportSize({ width: 1360, height: 1046 });
  const times = [];
  for (let round = 0; round <= ROUNDS; round++) {
    await page.goto(`${url}/dashboard/hosts`);
    await page.getByRole("heading", { level: 1, name: "Hosts" }).waitFor();
    await connect(page, id);
    const usable = await (await page.waitForFunction(() => window.usable, null, { timeout: 20_000 })).jsonValue();
    // The first round only warms up.
    if (round > 0) times.push(Math.round(usable));
    if (protocol && round === ROUNDS) {
      usage(`One ${protocol} session that waits`);
      // The loop runs on the server: `usage` blocks this script, so typing here would stop.
      await page.keyboard.type("while :; do ls -la /etc; sleep 0.15; done\n");
      await wait(2000);
      usage(`One ${protocol} session that prints /etc about 6 times a second`);
      await page.keyboard.press("Control+C");
    }
    await page.getByRole("button", { name: "Disconnect" }).click();
    await wait(300);
  }
  times.sort((a, b) => a - b);
  console.log(`\n${id}: ${times[ROUNDS / 2]} ms from click to a usable screen, the middle of ${ROUNDS} rounds (${times[0]} to ${times.at(-1)})`);
}
await browser.close();
