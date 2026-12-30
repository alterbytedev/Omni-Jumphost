// The checks of the files over SSH in a real browser, against the running stack: node test/files.mjs [folder for pictures]
import { createHash, randomBytes } from "node:crypto";
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { active, check, checkPorts, checkSecrets, compose, connect, env, finish, hostRow, openHosts, record, wait } from "./browser.mjs";

const traffic = [];
const tickets = [];
const { browser, page } = await openHosts((opened) => record(opened, traffic, tickets));
const picture = (name) => process.argv[2] && page.screenshot({ path: `${process.argv[2]}/${name}.png` });
const run = (service, command) => { try { return compose("exec", "-T", ...(service === "gateway" ? [] : ["-u", "root"]), service, "sh", "-c", command).trim(); } catch { return ""; } };
const hash = (data) => createHash("sha256").update(data).digest("hex");
const shown = (text) => page.getByText(text).first().waitFor({ timeout: 30_000 }).then(() => true, () => false);
const drop = (name, buffer) => active(page).getByRole("application", { name: "Remote screen" }).evaluate((room, { name, base64 }) => {
  const data = new DataTransfer();
  data.items.add(new File([Uint8Array.from(atob(base64), (letter) => letter.charCodeAt(0))], name));
  room.dispatchEvent(new DragEvent("drop", { dataTransfer: data, bubbles: true, cancelable: true }));
}, { name, base64: buffer.toString("base64") });
const manager = () => active(page).getByRole("group", { name: "Files" });
const jump = () => manager().getByRole("region", { name: "Jump host" });
const host = () => manager().getByRole("region", { name: "Host", exact: true });
const openFiles = () => active(page).getByRole("button", { name: "File Explorer" }).click();
const tick = (side, name) => side.getByRole("checkbox", { name: `Select ${name}` }).check();
const goTo = async (path) => { await host().getByLabel("Folder on the host").fill(path); await host().getByLabel("Folder on the host").press("Enter"); };
const appears = (side, name) => side.getByRole("cell", { name, exact: true }).first().waitFor({ timeout: 15_000 }).then(() => true, () => false);
const remove = async (names) => {
  for (const name of names) await tick(jump(), name);
  await jump().getByRole("button", { name: "Delete" }).click();
  await page.getByRole("dialog").getByRole("button", { name: "Delete" }).click();
  for (const name of names) await jump().getByRole("cell", { name, exact: true }).waitFor({ state: "detached" });
};
const home = `/home/${env.TARGET_TEST_USERNAME}`;

const tag = randomBytes(4).toString("hex");
const file = { name: `fw ${tag} é.bin`, content: randomBytes(3 * 1024 * 1024) };
const config = `config-${tag}.cfg`;

console.log("== a host");
const status = await connect(page, "TEST");
check("SSH session opens", /time to connect: \d+ ms/i.test(status), status);

console.log("\n== drop on the terminal");
await drop(file.name, file.content);
check("the file is sent", await shown(`${file.name} is on the host, in the home folder`));
check("and is on the host, unchanged", run("ssh-test", `sha256sum "${home}/${file.name}"`).startsWith(hash(file.content)));

console.log("\n== the file manager");
run("ssh-test", `mkdir -p /tmp/d-${tag}; echo hostname ${tag} > /tmp/d-${tag}/${config}; chmod -R a+rwX /tmp/d-${tag}`);
await openFiles();
check("the file is in Temporary files", await appears(jump(), file.name));
check("the host side shows the home folder", await appears(host(), file.name));
await picture("ssh-files");
await tick(jump(), file.name);
await jump().getByRole("button", { name: "Keep" }).click();
check("it can be kept", await shown(`${file.name} is in Persistent files`));
await jump().getByRole("button", { name: "Persistent files" }).click();
await goTo("/tmp");
await host().getByRole("button", { name: `d-${tag}` }).click();
check("a folder of the host opens", await appears(host(), config));
await tick(jump(), file.name);
await jump().getByRole("button", { name: "To host" }).click();
check("it is sent to the folder on show", await shown(`${file.name} is on the host, in /tmp/d-${tag}`) && run("ssh-test", `sha256sum "/tmp/d-${tag}/${file.name}"`).startsWith(hash(file.content)));
check("and the host side shows it", await appears(host(), file.name));
const [download] = await Promise.all([page.waitForEvent("download"), jump().getByRole("button", { name: "Download to computer" }).click()]);
const saved = await (await download.createReadStream()).toArray();
check("it is downloaded to the computer, unchanged", hash(Buffer.concat(saved)) === hash(file.content) && download.suggestedFilename() === file.name, download.suggestedFilename());

