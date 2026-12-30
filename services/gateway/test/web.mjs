// Public and private browsers in a real browser, against the running stack with test/web.compose.yaml and
// BROWSER_LIMIT=2: node test/web.mjs [folder for pictures]
import { execFileSync } from "node:child_process";
import { active, check, compose, env, finish, openHosts, wait } from "./browser.mjs";

const docker = (...words) => execFileSync("docker", words, { encoding: "utf8", stdio: ["ignore", "pipe", "ignore"] }).trim();
const project = `label=jumphost.browser.project=${env.COMPOSE_PROJECT_NAME}_vnc`;
const running = () => docker("ps", "-a", "--filter", project, "--filter", "label=jumphost.browser.role=browser", "--format", "{{.Names}}").split("\n").filter(Boolean);
const leftovers = () => docker("ps", "-aq", "--filter", project) + docker("network", "ls", "-q", "--filter", project);
const until = async (ok, ms = 30_000) => {
  for (const end = Date.now() + ms; Date.now() < end; await wait(500)) if (await ok()) return true;
  return false;
};

const session = await openHosts();
const { page } = session;
const picture = (of, name) => process.argv[2] && of.screenshot({ path: `${process.argv[2]}/${name}.png` });
const tree = (of) => of.getByRole("tree", { name: "Hosts" });
const row = (of, name) => tree(of).getByRole("treeitem", { name: new RegExp(`^${name}`) });
const status = (of) => active(of).locator("[role=status]").innerText().then((text) => text.replace(/\s+/g, " "), () => "");
const connected = (of) => until(async () => /status: ?connected/i.test(await status(of)));
const alert = (of) => active(of).getByRole("alert").innerText().catch(() => "");
const screen = (of) => active(of).getByRole("application", { name: "Remote screen" });
/** The picture of the remote screen, after it came to rest. */
const seen = async (of) => (await wait(2500), screen(of).screenshot());
const type = async (of, text) => {
  await screen(of).click({ position: { x: 300, y: 232 } });
  await of.keyboard.type(text, { delay: 80 });
};

async function add(name, protocol) {
  if (await row(page, name).count()) return;
  await page.getByRole("button", { name: "Add", exact: true }).click();
  const panel = page.getByRole("dialog");
  await panel.getByLabel("Name", { exact: true }).fill(name);
  await panel.getByLabel("Protocol").selectOption({ label: protocol });
  await panel.getByLabel("Start page").fill("http://test-web/");
  await picture(page, `add-${name}`);
  await panel.getByRole("button", { name: "Add host" }).click();
  await row(page, name).waitFor({ timeout: 10_000 });
}

console.log("== add");
await add("NOC", "Public browser");
await add("Private", "Private browser");
check("both kinds can be added", (await row(page, "NOC").count()) === 1 && (await row(page, "Private").count()) === 1);

console.log("\n== private");
await row(page, "Private").click();
const isOpen = await connected(page);
check("a click opens a private browser", isOpen, `${await status(page)} ${await alert(page)}`);
const before = await seen(page);
await picture(page, "private");
await type(page, "typed by test");
check("a person can click and type in it", !(await seen(page)).equals(before));
await picture(page, "private-typed");

console.log("\n== reach");
const [name] = running();
const code = (address) => {
  try {
    return docker("exec", name, "bash", "-c", `exec 3<>/dev/tcp/gate/3128; printf 'GET ${address} HTTP/1.1\\r\\nHost: x\\r\\nConnection: close\\r\\n\\r\\n' >&3; head -n1 <&3 | cut -d' ' -f2`);
  } catch {
    return "none";
  }
};
const addressOf = (service) => docker("inspect", "-f", "{{range .NetworkSettings.Networks}}{{.IPAddress}} {{end}}", `${env.COMPOSE_PROJECT_NAME}-${service}-1`).split(" ")[0];
check("another address opens", code("http://test-web/") === "200");
for (const service of ["app", "db", "runner", "guacd", "gateway"]) {
  const answer = code(`http://${addressOf(service)}:3000/`);
  check(`the ${service} of the jump host does not open`, answer === "403", answer);
}
check("the metadata address does not open", code("http://169.254.169.254/") === "403");

console.log("\n== several, the limit, and closing");
const another = async () => {
  await row(page, "Private").click({ button: "right" });
  await page.getByRole("menuitem", { name: "Open another" }).click();
};
await another();
check("a second private browser opens beside it", (await connected(page)) && running().length === 2, `${running().length} run`);
await another();
await until(async () => (await alert(page)) !== "", 20_000);
check("one over the limit is refused with the reason", /2 browsers run already/.test(await alert(page)), await alert(page));
await picture(page, "limit");
for (const label of ["Private 3", "Private 2", "Private"]) {
  await page.getByRole("button", { name: `Close ${label}`, exact: true }).first().click();
  const ask = page.getByRole("button", { name: "End session" });
  if (await ask.isVisible()) await ask.click();
}
check("closed private browsers are gone within 30 seconds", await until(() => leftovers() === ""), leftovers());

console.log("\n== public");
await row(page, "NOC").click();
check("the public browser opens", await connected(page), `${await status(page)} ${await alert(page)}`);
await type(page, "seen by everyone");
const own = await seen(page);
await picture(page, "public-first");
const second = await openHosts();
await row(second.page, "NOC").click();
await connected(second.page);
const theirs = await seen(second.page);
await picture(second.page, "public-second");
check("a second session gets the same browser", running().length === 1, `${running().length} run`);
check("and shows it the same screen", /status: ?connected/i.test(await status(second.page)) && Math.abs(theirs.length - own.length) < own.length / 4, `${await alert(second.page)} ${own.length} and ${theirs.length} bytes`);
check("and it is marked as on", (await row(second.page, "NOC").getByRole("img", { name: "Public browser on" }).count()) === 1);
await second.browser.close();
await session.browser.close();
await wait(3000);
compose("restart", "gateway");
await wait(3000);
check("it stays on without tabs and after a restart of the gateway", running().length === 1);

const again = await openHosts();
await row(again.page, "NOC").click();
check("and opens again", await connected(again.page), `${await status(again.page)} ${await alert(again.page)}`);
await seen(again.page);
await picture(again.page, "public-again");
await row(again.page, "NOC").click({ button: "right" });
await again.page.getByRole("menuitem", { name: "Disable public browser" }).click();
await again.page.getByRole("dialog").getByRole("button", { name: "Disable" }).click();
await until(async () => /disabled/.test(await alert(again.page)), 20_000);
check("Disable ends it for who looks, with the reason", /The public browser was disabled/.test(await alert(again.page)), await alert(again.page));
check("and nothing of it stays", await until(() => leftovers() === ""), leftovers());
await picture(again.page, "disabled");
await again.browser.close();
finish();
