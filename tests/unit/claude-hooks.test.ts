import { spawnSync } from "node:child_process";
import { resolve } from "node:path";
import { describe, expect, it } from "vitest";

/** What Claude Code is not allowed to do, see .claude/settings.json. */
function isRefused(script: string, input: { command: string } | { file_path: string }) {
  const { status, stdout } = spawnSync("node", [`scripts/${script}`], { input: JSON.stringify({ tool_input: input }), encoding: "utf8" });
  expect(status).toBe(0);
  return stdout.includes('"permissionDecision":"deny"');
}

describe("stop-dangerous-changes", () => {
  it.each([
    ["npx prisma db push", true],
    ["cd app && DATABASE_URL=x npx prisma migrate reset --force", true],
    ["npm run db:push", true],
    ["npm run db:migrate -- --name add_color", false],
    ["npx prisma migrate deploy", false],
    ['grep -rn "prisma db push" docs', false],
  ])("command %s: refused %s", (command, refused) => {
    expect(isRefused("stop-dangerous-changes.mjs", { command })).toBe(refused);
  });

  it.each([
    [".env", true],
    [".env.local", true],
    [".env.example", false],
    ["env.development", false],
    ["src/config/env.ts", false],
    ["prisma/migrations/20991231000000_new/migration.sql", false],
  ])("file %s: refused %s", (path, refused) => {
    expect(isRefused("stop-dangerous-changes.mjs", { file_path: resolve(path) })).toBe(refused);
  });
});

describe("stop-long-tests", () => {
  it.each([
    ["npx playwright test", true],
    ["npm run check:full", true],
    ["npx playwright test setup", false],
    ["npm run check", false],
  ])("command %s: refused %s", (command, refused) => {
    expect(isRefused("stop-long-tests.mjs", { command })).toBe(refused);
  });
});