console.log("\n== from the host");
await jump().getByRole("button", { name: "Temporary files" }).click();
await host().getByRole("row", { name: new RegExp(config) }).dragTo(jump());
check("a file dragged from the host arrives", await appears(jump(), config));
check("unchanged", run("gateway", `cat /files/*/*/Temporary/${config}`) === `hostname ${tag}`);
await goTo("/tmp/none");
check("a missing folder is named with the reason of the host", await host().getByRole("alert").getByText(/No such file/).waitFor().then(() => true, () => false));
await goTo("/tmp");
await host().getByRole("button", { name: "Folder above" }).click();
check("the folder above opens", await appears(host(), "etc"));

console.log("\n== folders");
await goTo("/tmp");
await tick(host(), `d-${tag}`);
await host().getByRole("button", { name: "To jump host" }).click();
check("a folder of the host is downloaded to the jump host", await shown(`d-${tag} is in Temporary files`));
check("with what is in it", run("gateway", `cat /files/*/*/Temporary/d-${tag}/${config}`) === `hostname ${tag}`);
await jump().getByRole("button", { name: `d-${tag}`, exact: true }).click();
check("it opens on the jump host", await appears(jump(), config));
await jump().getByRole("button", { name: "Back to the folder above on the jump host" }).click();
const folder = mkdtempSync(join(tmpdir(), "up-"));
mkdirSync(join(folder, `tree-${tag}`, "sub"), { recursive: true });
writeFileSync(join(folder, `tree-${tag}`, "sub", "deep é.txt"), tag);
await jump().getByLabel("Folder to upload").setInputFiles(join(folder, `tree-${tag}`));
check("a folder of the computer is uploaded", await shown(`tree-${tag} is in Temporary files`));
await goTo(`/tmp/d-${tag}`);
await tick(jump(), `tree-${tag}`);
await jump().getByRole("button", { name: "To host" }).click();
check("and sent to the host, with its folders", await shown(`tree-${tag} is on the host`) && run("ssh-test", `cat "/tmp/d-${tag}/tree-${tag}/sub/deep é.txt"`) === tag);
const [zip] = await Promise.all([page.waitForEvent("download"), jump().getByRole("button", { name: "Download to computer" }).click()]);
check("and saved to the computer as a zip", zip.suggestedFilename() === `tree-${tag}.zip`, zip.suggestedFilename());
await remove([`d-${tag}`, `tree-${tag}`]);
rmSync(folder, { recursive: true });

console.log("\n== an old device");
await manager().getByRole("button", { name: "Close files" }).click();
const old = await connect(page, "OLD");
check("it opens", /time to connect/i.test(old), old);
await drop(`old-${tag}.txt`, Buffer.from(tag));
check("a dropped file is sent over its old algorithms", await shown(`old-${tag}.txt is on the host`) && run("ssh-old", `cat ${home}/old-${tag}.txt`) === tag);
await openFiles();
await jump().getByRole("button", { name: "Persistent files" }).click();
check("the persistent file is there with another host", await appears(jump(), file.name));

console.log("\n== clean up");
await remove([file.name]);
await jump().getByRole("button", { name: "Temporary files" }).click();
await appears(jump(), config);
await remove([config, `old-${tag}.txt`]);
check("deleted files are gone from the disk", run("gateway", `find /files -name "*${tag}*"`) === "");
await page.setViewportSize({ width: 390, height: 844 });
await wait(1000);
await picture("ssh-files-phone");

console.log("\n== secrets");
checkSecrets(traffic, tickets, [env.TARGET_TEST_HOST]);
console.log("\n== ports");
checkPorts();
await browser.close();
finish();
