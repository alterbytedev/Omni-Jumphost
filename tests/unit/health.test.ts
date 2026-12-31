import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const { db, listPublicBrowsers, statfs } = vi.hoisted(() => ({ db: { $queryRaw: vi.fn() }, listPublicBrowsers: vi.fn(), statfs: vi.fn() }));

vi.mock("node:fs/promises", async (load) => ({ ...(await load<typeof import("node:fs/promises")>()), statfs }));
vi.mock("@/config/env", async (load) => {
  const { env } = await load<typeof import("@/config/env")>();
  return { env: { ...env, VAULT_KEY: Buffer.alloc(32, 7).toString("base64"), GATEWAY_URL: "http://gateway:3000", RUNNER_URL: "http://runner:3000", RUNNER_SECRET: "whsec_x", RECORDINGS_DIR: "/recordings" } };
});
vi.mock("@/lib/server/prisma", () => ({ prisma: db }));
vi.mock("@/lib/server/browser-runner", () => ({ listPublicBrowsers }));

import { checkHealth } from "@/lib/server/services/health.service";

const gateway = vi.fn();
const states = async () => Object.fromEntries((await checkHealth()).map(({ name, state }) => [name, state]));

beforeEach(() => {
  vi.resetAllMocks();
  vi.stubGlobal("fetch", gateway);
  vi.spyOn(console, "error").mockImplementation(() => {});
  gateway.mockResolvedValue(new Response(null, { status: 404 }));
  db.$queryRaw.mockResolvedValue([1]);
  listPublicBrowsers.mockResolvedValue([]);
  statfs.mockResolvedValue({ bavail: 1_000_000, bsize: 4096 });
});
afterEach(() => vi.unstubAllGlobals());

describe("health", () => {
  it("is fine when every part answers", async () => {
    expect(new Set(Object.values(await states()))).toEqual(new Set(["ok"]));
  });

  it("names the parts that do not work", async () => {
    gateway.mockRejectedValue(new Error("refused"));
    listPublicBrowsers.mockRejectedValue(new Error("refused"));
    db.$queryRaw.mockRejectedValue(new Error("gone"));
    statfs.mockResolvedValue({ bavail: 10, bsize: 4096 });
    expect(await states()).toEqual({ Database: "problem", "Jump host gateway": "problem", "Browser service": "problem", "Disk for recordings and files": "problem", "Vault key": "ok" });
  });
});
