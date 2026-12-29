import { expect, it, vi } from "vitest";

vi.mock("server-only", () => ({}));
const { storage } = vi.hoisted(() => ({
  storage: { current: null as Record<string, string> | null },
}));
vi.mock("@/lib/server/settings", () => ({ getStorageSettings: async () => storage.current }));

import { getPublicUrl, getSignedUrlForKey } from "@/lib/server/r2";

const saved = { accountId: "acc", accessKeyId: "id", secretAccessKey: "secret", bucket: "files", publicUrl: "https://cdn.example.com/" };

it("uses new settings at once, without a restart", async () => {
  storage.current = null;
  await expect(getSignedUrlForKey("a.pdf")).rejects.toThrow("not set up");
  storage.current = saved;
  expect(new URL(await getSignedUrlForKey("a.pdf")).hostname).toContain("acc.r2");
  storage.current = { ...saved, accountId: "other" };
  expect(new URL(await getSignedUrlForKey("a.pdf")).hostname).toContain("other.r2");
});

it("makes private links expire, also when the bucket has a public address", async () => {
  storage.current = saved;
  const link = new URL(await getSignedUrlForKey("a/b.pdf", 60));
  expect(link.hostname).not.toBe("cdn.example.com");
  expect(link.searchParams.get("X-Amz-Expires")).toBe("60");
  expect(await getPublicUrl("a/my file.png")).toBe("https://cdn.example.com/a/my%20file.png");
});
