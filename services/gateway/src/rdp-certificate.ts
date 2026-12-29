import { createHash } from "node:crypto";
import { lookup } from "node:dns/promises";
import { connect, type Socket } from "node:net";
import { connect as startTls } from "node:tls";
import type { HostKey } from "./host-keys.ts";

const TIMEOUT_MS = 10_000;

/** A reason that a person can act on. It names no address: the browser may not know it. */
export class RdpError extends Error {}

// X.224 connection request that asks for TLS or NLA, see [MS-RDPBCGR] 2.2.1.1.
const REQUEST = Buffer.from("030000130ee000000000000100080003000000", "hex");
/** Where the answer says its kind (2: accepted) and the protocol that the server chose. */
const KIND_AT = 11, PROTOCOL_AT = 15, ANSWER_LENGTH = 19;
const ACCEPTED = 2, TLS = 1, NLA = 2, NLA_EXTENDED = 8;

export type RdpServer = { security: "tls" | "nla"; certificate: HostKey };

function openSocket(address: string, port: number): Promise<Socket> {
  return new Promise((done, fail) => {
    const socket = connect({ host: address, port });
    const timer = setTimeout(() => {
      socket.destroy();
      fail(new RdpError(`The host does not answer on port ${port}. A firewall may block it, or the host is off.`));
    }, TIMEOUT_MS);
    socket.once("connect", () => { clearTimeout(timer); socket.removeAllListeners("error"); done(socket); });
    socket.once("error", (error: NodeJS.ErrnoException) => {
      clearTimeout(timer);
      fail(new RdpError(error.code === "ECONNREFUSED"
        ? `Port ${port} of this host is closed.`
        : `The connection to the host failed (${error.code}).`));
    });
  });
}

function readAnswer(socket: Socket): Promise<Buffer> {
  return new Promise((done, fail) => {
    let data = Buffer.alloc(0);
    const stop = (error?: Error): void => {
      clearTimeout(timer);
      socket.removeAllListeners("data").removeAllListeners("error").removeAllListeners("close");
      if (error) fail(error);
      else done(data);
    };
    const notRdp = (): void => stop(new RdpError("This port does not speak RDP."));
    const timer = setTimeout(notRdp, TIMEOUT_MS);
    socket.on("data", (part: Buffer) => {
      data = Buffer.concat([data, part]);
      // The length of the whole answer is in bytes 2 and 3.
      if (data.length >= 4 && (data[0] !== 3 || data.length >= data.readUInt16BE(2))) stop();
    });
    socket.on("error", notRdp);
    socket.on("close", notRdp);
  });
}

function readCertificate(socket: Socket): Promise<HostKey> {
  return new Promise((done, fail) => {
    const failed = (): void => fail(new RdpError("The TLS handshake with the host failed. It may only have TLS versions that are too old."));
    // The certificate is compared with the saved one, not with a list of authorities: most are self-signed.
    const tls = startTls({ socket, rejectUnauthorized: false }, () => {
      const raw = tls.getPeerCertificate().raw;
      tls.destroy();
      if (!raw) return failed();
      const fingerprint = createHash("sha256").update(raw).digest("hex").toUpperCase().match(/../g)!.join(":");
      done({ type: "certificate", key: raw.toString("base64"), fingerprint: `SHA256:${fingerprint}` });
    });
    tls.on("error", failed);
    tls.setTimeout(TIMEOUT_MS, () => { tls.destroy(); failed(); });
  });
}

/** Asks an RDP server for its certificate, without signing in. guacd then accepts this certificate only. */
export async function askRdpServer(host: string, port: number): Promise<RdpServer> {
  const { address } = await lookup(host).catch(() => { throw new RdpError("The name of this host was not found in DNS."); });
  const socket = await openSocket(address, port);
  try {
    socket.write(REQUEST);
    const answer = await readAnswer(socket);
    if (answer[0] !== 3) throw new RdpError("This port does not speak RDP.");
    const chosen = answer.length >= ANSWER_LENGTH && answer[KIND_AT] === ACCEPTED ? answer.readUInt32LE(PROTOCOL_AT) : 0;
    if (!(chosen & (TLS | NLA | NLA_EXTENDED))) {
      throw new RdpError("This host offers no TLS and no NLA, so it cannot prove who it is. The connection is refused.");
    }
    return { security: chosen & (NLA | NLA_EXTENDED) ? "nla" : "tls", certificate: await readCertificate(socket) };
  } finally {
    socket.destroy();
  }
}
