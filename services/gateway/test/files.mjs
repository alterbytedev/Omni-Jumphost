// The checks of the files over SSH in a real browser, against the running stack: node test/files.mjs [folder for pictures]
import { createHash, randomBytes } from "node:crypto";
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
const panelOf = (title) => active(page).getByRole("complementary", { name: title });
const open = async (title) => { await active(page).getByRole("button", { name: title }).click(); return panelOf(title); };
const home = `/home/${env.TARGET_TEST_USERNAME}`;

const tag = randomBytes(4).toString("hex");
const file = { name: `fw ${tag} é.bin`, content: randomBytes(3 * 1024 * 1024) };

console.log("== a host");
const status = await connect(page, "TEST");
check("SSH session opens", /time to connect: \d+ ms/i.test(status), status);

console.log("\n== drop on the terminal");
await drop(file.name, file.content);
check("the file is sent", await shown(`${file.name} is on the host, in the home folder`));
check("and is on the host, unchanged", run("ssh-test", `sha256sum "${home}/${file.name}"`).startsWith(hash(file.content)));

console.log("\n== the panel");
let panel = await open("Temporary files");
await panel.getByText(file.name).waitFor();
check("it is in Temporary files", true);
await panel.getByRole("button", { name: `Keep ${file.name}` }).click();
check("it can be kept", await shown(`${file.name} is in Persistent files`));
panel = await open("Persistent files");
await panel.getByText(file.name).waitFor();
await panel.getByLabel("Folder on the host").fill("/tmp");
await panel.getByRole("button", { name: `Send ${file.name} to the host` }).click();
check("it is sent to a folder", await shown(`${file.name} is on the host, in /tmp`) && run("ssh-test", `sha256sum "/tmp/${file.name}"`).startsWith(hash(file.content)));
const [download] = await Promise.all([page.waitForEvent("download"), panel.getByRole("button", { name: `Save ${file.name}` }).click()]);
const saved = await (await download.createReadStream()).toArray();
check("it is saved to the computer, unchanged", hash(Buffer.concat(saved)) === hash(file.content) && download.suggestedFilename() === file.name, download.suggestedFilename());
await picture("ssh-files");

console.log("\n== fetch from the host");
const config = `config-${tag}.cfg`;
run("ssh-test", `echo hostname ${tag} > /tmp/${config}; chmod 644 /tmp/${config}`);
await panel.getByLabel("File on the host").fill(`/tmp/${config}`);
await panel.getByRole("button", { name: "Fetch" }).click();
check("a file of the host is fetched", await shown(`${config} is in Temporary files`));
check("unchanged", run("gateway", `cat /files/*/*/Temporary/${config}`) === `hostname ${tag}`);
await panel.getByLabel("File on the host").fill("/tmp/none");
await panel.getByRole("button", { name: "Fetch" }).click();
check("a missing file is named with the reason of the host", await shown(/No such file/));

console.log("\n== an old device");
await panel.getByRole("button", { name: "Close files" }).click();
const old = await connect(page, "OLD");
check("it opens", /time to connect/i.test(old), old);
await drop(`old-${tag}.txt`, Buffer.from(tag));
check("a dropped file is sent over its old algorithms", await shown(`old-${tag}.txt is on the host`) && run("ssh-old", `cat ${home}/old-${tag}.txt`) === tag);
panel = await open("Persistent files");
check("the persistent file is there with another host", await panel.getByText(file.name).waitFor({ timeout: 10_000 }).then(() => true, () => false));

console.log("\n== clean up");
for (const [title, names] of [["Persistent files", [file.name]], ["Temporary files", [config, `old-${tag}.txt`]]]) {
  if (title === "Temporary files") panel = await open(title);
  for (const name of names) {
    await panel.getByRole("button", { name: `Delete ${name}` }).click();
    await page.getByRole("dialog").getByRole("button", { name: "Delete" }).click();
    await panel.getByText(name, { exact: true }).waitFor({ state: "detached" });
  }
}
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
