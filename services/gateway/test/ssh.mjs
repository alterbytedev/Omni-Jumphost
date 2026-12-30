// The checks of SSH in a real browser, against the running stack: node test/ssh.mjs [folder for pictures]
import { randomBytes } from "node:crypto";
import { active, check, checkPorts, checkSecrets, compose, connect, env, finish, hostRow, openHosts, record, url, wait } from "./browser.mjs";

const picture = (name) => process.argv[2] && page.screenshot({ path: `${process.argv[2]}/${name}.png` });

// Everything that crosses the wire, both ways.
const traffic = [];
const tickets = [];
const { browser, context, page } = await openHosts((opened) => record(opened, traffic, tickets));

/** Opens a WebSocket with this ticket, and says whether the gateway accepted it. */
const tryTicket = (ticket) => page.evaluate((t) => new Promise((done) => {
  const ws = new WebSocket(`wss://${location.host}/gateway?ticket=${t}`);
  ws.onopen = () => { ws.close(); done("opened"); };
  ws.onerror = () => done("refused");
}), ticket);
/** The id of the test server, from the address of its tab. */
let testId = "";
const newTicket = () => page.evaluate(async (target) => (await (await fetch("/api/sessions", {
  method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ target }),
})).json()).data.ticket, testId);
const read = (service, file) => { try { return compose("exec", "-T", service, "cat", file).trim(); } catch { return ""; } };
const disconnect = async () => {
  await page.getByRole("button", { name: "Disconnect" }).click();
  await active(page).getByText("The session ended.").waitFor({ timeout: 5000 }).catch(() => {});
};
const terminal = active(page).locator(".xterm-rows");

console.log("== a session");
// A run that stopped halfway may have left another key.
// Only of the test servers: a key of a real host is its protection against another machine at that address.
for (const line of compose("exec", "-T", "gateway", "node", "src/host-keys.ts").split("\n").filter(Boolean)) {
  const [name] = line.split(" ");
  if (/^(ssh-test|ssh-old):/.test(name)) compose("exec", "-T", "gateway", "node", "src/host-keys.ts", "forget", name);
}
const status = await connect(page, "TEST");
testId = new URL(page.url()).searchParams.get("host") ?? "";
check("SSH session opens", /time to connect: \d+ ms/i.test(status), status);
await wait(1000);
const word = `${randomBytes(6).toString("hex")} é 😀`;
// Typed in the browser, read on the server: the whole way works. The shell there has no UTF-8, so `cat` takes the letters.
await page.keyboard.type("stty size > /tmp/size; clear; cat > /tmp/word\n");
await wait(500);
await page.keyboard.type(`${word}\n`);
await page.keyboard.press("Control+D");
await wait(500);
check("typed text reaches the server, also é and 😀", read("ssh-test", "/tmp/word") === word);
await page.keyboard.type("clear; cat /tmp/word\n");
await wait(500);
check("and comes back on the screen", (await terminal.innerText()).includes(word));
await picture("connected");
await page.setViewportSize({ width: 900, height: 800 });
await wait(800);
await page.keyboard.type("stty size > /tmp/small\n");
await wait(800);
const [size, small] = [read("ssh-test", "/tmp/size"), read("ssh-test", "/tmp/small")];
check("the terminal follows the window", size !== "" && small !== "" && size !== small, `${size} -> ${small}`);
await page.setViewportSize({ width: 1280, height: 900 });
await page.keyboard.type("seq 1 300000; echo finished-$((40+2))\n");
await page.waitForFunction(() => document.querySelector("main [data-pane=active] .xterm-rows").innerText.includes("finished-42"), null, { timeout: 30_000 }).catch(() => {});
check("300,000 lines at once arrive", (await terminal.innerText()).includes("finished-42"));
await wait(40_000);
await page.keyboard.type("echo still-$((40+2))\n");
await wait(500);
check("still works after 40 idle seconds", (await terminal.innerText()).includes("still-42"));
await connect(page, "OLD");
await picture("tabs");
await page.getByRole("navigation", { name: "Open sessions" }).getByRole("button", { name: `${env.TARGET_TEST_LABEL} connected`, exact: true }).click();
// The tab gets the keys a moment after the click.
await page.waitForFunction(() => document.activeElement?.closest("[data-pane=active]"));
await page.keyboard.type("echo kept-$((40+2))\n");
await wait(800);
check("a second host opens in its own tab, and the first one keeps running", (await terminal.innerText()).includes("kept-42"));
await page.getByRole("button", { name: `Close ${env.TARGET_OLD_LABEL}` }).click();
await page.getByRole("button", { name: "End session" }).click();
check("closing a tab ends that session only", await page.getByRole("button", { name: `Close ${env.TARGET_OLD_LABEL}` }).count() === 0 && await active(page).getByText(/^\d+ ms$/).isVisible());
await hostRow(page, "OLD").click({ button: "right" });
await picture("menu");
const [second] = await Promise.all([context.waitForEvent("page"), page.getByRole("menuitem", { name: "Connect in a new window" }).click()]);
await active(second).getByText(/^\d+ ms$/).waitFor({ timeout: 10_000 }).catch(() => {});
check("two hosts at the same time, in two windows", await active(second).getByText(/^\d+ ms$/).isVisible() && await active(page).getByText(/^\d+ ms$/).isVisible());
// The terminal of a window follows its size.
await second.bringToFront();
// The terminal has the keys by itself.
await second.waitForFunction(() => document.activeElement?.closest("[data-pane=active]"));
await second.keyboard.type("stty size > /tmp/window\n");
await wait(500);
await second.setViewportSize({ width: 700, height: 400 });
await wait(800);
await second.keyboard.type("stty size > /tmp/window-small\n");
await wait(800);
const sizes = [read("ssh-old", "/tmp/window"), read("ssh-old", "/tmp/window-small")];
check("the terminal of a window follows its size", sizes[0] !== "" && sizes[1] !== "" && sizes[0] !== sizes[1], sizes.join(" -> "));
await second.close();
await page.getByRole("button", { name: "New window" }).click();
const [third] = await Promise.all([context.waitForEvent("page"), page.getByRole("button", { name: "Move" }).click()]);
await active(third).getByText(/^\d+ ms$/).waitFor({ timeout: 10_000 }).catch(() => {});
check("New window moves the session out of its tab", await active(third).getByText(/^\d+ ms$/).isVisible() && await page.getByRole("button", { name: `Close ${env.TARGET_TEST_LABEL}` }).count() === 0);
await third.close();
await page.bringToFront();
await connect(page, "TEST");
await hostRow(page, "OLD").click({ button: "right" });
check("the menu of an admin can change and delete a host", await page.getByRole("menuitem", { name: "Edit" }).isVisible() && await page.getByRole("menuitem", { name: "Delete" }).isVisible());
await page.keyboard.press("Escape");
await disconnect();
check("Disconnect ends it", await active(page).getByText("The session ended.").isVisible());
await wait(1000);
check("no SSH login is left on the server", !/sshd-session: \w+@/.test(compose("top", "ssh-test")));

