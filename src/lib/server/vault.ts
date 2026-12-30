import "server-only";

import { createCipheriv, createDecipheriv, randomBytes } from "node:crypto";
import { env } from "@/config/env";

/**
 * The passwords of hosts, for in the database. Their key is VAULT_KEY, not the sign-in secret: a copy of the database
 * alone does not show them, and another BETTER_AUTH_SECRET does not lose them. The version says which key made a value.
 */
const VERSION = "v1";
const IV_BYTES = 12;
const TAG_BYTES = 16;

export const hasVault = (): boolean => env.VAULT_KEY !== undefined;

function key(): Buffer {
  if (!env.VAULT_KEY) throw new Error("VAULT_KEY is missing");
  return Buffer.from(env.VAULT_KEY, "base64");
}

/** `id` is the host: a value that is moved to another row cannot be read. */
export function seal(id: string, text: string): string {
  const iv = randomBytes(IV_BYTES);
  const cipher = createCipheriv("aes-256-gcm", key(), iv, { authTagLength: TAG_BYTES }).setAAD(Buffer.from(id));
  const encrypted = Buffer.concat([cipher.update(text, "utf8"), cipher.final()]);
  return [VERSION, ...[iv, cipher.getAuthTag(), encrypted].map((part) => part.toString("base64url"))].join(".");
}

/** Null when it cannot be read, such as after another VAULT_KEY. */
export function open(id: string, saved: string): string | null {
  const [version, ...parts] = saved.split(".");
  const [iv, tag, encrypted] = parts.map((part) => Buffer.from(part, "base64url"));
  // Node.js would also take a shorter tag, which is easier to guess.
  if (version !== VERSION || parts.length !== 3 || iv.length !== IV_BYTES || tag.length !== TAG_BYTES) return null;
  const decipher = createDecipheriv("aes-256-gcm", key(), iv, { authTagLength: TAG_BYTES }).setAAD(Buffer.from(id)).setAuthTag(tag);
  try {
    return Buffer.concat([decipher.update(encrypted), decipher.final()]).toString("utf8");
  } catch {
    return null;
  }
}
