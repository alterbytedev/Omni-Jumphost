import { createHash } from "node:crypto";
import { readFileSync, renameSync, writeFileSync } from "node:fs";

/** In M0 a file. The product keeps this in the table HostKey, where an admin approves a change. */
const FILE = process.env.HOST_KEYS_FILE ?? "/data/host-keys.json";

/** The SSH key or the RDP certificate that shows who a host is. */
export type HostKey = { type: string; key: string; fingerprint: string };
type Saved = Record<string, HostKey & { firstSeen: string }>;

/** `blob` is the key as an SSH host sends it: the length of its type, its type, and the rest. */
export function sshKey(blob: Buffer): HostKey {
  return {
    type: blob.toString("latin1", 4, 4 + blob.readUInt32BE(0)),
    key: blob.toString("base64"),
    fingerprint: `SHA256:${createHash("sha256").update(blob).digest("base64").replace(/=+$/, "")}`,
  };
}

function read(): Saved {
  try {
    return JSON.parse(readFileSync(FILE, "utf8")) as Saved;
  } catch (error) {
    // Only a missing file means "no keys yet". A broken one must not make every host new again.
    if ((error as NodeJS.ErrnoException).code === "ENOENT") return {};
    throw error;
  }
}

function write(keys: Saved): void {
  writeFileSync(`${FILE}.new`, JSON.stringify(keys, null, 2));
  renameSync(`${FILE}.new`, FILE);
}

/** Why this key is refused, or undefined when it is the saved one or the host is new. */
export function refuseHostKey(name: string, found: HostKey): string | undefined {
  const saved = read()[name];
  if (!saved || saved.key === found.key) return undefined;
  const what = found.type === "certificate" ? "certificate" : "host key";
  return `The ${what} changed, so the connection is refused. Saved: ${saved.type} ${saved.fingerprint}. ` +
    `Now: ${found.type} ${found.fingerprint}. Someone may be between you and the host. An admin has to approve the new one.`;
}

/** Only for a key that the host has proved to be its own. */
export function saveHostKey(name: string, found: HostKey): string {
  const keys = read();
  if (!keys[name]) write({ ...keys, [name]: { ...found, firstSeen: new Date().toISOString() } });
  const what = found.type === "certificate" ? "certificate" : `host key ${found.type}`;
  return `${keys[name] ? "known" : "new"} ${what} ${found.fingerprint}`;
}

/** `node src/host-keys.ts` shows the keys, `node src/host-keys.ts forget <host:port>` trusts the next one. */
if (import.meta.main) {
  const [action, name = ""] = process.argv.slice(2);
  const { [name]: removed, ...rest } = read();
  if (action === "forget" && removed) {
    write(rest);
    console.log(`Forgot ${name}. The next connection saves the key it finds.`);
  } else if (action) {
    console.error("Use: node src/host-keys.ts [forget <host:port>], with a host of the list");
    process.exitCode = 1;
  } else {
    for (const [host, { type, fingerprint, firstSeen }] of Object.entries(read())) console.log(`${host}  ${type}  ${fingerprint}  since ${firstSeen}`);
  }
}
