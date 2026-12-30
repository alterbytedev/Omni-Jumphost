// The checks of RDP in a real browser, against the running stack: node test/rdp.mjs [folder for pictures]
import { execFileSync } from "node:child_process";
import { createHash, randomBytes } from "node:crypto";
import { active, check, checkPorts, checkSecrets, compose, connect, env, finish, openHosts, record, wait } from "./browser.mjs";

const traffic = [];
const tickets = [];
const { browser, page } = await openHosts((opened) => record(opened, traffic, tickets));
const picture = (name) => process.argv[2] && page.screenshot({ path: `${process.argv[2]}/${name}.png` });
const run = (service, command) => { try { return compose("exec", "-T", service, "sh", "-c", command).trim(); } catch { return ""; } };
const forget = () => compose("exec", "-T", "gateway", "node", "src/host-keys.ts", "forget", `${env.TARGET_WIN_HOST}:3389`);
const remote = page.getByRole("application", { name: "Remote screen" });
const disconnect = async () => {
  await page.getByRole("button", { name: "Disconnect" }).click();
  await active(page).getByText("The session ended.").waitFor({ timeout: 5000 }).catch(() => {});
};
/** The share of the remote screen that is white: the terminal of the test server. */
const white = () => remote.evaluate((room) => {
  const canvases = [...room.querySelectorAll("canvas")];
  const main = canvases.reduce((a, b) => (a.width * a.height >= b.width * b.height ? a : b));
  const { data } = main.getContext("2d").getImageData(0, 0, main.width, main.height);
  let light = 0;
  for (let i = 0; i < data.length; i += 4) if (data[i] > 240 && data[i + 1] > 240 && data[i + 2] > 240) light++;
  return light / (data.length / 4);
});

console.log("== a session");
// A run that stopped halfway may have left another certificate.
for (const host of [env.TARGET_WIN_HOST, env.TARGET_XRDP_HOST]) {
  try { compose("exec", "-T", "gateway", "node", "src/host-keys.ts", "forget", `${host}:3389`); } catch { /* none saved */ }
}
// The test server keeps its screen of 1024x768, so the window gives it exactly that room.
await page.setViewportSize({ width: 1326, height: 967 });
const status = await connect(page, "WIN");
const winId = new URL(page.url()).searchParams.get("host");
check("RDP session opens", /time to connect: \d+ ms/i.test(status), status);
// The picture comes in parts, and over a slow line that takes a while.
let share = 0;
for (let i = 0; i < 30 && share <= 0.8; i++) {
  await wait(500);
  share = await white();
}
check("the picture of the server is there, without gaps", share > 0.8, `${Math.round(share * 100)} % white`);
await picture("rdp");
// No é here: freerdp-shadow drops letters that its own keyboard layout does not have.
const word = `${randomBytes(6).toString("hex")} A_Z!?`;
// Typed in the browser, read on the server: the whole way works.
await page.keyboard.type("cat > /tmp/word\n");
await wait(500);
await page.keyboard.type(`${word}\n`);
await wait(500);
await page.keyboard.press("Control+D");
await wait(1000);
const got = run("rdp-test", "cat /tmp/word");
check("typed text reaches the server", got === word, got === word ? "" : `typed ${word}, got ${got}`);
await page.setViewportSize({ width: 1000, height: 800 });
await wait(2000);
check("the session stays when the window gets smaller", await page.getByRole("button", { name: "Disconnect" }).isEnabled());
await page.setViewportSize({ width: 1326, height: 967 });

console.log("\n== the drive");
const file = { name: `up ${randomBytes(4).toString("hex")} é.bin`, mimeType: "application/octet-stream", buffer: randomBytes(3 * 1024 * 1024) };
await page.getByLabel("File to upload").setInputFiles(file);
await page.getByText(`${file.name} is on the drive Jumphost`).waitFor({ timeout: 30_000 }).catch(() => {});
const sent = createHash("sha256").update(file.buffer).digest("hex");
check("an uploaded file of 3 MB arrives unchanged", run("guacd", `sha256sum "/drive/"*"/${file.name}"`).startsWith(sent));
const logged = (text) => compose("logs", "--no-log-prefix", "--since", "5m", "gateway").includes(text);
check("the gateway names it, with size and direction", logged(`file upload ${JSON.stringify(file.name)}: ${file.buffer.length} bytes`));
await disconnect();
await wait(3000);
check("the files of the session are gone afterwards", run("gateway", "ls -A /drive") === "", run("gateway", "ls -A /drive"));

