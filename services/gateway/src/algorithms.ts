import type { Algorithms, NegotiatedAlgorithms } from "ssh2";

/**
 * Old: what OpenSSH does not offer by itself any more, and ssh2 can still do.
 * A host only gets these when its setting OLD_ALGORITHMS says so.
 */
const OLD = {
  kex: ["diffie-hellman-group-exchange-sha1", "diffie-hellman-group14-sha1", "diffie-hellman-group1-sha1"],
  serverHostKey: ["ssh-rsa", "ssh-dss"],
  cipher: ["aes256-cbc", "aes192-cbc", "aes128-cbc", "3des-cbc"],
  hmac: ["hmac-sha1-96", "hmac-md5", "hmac-md5-96", "hmac-ripemd160"],
} as const;
const allOld: string[] = Object.values(OLD).flat();

export function offer(allowOld: boolean): Algorithms {
  // ssh-rsa is the only old one that ssh2 offers by itself.
  if (!allowOld) return { serverHostKey: { append: [], prepend: [], remove: "ssh-rsa" } };
  const add = <T>(names: readonly T[]) => ({ append: [...names], prepend: [], remove: [] });
  return { kex: add(OLD.kex), serverHostKey: add(["ssh-dss"] as const), cipher: add(OLD.cipher), hmac: add(OLD.hmac) };
}

/** The old ones among the algorithms that both sides chose. */
export function oldOnes({ kex, serverHostKey, cs, sc }: NegotiatedAlgorithms): string[] {
  return [...new Set([kex, serverHostKey, cs.cipher, sc.cipher, cs.mac, sc.mac])].filter((name) => allOld.includes(name));
}

/** What to call the part of the handshake that fails, by its name in ssh2. */
const KINDS: Record<string, string> = {
  "key exchange algorithm": "key exchange",
  "host key format": "host key type",
  "C->S cipher": "cipher", "S->C cipher": "cipher",
  "C->S MAC": "MAC", "S->C MAC": "MAC",
};
/** The same parts, as the debug lines of ssh2 call the list of the host. */
const DEBUG_NAMES: Record<string, string> = { "KEX method": "key exchange", "Host key format": "host key type" };

/** Collects what the host offers. ssh2 only tells this in its debug lines, and no other line may be kept. */
export class HostOffer {
  #lists = new Map<string, string[]>();

  read(line: string): void {
    const [, name, list] = /^Handshake: \(remote\) ([^:]+): (.*)$/.exec(line) ?? [];
    if (!name || list === undefined) return;
    // Not algorithms, but signals that OpenSSH puts in the same list.
    const names = list.split(",").filter((item) => item && !/^(ext-info-|kex-strict-)/.test(item));
    this.#lists.set(DEBUG_NAMES[name] ?? KINDS[name] ?? name, names);
  }

  /** Why no algorithm fits, or undefined when `message` of ssh2 is about something else. */
  explain(message: string, allowOld: boolean): string | undefined {
    const kind = KINDS[/no matching (.+)$/.exec(message)?.[1] ?? ""];
    if (!kind) return undefined;
    const names = this.#lists.get(kind) ?? [];
    const reason = `No common ${kind}. The host only has: ${names.join(", ") || "nothing"}.`;
    if (allowOld || !names.some((name) => allOld.includes(name))) return reason;
    return `${reason} That is old and less safe. An admin can allow old algorithms for this host.`;
  }
}
