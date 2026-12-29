/** Starts the app on an empty database, for setup.spec.ts. By hand: `npx tsx tests/e2e/setup-app.mts` */
import { spawn, spawnSync } from "node:child_process";
import { createWriteStream, existsSync, writeFileSync } from "node:fs";
import nextEnv from "@next/env";
import { Client } from "pg";
import { getSetupDatabase, getSetupEnv, SETUP_OUTPUT, SETUP_PORT } from "./setup-address";

nextEnv.loadEnvConfig(process.cwd());
getSetupDatabase(); // Refuses a database that is not on this computer.

const client = new Client({ connectionString: process.env.DATABASE_URL });
await client.connect();
await client.query("DROP DATABASE IF EXISTS setup_check WITH (FORCE)");
await client.query("CREATE DATABASE setup_check");
await client.end();

const env: NodeJS.ProcessEnv = { ...getSetupEnv(), NEXT_DIST_DIR: ".next-setup" };
const { status } = spawnSync("npx", ["prisma", "migrate", "deploy"], { env, stdio: "inherit" });
if (status !== 0) process.exit(1);

// Next.js writes in the file it is given. This one is not in git.
if (!existsSync("tsconfig.live.json")) writeFileSync("tsconfig.live.json", '{ "extends": "./tsconfig.json" }\n');
const output = createWriteStream(SETUP_OUTPUT);
const app = spawn("node_modules/.bin/next", ["dev", "--port", String(SETUP_PORT)], { env });
for (const stream of [app.stdout, app.stderr]) stream.pipe(output, { end: false });
app.on("exit", (code) => process.exit(code ?? 1));
for (const signal of ["SIGTERM", "SIGINT"] as const) process.on(signal, () => app.kill(signal));
