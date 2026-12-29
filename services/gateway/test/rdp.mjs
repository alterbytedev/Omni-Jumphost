// The checks of RDP in a real browser, against the running stack: node test/rdp.mjs [folder for pictures]
import { createHash, randomBytes } from "node:crypto";
import { check, checkPorts, checkSecrets, compose, connect, env, finish, openHosts, record, wait } from "./browser.mjs";

const traffic = [];
const tickets = [];
const { browser, page } = await openHosts((opened) => record(opened, traffic, tickets));
const picture = (name) => process.argv[2] && page.screenshot({ path: `${process.argv[2]}/${name}.png` });
const run = (service, command) => { try { return compose("exec", "-T", service, "sh", "-c", command).trim(); } catch { return ""; } };
const forget = () => compose("exec", "-T", "gateway", "node", "src/host-keys.ts", "forget", `${env.TARGET_WIN_HOST}:3389`);
const remote = page.getByRole("application", { name: "Remote screen" });
const disconnect = async () => {
  await page.getByRole("button", { name: "Disconnect" }).click();
  await page.getByText("The session ended.").waitFor({ timeout: 5000 }).catch(() => {});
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
try { forget(); } catch { /* none saved */ }
// The test server keeps its screen of 1024x768, so the window gives it exactly that room.
await page.setViewportSize({ width: 1360, height: 1046 });
const status = await connect(page, "WIN");
check("RDP session opens", /time to connect: \d+ ms/i.test(status), status);
await wait(3000);
const share = await white();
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
await page.setViewportSize({ width: 1360, height: 1046 });

console.log("\n== the drive");
const file = { name: `up ${randomBytes(4).toString("hex")} é.bin`, mimeType: "application/octet-stream", buffer: randomBytes(3 * 1024 * 1024) };
await page.getByLabel("File to upload").setInputFiles(file);
await page.getByText(`${file.name} is on the drive Jumphost`).waitFor({ timeout: 30_000 }).catch(() => {});
const sent = createHash("sha256").update(file.buffer).digest("hex");
check("an uploaded file of 3 MB arrives unchanged", run("guacd", `sha256sum "/drive/"*"/${file.name}"`).startsWith(sent));
await disconnect();
await wait(3000);
check("the files of the session are gone afterwards", run("gateway", "ls -A /drive") === "", run("gateway", "ls -A /drive"));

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
checkSecrets(traffic, tickets, [env.TARGET_WIN_HOST]);

console.log("\n== ports");
checkPorts();
check("guacd is not reachable from the proxy", run("caddy", "nc -w 2 guacd 4822 </dev/null && echo open") === "");

await browser.close();
finish();
