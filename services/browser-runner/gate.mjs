/**
 * The only way out of one browser: an HTTP and CONNECT proxy that reaches every address, except the jump host itself
 * (SEC-3 of the PRD). It also passes the screen (VNC) from the browser to guacd. No packages.
 */
import { lookup } from "node:dns/promises";
import { readFileSync } from "node:fs";
import { createServer, request as httpRequest } from "node:http";
import { connect, createServer as createTcpServer, isIP } from "node:net";
import { networkInterfaces } from "node:os";

const PROXY_PORT = 3128;
const VNC_PORT = 5900;
/** Services of compose.yaml, when the gate can see them. */
const SERVICES = ["app", "db", "caddy", "gateway", "guacd", "runner"];

const toNumber = (ip) => ip.split(".").reduce((sum, part) => sum * 256 + Number(part), 0) >>> 0;
const toText = (number) => [24, 16, 8, 0].map((shift) => (number >>> shift) & 255).join(".");

const inSubnet = (ip, subnet) => {
  const [base, bits] = subnet.split("/");
  const mask = bits === "0" ? 0 : (0xffffffff << (32 - Number(bits))) >>> 0;
  return isIP(base) === 4 && ((toNumber(ip) & mask) >>> 0) === ((toNumber(base) & mask) >>> 0);
};

/** The interface of the way out. */
function defaultInterface() {
  const line = readFileSync("/proc/net/route", "utf8").split("\n").find((one) => one.split("\t")[1] === "00000000");
  return line?.split("\t")[0];
}

/** Own addresses, the Docker gateway of every network, and all of each network that is not the way out. */
function ownSubnets() {
  const out = defaultInterface();
  return Object.entries(networkInterfaces()).flatMap(([name, list = []]) => list
    .filter(({ family, internal }) => family === "IPv4" && !internal)
    .flatMap(({ address, netmask, cidr }) => {
      const gateway = `${toText(((toNumber(address) & toNumber(netmask)) >>> 0) + 1)}/32`;
      return name === out ? [`${address}/32`, gateway] : [cidr, gateway];
    }));
}

/** Loopback, "this host", link-local with the metadata address of clouds, multicast, and the jump host. */
export function isBarred(ip, subnets) {
  const plain = ip.toLowerCase().replace(/^::ffff:/, "");
  if (isIP(plain) === 4) {
    return /^(0|127|169\.254|22[4-9]|23\d|24\d|25[0-5])\./.test(plain) || subnets.some((subnet) => inSubnet(plain, subnet));
  }
  return plain === "::1" || plain === "::" || /^(fe[89ab]|ff)/.test(plain) || plain.startsWith("::ffff:");
}

async function addressesOf(name) {
  try {
    return (await lookup(name, { all: true })).map(({ address }) => address);
  } catch {
    return [];
  }
}

/** The address to connect to. Undefined when it is barred or unknown; the connection goes to this very answer. */
async function allowed(host) {
  const found = await addressesOf(host.replace(/^\[|\]$/g, ""));
  const services = (await Promise.all(SERVICES.map(addressesOf))).flat();
  const subnets = [...ownSubnets(), ...(process.env.BARRED_SUBNETS ?? "").split(",").filter(Boolean), ...services.map((ip) => `${ip}/32`)];
  return found.length && !found.some((ip) => isBarred(ip, subnets)) ? found[0] : undefined;
}

const DENIED = "The jump host does not open this address: it is not found, or it leads to the jump host itself.";

function proxy() {
  const server = createServer(async (request, response) => {
    const url = URL.parse(request.url ?? "");
    if (url?.protocol !== "http:") return void response.writeHead(400).end();
    const address = await allowed(url.hostname);
    if (!address) return void response.writeHead(403, { "Content-Type": "text/plain" }).end(DENIED);
    const onward = httpRequest({ host: address, port: url.port || 80, path: url.pathname + url.search, method: request.method, headers: { ...request.headers, host: url.host } });
    onward.on("response", (answer) => {
      response.writeHead(answer.statusCode ?? 502, answer.rawHeaders);
      answer.pipe(response);
    });
    onward.on("error", () => (response.headersSent ? response.destroy() : response.writeHead(502).end()));
    request.pipe(onward);
  });
  /** HTTPS, and everything else that asks for a tunnel. A WebSocket without TLS comes this way too. */
  server.on("connect", async (request, socket, head) => {
    socket.on("error", () => socket.destroy());
    const url = URL.parse(`http://${request.url}`);
    const address = url && (await allowed(url.hostname));
    if (!address) return void socket.end("HTTP/1.1 403 Forbidden\r\n\r\n");
    const onward = connect({ host: address, port: Number(url.port || 80) }, () => {
      socket.write("HTTP/1.1 200 Connection Established\r\n\r\n");
      onward.write(head);
      onward.pipe(socket).pipe(onward);
    });
    onward.on("error", () => socket.destroy());
    socket.on("close", () => onward.destroy());
  });
  return server;
}

const forward = () => createTcpServer((from) => {
  const to = connect({ host: "browser", port: VNC_PORT });
  from.on("error", () => to.destroy());
  to.on("error", () => from.destroy());
  from.pipe(to).pipe(from);
});

if (process.argv[1] === import.meta.filename) {
  // Each one listens on its own network only: the names are those that this container has there.
  const { PROXY_NAME = "gate", VNC_NAME } = process.env;
  proxy().listen(PROXY_PORT, (await lookup(PROXY_NAME, 4)).address);
  forward().listen(VNC_PORT, (await lookup(VNC_NAME, 4)).address);
  process.on("SIGTERM", () => process.exit(0));
}