console.log("\n== old devices");
const old = await connect(page, "OLD");
check("an old switch opens, with a warning that names the algorithms", /^status: connected/i.test(old) && /group1-sha1, ssh-rsa, 3des-cbc/.test(old), old);
await picture("old");
await disconnect();
const dsa = await connect(page, "DSA");
check("a host with only a DSA key opens", /^status: connected/i.test(dsa) && /ssh-dss/.test(dsa), dsa);
await disconnect();
const refusals = {
  STRICT: /No common key exchange\. The host only has: diffie-hellman-group1-sha1\..*allow old algorithms/,
  KEX: /No common key exchange\. The host only has: sntrup761x25519-sha512@openssh\.com\.$/,
  MAC: /No common MAC\. The host only has: umac-64@openssh\.com\.$/,
  CLOSED: /Port 2299 of this host is closed\.$/,
};
for (const [id, reason] of Object.entries(refusals)) {
  const text = await connect(page, id);
  check(`${id} is refused with the reason`, reason.test(text), text);
}

console.log("\n== a changed host key");
compose("exec", "-T", "ssh-test", "sh", "-c", "rm /etc/ssh/ssh_host_*; ssh-keygen -A");
compose("restart", "ssh-test");
await wait(1500);
const changed = await connect(page, "TEST");
check("another key is refused", /The host key changed.*Saved: \S+ SHA256:\S+\. Now: \S+ SHA256:/.test(changed), changed);
await picture("changed");
compose("exec", "-T", "gateway", "node", "src/host-keys.ts", "forget", `${env.TARGET_TEST_HOST}:${env.TARGET_TEST_PORT}`);
check("it opens after an admin approves the new key", /^status: connected/i.test(await connect(page, "TEST")));
await disconnect();

console.log("\n== tickets");
check("a used ticket is refused", await tryTicket(tickets.at(-1)) === "refused");
const late = await newTicket();
check("a fresh ticket opens", await tryTicket(await newTicket()) === "opened");
await wait(31_000);
check("a ticket of 31 seconds is refused", await tryTicket(late) === "refused");
check("an unknown ticket is refused", await tryTicket("x".repeat(43)) === "refused");
const redeem = await context.request.post(`${url}/api/sessions/redeem`, { data: { ticket: await newTicket() } });
check("the browser cannot trade a ticket", redeem.status() === 404, `HTTP ${redeem.status()}`);

console.log("\n== secrets");
checkSecrets(traffic, tickets, [env.TARGET_TEST_HOST, env.TARGET_OLD_HOST]);

console.log("\n== ports");
checkPorts();

await browser.close();
finish();
