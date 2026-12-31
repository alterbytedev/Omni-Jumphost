import "server-only";

import { createPrivateKey, createPublicKey, generateKeyPair, randomBytes } from "node:crypto";
import { promisify } from "node:util";

/** The formats of OpenSSH, which Node.js does not write or read by itself. */

const make = promisify(generateKeyPair);
const MAGIC = "openssh-key-v1\0";

function uint32(value: number): Buffer {
  const bytes = Buffer.alloc(4);
  bytes.writeUInt32BE(value);
  return bytes;
}
/** A length and then the bytes, as SSH writes every text. */
const text = (value: Buffer | string): Buffer => {
  const bytes = Buffer.from(value);
  return Buffer.concat([uint32(bytes.length), bytes]);
};
/** A number: a zero before it when it would look negative. */
const number = (base64url: string): Buffer => {
  const bytes = Buffer.from(base64url, "base64url");
  return text(bytes[0] & 0x80 ? Buffer.concat([Buffer.alloc(1), bytes]) : bytes);
};
const line = (type: string, blob: Buffer, comment: string) => `${type} ${blob.toString("base64")} ${comment}`.trim();
/** A comment is one line of plain characters. */
const commentOf = (name: string) => name.replace(/[^\w.@-]+/g, "-");

export type KeyType = "ed25519" | "rsa";

/** A new pair: the private key as a file that ssh reads, the public key as a line of `authorized_keys`. */
export async function newKeyPair(type: KeyType, name: string): Promise<{ privateKey: string; publicKey: string }> {
  const comment = commentOf(name);
  if (type === "rsa") {
    // For old switches and routers that do not know Ed25519.
    const pair = await make("rsa", { modulusLength: 3072 });
    const { n = "", e = "" } = pair.publicKey.export({ format: "jwk" });
    return { privateKey: pair.privateKey.export({ type: "pkcs1", format: "pem" }).toString().trim(), publicKey: line("ssh-rsa", Buffer.concat([text("ssh-rsa"), number(e), number(n)]), comment) };
  }
  const { x = "", d = "" } = (await make("ed25519")).privateKey.export({ format: "jwk" });
  const point = Buffer.from(x, "base64url");
  const blob = Buffer.concat([text("ssh-ed25519"), text(point)]);
  const check = randomBytes(4);
  let secret = Buffer.concat([check, check, blob, text(Buffer.concat([Buffer.from(d, "base64url"), point])), text(comment)]);
  // Padded with 1, 2, 3 … to a whole number of blocks.
  secret = Buffer.concat([secret, Buffer.from(Array.from({ length: (8 - (secret.length % 8)) % 8 }, (_, at) => at + 1))]);
  const file = Buffer.concat([Buffer.from(MAGIC), text("none"), text("none"), text(""), uint32(1), text(blob), text(secret)]);
  const body = file.toString("base64").match(/.{1,70}/g)!.join("\n");
  return { privateKey: `-----BEGIN OPENSSH PRIVATE KEY-----\n${body}\n-----END OPENSSH PRIVATE KEY-----`, publicKey: line("ssh-ed25519", blob, comment) };
}

/** The public key is in the file of OpenSSH, also when a passphrase locks the rest. */
function ofOpenssh(privateKey: string, passphrase: string, comment: string): string | null {
  const file = Buffer.from(privateKey.replace(/-----[^-]+-----/g, ""), "base64");
  if (file.subarray(0, MAGIC.length).toString() !== MAGIC) return null;
  let at = MAGIC.length;
  const read = () => {
    const length = file.readUInt32BE(at);
    const bytes = file.subarray(at + 4, at + 4 + length);
    if (bytes.length !== length) throw new RangeError("Cut off");
    at += 4 + length;
    return bytes;
  };
  const cipher = read().toString();
  read();
  read();
  at += 4; // How many keys: the first is used.
  const blob = read();
  if (cipher !== "none" && !passphrase) return null;
  const type = blob.subarray(4, 4 + blob.readUInt32BE(0)).toString();
  return line(type, blob, comment);
}

const CURVES: Record<string, string> = { "P-256": "nistp256", "P-384": "nistp384", "P-521": "nistp521" };

function ofPem(privateKey: string, passphrase: string, comment: string): string | null {
  const jwk = createPublicKey(createPrivateKey({ key: privateKey, passphrase })).export({ format: "jwk" });
  if (jwk.kty === "RSA") return line("ssh-rsa", Buffer.concat([text("ssh-rsa"), number(jwk.e!), number(jwk.n!)]), comment);
  if (jwk.kty === "OKP" && jwk.crv === "Ed25519") return line("ssh-ed25519", Buffer.concat([text("ssh-ed25519"), text(Buffer.from(jwk.x!, "base64url"))]), comment);
  const curve = jwk.kty === "EC" ? CURVES[jwk.crv!] : undefined;
  if (!curve) return null;
  const point = Buffer.concat([Buffer.from([4]), Buffer.from(jwk.x!, "base64url"), Buffer.from(jwk.y!, "base64url")]);
  return line(`ecdsa-sha2-${curve}`, Buffer.concat([text(`ecdsa-sha2-${curve}`), text(curve), text(point)]), comment);
}

/** The line for `authorized_keys` of a key that someone brought. Null when it cannot be read, or needs its passphrase. */
export function publicKeyOf(privateKey: string, passphrase: string, name: string): string | null {
  try {
    return (privateKey.includes("BEGIN OPENSSH PRIVATE KEY") ? ofOpenssh : ofPem)(privateKey, passphrase, commentOf(name));
  } catch {
    return null;
  }
}
