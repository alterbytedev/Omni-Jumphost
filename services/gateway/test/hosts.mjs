// The checks of managing hosts in a real browser, against the running stack: node test/hosts.mjs [folder for pictures]
import { active, check, compose, env, finish, openHosts, wait } from "./browser.mjs";

const { browser, page } = await openHosts();
const picture = (name) => process.argv[2] && page.screenshot({ path: `${process.argv[2]}/${name}.png` });
const tree = page.getByRole("tree", { name: "Hosts" });
const row = (name) => tree.getByRole("treeitem", { name, exact: true });
const panel = page.getByRole("dialog");
const name = `Added by test ${Date.now() % 100000}`;
const fill = async (values) => {
  for (const [label, value] of Object.entries(values)) await panel.getByLabel(label, { exact: true }).fill(value);
};
const menu = async (host, item) => {
  await row(host).click({ button: "right" });
  await page.getByRole("menuitem", { name: item }).click();
};
const database = () => compose("exec", "-T", "db", "psql", "-U", "postgres", "-d", "jumphost", "-Atc", `select row_to_json(h) from "Host" h where name like '${name}%'`);

console.log("== add");
await page.getByRole("button", { name: "Add", exact: true }).click();
await fill({ Name: name, Folder: "Test folder", Address: env.TARGET_TEST_HOST, Username: env.TARGET_TEST_USERNAME, Password: env.TARGET_TEST_PASSWORD });
await picture("add");
await panel.getByRole("button", { name: "Add host" }).click();
await row(name).waitFor({ timeout: 10_000 }).catch(() => {});
check("the new host stands in the tree", await row(name).isVisible());
check("the database holds no password as text", database().includes(name) && !database().includes(env.TARGET_TEST_PASSWORD));
await row(name).click();
await active(page).getByText(/^\d+ ms$/).waitFor({ timeout: 10_000 }).catch(() => {});
check("and it connects at once", await active(page).getByText(/^\d+ ms$/).isVisible());

console.log("\n== change");
await menu(name, "Edit");
await panel.getByLabel("Name", { exact: true }).waitFor();
check("the form has the address, and no password", (await panel.getByLabel("Address").inputValue()) === env.TARGET_TEST_HOST && (await panel.getByLabel("Password", { exact: true }).inputValue()) === "");
await fill({ Address: "127.0.0.1" });
await panel.getByRole("button", { name: "Save" }).click();
await wait(1000);
check("a new address asks the password again", await panel.getByText("Enter the password again").isVisible());
await fill({ Password: env.TARGET_TEST_PASSWORD, Name: `${name} changed` });
await panel.getByRole("button", { name: "Save" }).click();
await row(`${name} changed`).waitFor({ timeout: 10_000 }).catch(() => {});
check("the change shows in the tree", await row(`${name} changed`).isVisible());
await page.getByRole("button", { name: "Disconnect" }).click();
await page.getByRole("button", { name: "Connect again" }).click();
await active(page).getByRole("alert").waitFor({ timeout: 10_000 }).catch(() => {});
const refused = await active(page).getByRole("alert").innerText().catch(() => "");
check("an address of the jump host itself is refused", /leads to the jump host/.test(refused), refused);
await picture("refused");

console.log("\n== delete");
await menu(`${name} changed`, "Delete");
await page.getByRole("dialog", { name: "Delete host" }).getByRole("button", { name: "Delete" }).click();
await row(`${name} changed`).waitFor({ state: "detached", timeout: 10_000 }).catch(() => {});
check("it is gone from the tree and the database", (await row(`${name} changed`).count()) === 0 && database().trim() === "");

await browser.close();
finish();
