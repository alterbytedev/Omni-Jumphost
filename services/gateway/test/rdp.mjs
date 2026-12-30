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
await page.setViewportSize({ width: 1278, height: 906 });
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
await page.setViewportSize({ width: 1278, height: 906 });

console.log("\n== the drive");
const logged = (text) => compose("logs", "--no-log-prefix", "--since", "5m", "gateway").includes(text);
const file = { name: `up ${randomBytes(4).toString("hex")} é.bin`, mimeType: "application/octet-stream", buffer: randomBytes(3 * 1024 * 1024) };
/** Drops a file of the computer on the remote screen. */
await remote.evaluate((room, { name, base64 }) => {
  const data = new DataTransfer();
  data.items.add(new File([Uint8Array.from(atob(base64), (letter) => letter.charCodeAt(0))], name));
  room.dispatchEvent(new DragEvent("drop", { dataTransfer: data, bubbles: true, cancelable: true }));
}, { name: file.name, base64: file.buffer.toString("base64") });
await page.getByText(`${file.name} is in the folder Temporary of the drive Jumphost`).waitFor({ timeout: 30_000 }).catch(() => {});
const sent = createHash("sha256").update(file.buffer).digest("hex");
check("a file of 3 MB dropped on the desktop is in Temporary of the drive", run("guacd", `sha256sum /files/*/*/Temporary/"${file.name}"`).startsWith(sent));
check("the gateway names it, with size", logged(`file added from the computer ${JSON.stringify(file.name)}: ${file.buffer.length} bytes`));
// What the desktop writes to the drive is in the panel.
const fromHost = `desktop ${randomBytes(4).toString("hex")}.txt`;
run("guacd", `d=$(dirname /files/*/*/Temporary/"${file.name}"); echo x > "$d/${fromHost}"`);
const openFiles = () => active(page).getByRole("button", { name: "File Explorer" }).click();
await openFiles();
const manager = active(page).getByRole("group", { name: "Files" });
const listed = (name) => manager.getByRole("cell", { name, exact: true });
await listed(fromHost).waitFor({ timeout: 10_000 }).catch(() => {});
check("a file that appears on the drive is in the file manager", await listed(fromHost).isVisible());
await picture("rdp-files");
for (const name of [fromHost, file.name]) await manager.getByRole("checkbox", { name: `Select ${name}` }).check();
await manager.getByRole("button", { name: "Delete" }).click();
await page.getByRole("dialog").getByRole("button", { name: "Delete" }).click();
await listed(file.name).waitFor({ state: "detached" });
console.log("\n== the shares of the host");
const jumpSide = manager.getByRole("region", { name: "Jump host" });
const hostSide = manager.getByRole("region", { name: "Host", exact: true });
const tag = randomBytes(4).toString("hex");
run("rdp-test", `mkdir -p "/srv/c/d ${tag}/sub"; echo ${tag} > "/srv/c/d ${tag}/sub/é f.txt"; chmod -R a+rwX "/srv/c/d ${tag}"`);
const shown = (text) => page.getByText(text).first().waitFor({ timeout: 30_000 }).then(() => true, () => false);
await hostSide.getByRole("button", { name: "C$", exact: true }).click();
await hostSide.getByRole("row", { name: new RegExp(`d ${tag}`) }).dragTo(jumpSide);
check("a folder dragged from Windows arrives on the jump host", await shown(`d ${tag} is in Temporary files`));
check("with what is in it", run("guacd", `cat /files/*/*/Temporary/"d ${tag}/sub/é f.txt"`) === tag);
await hostSide.getByRole("button", { name: `d ${tag}`, exact: true }).click();
await jumpSide.getByRole("row", { name: new RegExp(`d ${tag}`) }).dragTo(hostSide);
check("and dragged back into a folder of Windows", await shown(`d ${tag} is on the host`) && run("rdp-test", `cat "/srv/c/d ${tag}/d ${tag}/sub/é f.txt"`) === tag);
await picture("rdp-shares");
await jumpSide.getByRole("checkbox", { name: `Select d ${tag}` }).check();
await jumpSide.getByRole("button", { name: "Delete" }).click();
await page.getByRole("dialog").getByRole("button", { name: "Delete" }).click();
await jumpSide.getByRole("cell", { name: `d ${tag}`, exact: true }).waitFor({ state: "detached" });
run("rdp-test", `rm -rf "/srv/c/d ${tag}"`);
await active(page).getByRole("button", { name: "Back to Console" }).click();

console.log("\n== the drive cannot be written from the browser");
// Whoever has a ticket can send instructions: the limits of the file requests must still hold.
const name = `put ${randomBytes(4).toString("hex")}.txt`;
await page.evaluate(async ({ target, name }) => {
  const answer = await fetch("/api/sessions", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ target, width: 1024, height: 768 }) });
  const ws = new WebSocket(`wss://${location.host}/gateway?ticket=${(await answer.json()).data.ticket}`);
  const send = (...words) => ws.send(words.map((word) => `${[...String(word)].length}.${word}`).join(",") + ";");
  await new Promise((done) => {
    setTimeout(done, 8000);
    ws.onmessage = ({ data }) => {
      for (const instruction of data.split(";").filter(Boolean)) {
        const [opcode, ...args] = instruction.split(",").map((element) => element.slice(element.indexOf(".") + 1));
        if (opcode === "sync") send("sync", args[0]);
        if (opcode === "filesystem") { send("put", args[0], 1, "text/plain", `\\${name}`); send("blob", 1, btoa("0123456789")); send("end", 1); }
      }
    };
  });
  ws.close();
}, { target: winId, name });
await wait(1000);
check("`put` writes nothing to the drive", run("guacd", `find /files -name "${name}"`) === "");
await disconnect();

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
await page.setViewportSize({ width: 1278, height: 906 });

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
