import { readFileSync } from "node:fs";
import { createServer } from "node:http";
import { api } from "./api.ts";
import { browsers } from "./browsers.ts";
import { docker } from "./docker.ts";

const setting = (name: string): string => {
  const value = process.env[name];
  if (!value) throw new Error(`${name} is missing`);
  return value;
};

const own = browsers(docker(), {
  vncNetwork: setting("VNC_NETWORK"),
  browseNetwork: setting("BROWSE_NETWORK"),
  browserImage: setting("BROWSER_IMAGE"),
  gateImage: setting("GATE_IMAGE"),
  seccomp: JSON.stringify(JSON.parse(readFileSync(new URL("../seccomp.json", import.meta.url), "utf8"))),
  limit: Number(process.env.BROWSER_LIMIT) || 6,
});
const log = (text: string): void => console.log(`${new Date().toISOString()} ${text}`);
createServer(api(setting("RUNNER_SECRET"), own, log)).listen(3000, () => console.log("Runner ready"));
process.on("SIGTERM", () => process.exit(0));