console.log("\n== the other two ways to a file of the drive");
// The page has no button for them, but whoever has a ticket can send them: they must be named too.
const name = `put ${randomBytes(4).toString("hex")}.txt`;
const got2 = await page.evaluate(async ({ target, name }) => {
  const answer = await fetch("/api/sessions", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ target, width: 1024, height: 768 }) });
  const ws = new WebSocket(`wss://${location.host}/gateway?ticket=${(await answer.json()).data.ticket}`);
  const send = (...words) => ws.send(words.map((word) => `${[...String(word)].length}.${word}`).join(",") + ";");
  return new Promise((done) => {
    let drive, received = "";
    const stop = (result) => { ws.close(); done(result); };
    setTimeout(() => stop("no answer"), 20_000);
    // Enough for this test: no value here holds a comma or a semicolon.
    ws.onmessage = ({ data }) => {
      for (const instruction of data.split(";").filter(Boolean)) {
        const [opcode, ...args] = instruction.split(",").map((element) => element.slice(element.indexOf(".") + 1));
        if (opcode === "sync") send("sync", args[0]);
        if (opcode === "filesystem") { drive = args[0]; send("put", drive, 1, "text/plain", `\\${name}`); }
        if (opcode === "ack" && args[1].includes("BEGIN")) { send("blob", 1, btoa("0123456789")); send("end", 1); }
        if (opcode === "ack" && args[1].includes("END")) send("get", drive, `\\${name}`);
        if (opcode === "body") send("ack", args[1], "OK", 0);
        if (opcode === "blob" && atob(args[1]).startsWith("0123")) { received = atob(args[1]); send("ack", args[0], "OK", 0); }
        if (opcode === "end" && received) stop(received);
      }
    };
  });
}, { target: winId, name });
await wait(1000);
check("`put` and `get` move a file on the drive", got2 === "0123456789", got2);
for (const way of ["upload", "download"]) check(`and the gateway names the ${way}`, logged(`file ${way} ${JSON.stringify(`\\${name}`)}: 10 bytes`));

console.log("\n== a server that follows the screen size");
/** The width of the picture. Its canvas is a few pixels wider than the screen: guacamole rounds up to 64. */
const widths = () => remote.evaluate((room) => [room.clientWidth, Math.max(...[...room.querySelectorAll("canvas")].map((c) => c.width))]);
const follows = ([room, picture]) => picture >= room && picture < room + 64;
await page.setViewportSize({ width: 1280, height: 900 });
const other = await connect(page, "XRDP");
check("it opens, over TLS", /^status: connected/i.test(other), other);
await wait(3000);
check("the picture has the size of the room", follows(await widths()), `room, picture: ${await widths()}`);
for (const [width, height] of [[1500, 1050], [1100, 800]]) {
  await page.setViewportSize({ width, height });
  await wait(4000);
  check(`and follows a window of ${width}x${height}`, follows(await widths()), `room, picture: ${await widths()}`);
}
await wait(5000);
const busy = execFileSync("docker", ["stats", "--no-stream", "--format", "{{.CPUPerc}}", "jumphost-m0-guacd-1"], { encoding: "utf8" }).trim();
check("guacd rests while nothing changes on the screen", parseFloat(busy) < 20, busy);
await disconnect();
await page.setViewportSize({ width: 1326, height: 967 });

console.log("\n== refusals");
const wrong = await connect(page, "BADPW");
check("a wrong password is named", /did not accept the username or password/.test(wrong), wrong);
compose("up", "-d", "--force-recreate", "rdp-test");
await wait(4000);
const changed = await connect(page, "WIN");
check("another certificate is refused", /The certificate changed.*Saved: certificate SHA256:\S+\. Now: certificate SHA256:/.test(changed), changed);
await picture("rdp-changed");
forget();
check("it opens after an admin approves the new certificate", /^status: connected/i.test(await connect(page, "WIN")));
await disconnect();

console.log("\n== secrets");
checkSecrets(traffic, tickets, [env.TARGET_WIN_HOST, env.TARGET_XRDP_HOST]);

console.log("\n== ports");
checkPorts();
check("guacd is not reachable from the proxy", run("caddy", "nc -w 2 guacd 4822 </dev/null && echo open") === "");

await browser.close();
finish();
