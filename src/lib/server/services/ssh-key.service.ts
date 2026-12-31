import "server-only";

import { randomUUID } from "node:crypto";
import { prisma } from "@/lib/server/prisma";
import { isDuplicate } from "@/lib/server/prisma-errors";
import { logActivity, type ActivityContext } from "@/lib/server/services/activity.service";
import { newKeyPair, publicKeyOf } from "@/lib/server/ssh-key";
import { seal } from "@/lib/server/vault";
import type { SshKeyInfo } from "@/lib/types";
import type { SshKeyInput } from "@/lib/validation/host";

/** The SSH keys that hosts choose from. A private key goes to the gateway only, never back to a browser. */

export async function listSshKeys(tenantId: string): Promise<SshKeyInfo[]> {
  // All: a team has a handful of keys.
  const rows = await prisma.sshKey.findMany({
    where: { tenantId },
    select: { id: true, name: true, publicKey: true, _count: { select: { hosts: true } } },
    orderBy: [{ name: "asc" }, { id: "asc" }],
  });
  return rows.map(({ _count, ...row }) => ({ ...row, hosts: _count.hosts }));
}

/** "unreadable" when the key that was brought cannot be read with this passphrase. */
export async function createSshKey(ctx: ActivityContext, input: SshKeyInput): Promise<{ id: string; publicKey: string } | "taken" | "unreadable"> {
  const id = randomUUID();
  const passphrase = input.source === "import" ? (input.passphrase ?? "") : "";
  let pair: { privateKey: string; publicKey: string };
  if (input.source === "import") {
    const privateKey = input.privateKey ?? "";
    const publicKey = publicKeyOf(privateKey, passphrase, input.name);
    if (!publicKey) return "unreadable";
    pair = { privateKey, publicKey };
  } else {
    pair = await newKeyPair(input.type ?? "ed25519", input.name);
  }
  try {
    // A key and its passphrase are one saved value.
    const secret = seal(id, JSON.stringify({ key: pair.privateKey, passphrase }));
    await prisma.sshKey.create({ data: { id, tenantId: ctx.tenant.id, name: input.name, publicKey: pair.publicKey, secret } });
  } catch (error) {
    if (isDuplicate(error)) return "taken";
    throw error;
  }
  await logActivity(ctx, "ssh-key.created", `${input.source === "import" ? "added" : "made"} the SSH key “${input.name}”`);
  return { id, publicKey: pair.publicKey };
}

/** Only one that no host uses. */
export async function deleteSshKey(ctx: ActivityContext, id: string): Promise<boolean> {
  const tenantId = ctx.tenant.id;
  const old = await prisma.sshKey.findFirst({ where: { id, tenantId }, select: { name: true } });
  if (!old) return false;
  const { count } = await prisma.sshKey.deleteMany({ where: { id, tenantId, hosts: { none: {} } } });
  if (count > 0) await logActivity(ctx, "ssh-key.deleted", `deleted the SSH key “${old.name}”`);
  return count > 0;
}
