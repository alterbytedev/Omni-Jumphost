import { lookup } from "node:dns/promises";
import { isIP } from "node:net";
import { networkInterfaces } from "node:os";

/** The services of this jump host, by their names in compose.yaml. */
const SERVICES = ["app", "db", "caddy", "gateway", "guacd", "runner"];

export class AddressError extends Error {}

const toNumber = (ip: string): number => ip.split(".").reduce((sum, part) => sum * 256 + Number(part), 0);

/** The first address of each network of this container is Docker's own: the computer under it. */
function dockerGateways(): string[] {
  return Object.values(networkInterfaces()).flatMap((list = []) => list.flatMap(({ family, address, netmask, internal }) => {
    if (family !== "IPv4" || internal) return [];
    const first = ((toNumber(address) & toNumber(netmask)) >>> 0) + 1;
    return [[24, 16, 8, 0].map((shift) => (first >>> shift) & 255).join(".")];
  }));
}

/** Loopback, "this host", link-local with the metadata address of clouds, and multicast. */
const isOwn = (ip: string): boolean => {
  const plain = ip.toLowerCase().replace(/^::ffff:/, "");
  if (isIP(plain) === 4) return /^(0|127|169\.254|22[4-9]|23\d)\./.test(plain) || plain === "255.255.255.255";
  return plain === "::1" || plain === "::" || /^(fe[89ab]|ff)/.test(plain) || plain.startsWith("::ffff:");
};

async function addressesOf(name: string): Promise<string[]> {
  try {
    return (await lookup(name, { all: true })).map(({ address }) => address);
  } catch {
    return [];
  }
}

/**
 * The IP address to connect to for `host`. Refuses one that leads back into the jump host. The connection goes to
 * this answer, so a name cannot point elsewhere between the check and the connection.
 * The address of the computer in its own network is not known inside a container, and is not covered.
 */
export async function resolveHost(host: string, own = async () => [...dockerGateways(), ...(await Promise.all(SERVICES.map(addressesOf))).flat()]): Promise<string> {
  const found = await addressesOf(host);
  if (!found.length) throw new AddressError("The name of this host was not found in DNS.");
  const blocked = new Set(await own());
  if (found.some((ip) => isOwn(ip) || blocked.has(ip))) throw new AddressError("This address leads to the jump host itself, which is not allowed.");
  return found[0] ?? host;
}
