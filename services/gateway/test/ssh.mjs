// The checks of SSH in a real browser, against the running stack: node test/ssh.mjs [folder for pictures]
import { randomBytes } from "node:crypto";
import { compose, connect, env, hostRow, openHosts, url, wait } from "./browser.mjs";

let failed = 0;
const check = (name, ok, detail = "") => {
  if (!ok) failed++;
  console.log(`${ok ? "PASS" : "FAIL"}  ${name}${detail && `  (${detail})`}`);
};
const picture = (name) => process.argv[2] && page.screenshot({ path: `${process.argv[2]}/${name}.png` });

// Everything that crosses the wire, both ways.
const traffic = [];
const tickets = [];
const { browser, context, page } = await openHosts((opened) => {
  opened.on("request", (r) => {
    traffic.push(r.url(), JSON.stringify(r.headers()));
    if (r.postData()) traffic.push(r.postData());
  });
  opened.on("response", async (r) => {
    traffic.push(JSON.stringify(r.headers()));
    const body = await r.text().catch(() => "");
    traffic.push(body);
    if (r.url().endsWith("/api/sessions")) tickets.push(JSON.parse(body).data?.ticket);
  });
  opened.on("websocket", (ws) => {
    traffic.push(ws.url());
    ws.on("framesent", ({ payload }) => traffic.push(String(payload)));
    ws.on("framereceived", ({ payload }) => traffic.push(String(payload)));
  });
});

/** Opens a WebSocket with this ticket, and says whether the gateway accepted it. */
const tryTicket = (ticket) => page.evaluate((t) => new Promise((done) => {
  const ws = new WebSocket(`wss://${location.host}/gateway?ticket=${t}`);
  ws.onopen = () => { ws.close(); done("opened"); };
  ws.onerror = () => done("refused");
}), ticket);
const newTicket = () => page.evaluate(async () => (await (await fetch("/api/sessions", {
  method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ target: "TEST" }),
})).json()).data.ticket);
const read = (service, file) => { try { return compose("exec", "-T", service, "cat", file).trim(); } catch { return ""; } };
const disconnect = async () => {
  await page.getByRole("button", { name: "Disconnect" }).click();
  await page.getByText("The session ended.").waitFor({ timeout: 5000 }).catch(() => {});
};
const terminal = page.locator(".xterm-rows");

console.log("== a session");
// A run that stopped halfway may have left another key.
for (const line of compose("exec", "-T", "gateway", "node", "src/host-keys.ts").split("\n").filter(Boolean)) {
  compose("exec", "-T", "gateway", "node", "src/host-keys.ts", "forget", line.split(" ")[0]);
}
const status = await connect(page, "TEST");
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
await page.waitForFunction(() => document.querySelector(".xterm-rows").innerText.includes("finished-42"), null, { timeout: 30_000 }).catch(() => {});
check("300,000 lines at once arrive", (await terminal.innerText()).includes("finished-42"));
await wait(40_000);
await page.keyboard.type("echo still-$((40+2))\n");
await wait(500);
check("still works after 40 idle seconds", (await terminal.innerText()).includes("still-42"));
await hostRow(page, "OLD").click();
const question = page.getByRole("dialog", { name: "End the open session?" });
check("a click on another host asks first", await question.isVisible());
await picture("question");
await question.getByRole("button", { name: "Cancel" }).click();
await hostRow(page, "OLD").click({ button: "right" });
await picture("menu");
const [second] = await Promise.all([context.waitForEvent("page"), page.getByRole("menuitem", { name: "Connect in a new tab" }).click()]);
await second.getByText(/^\d+ ms$/).waitFor({ timeout: 10_000 }).catch(() => {});
check("two hosts at the same time, in two tabs", await second.getByText(/^\d+ ms$/).isVisible() && await page.getByText(/^\d+ ms$/).isVisible());
await second.close();
await hostRow(page, "OLD").click({ button: "right" });
await page.getByRole("menuitem", { name: "Settings" }).click();
check("the menu shows the settings of a host", (await page.getByRole("dialog", { name: env.TARGET_OLD_LABEL }).innerText()).includes("Allowed"));
await picture("settings");
await page.keyboard.press("Escape");
await disconnect();
check("Disconnect ends it", await page.getByText("The session ended.").isVisible());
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
const wire = traffic.join("\n");
const logs = compose("logs", "--no-color");
const secrets = { "password of the host": env.TARGET_TEST_PASSWORD, "gateway secret": env.GATEWAY_SECRET };
for (const [name, value] of Object.entries(secrets)) {
  const forms = [value, Buffer.from(value).toString("base64").replace(/=+$/, ""), encodeURIComponent(value)];
  check(`${name} is not in the browser traffic`, !forms.some((form) => wire.includes(form)), `${traffic.length} messages`);
  check(`${name} is not in the logs`, !forms.some((form) => logs.includes(form)));
}
const names = [env.TARGET_TEST_HOST, env.TARGET_OLD_HOST];
check("no address of a host is in the browser traffic", !names.some((name) => wire.includes(name)));
check("no ticket is in the logs", tickets.length > 0 && !tickets.some((ticket) => logs.includes(ticket)), `${tickets.length} tickets`);

console.log("\n== ports");
const ports = compose("ps", "--format", "{{.Service}} {{.Ports}}").split("\n").filter((line) => line.includes("->"));
check("only the proxy has a port on this computer", ports.length === 1 && ports[0].startsWith("caddy"), ports.join("; "));

await browser.close();
console.log(failed ? `\n${failed} failed` : "\nAll passed");
process.exit(failed ? 1 : 0);
