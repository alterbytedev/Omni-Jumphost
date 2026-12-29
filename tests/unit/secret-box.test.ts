import { beforeEach, describe, expect, it, vi } from "vitest";

const { env } = vi.hoisted(() => ({ env: { BETTER_AUTH_SECRET: "" } }));
vi.mock("server-only", () => ({}));
vi.mock("@/config/env", () => ({ env }));

import { decryptSecret, encryptSecret } from "@/lib/server/secret-box";

const TEXT = "p@ss word ünï";

beforeEach(() => {
  env.BETTER_AUTH_SECRET = "the-first-secret-of-this-site-0123456789";
});

describe("a secret in the database", () => {
  it("comes back the same, and is saved differently each time", () => {
    const [first, second] = [encryptSecret("SMTP_PASS", TEXT), encryptSecret("SMTP_PASS", TEXT)];
    expect(first).not.toBe(second);
    expect(first).not.toContain("p@ss");
    expect(decryptSecret("SMTP_PASS", first)).toBe(TEXT);
    expect(decryptSecret("SMTP_PASS", second)).toBe(TEXT);
  });

  it("cannot be read after one changed character, in any part", () => {
    const parts = encryptSecret("SMTP_PASS", TEXT).split(".");
    parts.forEach((part, index) => {
      const changed = [...parts];
      changed[index] = (part[0] === "A" ? "B" : "A") + part.slice(1);
      expect(decryptSecret("SMTP_PASS", changed.join(".")), `part ${index}`).toBeNull();
    });
  });

  it("cannot be read with another BETTER_AUTH_SECRET, or in the row of another setting", () => {
    const saved = encryptSecret("SMTP_PASS", TEXT);
    expect(decryptSecret("R2_SECRET_ACCESS_KEY", saved)).toBeNull();
    env.BETTER_AUTH_SECRET = "another-secret-of-this-site-0123456789012";
    expect(decryptSecret("SMTP_PASS", saved)).toBeNull();
  });

  it("is null for half a text, a short tag and anything else", () => {
    const [version, iv, tag, text] = encryptSecret("SMTP_PASS", TEXT).split(".");
    const short = Buffer.from(tag, "base64url").subarray(0, 4).toString("base64url");
    for (const saved of ["", "plain", `${version}.${iv}`, `${version}.${iv}.${short}.${text}`, `${version}.${iv}.${tag}.${text}.x`]) {
      expect(decryptSecret("SMTP_PASS", saved), saved).toBeNull();
    }
  });
});
