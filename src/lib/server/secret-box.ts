import "server-only";

import { createCipheriv, createDecipheriv, hkdfSync, randomBytes } from "node:crypto";
import { env } from "@/config/env";

/**
 * Secrets that a super admin types, for in the database. A copy of the database alone does not show them:
 * the key comes from BETTER_AUTH_SECRET. Another secret there makes them unreadable, and they are asked for again.
 */
const VERSION = "v1";
const TAG_BYTES = 16;
const IV_BYTES = 12;

/** A key of its own, so what is encrypted here says nothing about how sessions are signed. */
const getKey = () => Buffer.from(hkdfSync("sha256", env.BETTER_AUTH_SECRET, "", "alterbyte-settings-v1", 32));

/** `name` is the setting: a value that is moved to the row of another one cannot be read. */
export function encryptSecret(name: string, text: string): string {
  const iv = randomBytes(IV_BYTES);
  const cipher = createCipheriv("aes-256-gcm", getKey(), iv, { authTagLength: TAG_BYTES }).setAAD(Buffer.from(name));
  const encrypted = Buffer.concat([cipher.update(text, "utf8"), cipher.final()]);
  return [VERSION, ...[iv, cipher.getAuthTag(), encrypted].map((part) => part.toString("base64url"))].join(".");
}

/** Null for anything that cannot be read, such as after another BETTER_AUTH_SECRET. Never throws. */
export function decryptSecret(name: string, saved: string): string | null {
  const [version, ...parts] = saved.split(".");
  const [iv, tag, encrypted] = parts.map((part) => Buffer.from(part, "base64url"));
  // Node.js would also take a shorter tag, which is easier to guess.
  if (version !== VERSION || parts.length !== 3 || iv.length !== IV_BYTES || tag.length !== TAG_BYTES) return null;
  const decipher = createDecipheriv("aes-256-gcm", getKey(), iv, { authTagLength: TAG_BYTES }).setAAD(Buffer.from(name)).setAuthTag(tag);
  try {
    return Buffer.concat([decipher.update(encrypted), decipher.final()]).toString("utf8");
  } catch {
    // Changed, or made with another key. The caller says so on the screen.
    return null;
  }
}
