import { createCipheriv, randomBytes } from "node:crypto";
import { createServer, type IncomingMessage } from "node:http";
import type { Duplex } from "node:stream";
import GuacamoleLite from "guacamole-lite";
import { guacdParameters, type Guacd, type Session } from "./session.ts";

const CYPHER = "AES-256-CBC";

/**
 * guacamole-lite, adapted to an opaque ticket. The library only accepts settings in an
 * encrypted token in the address. We make that token here, after the ticket is redeemed,
 * so it exists only inside this process.
 */
export function liteRelay(guacd: Guacd) {
  const key = randomBytes(32);
  // Never listens: it only hands our upgrades to the library.
  const inner = createServer();
  // DEBUG would write the password to the log, so the level is fixed.
  new GuacamoleLite({ server: inner }, guacd, { crypt: { cypher: CYPHER, key }, log: { level: "NORMAL" } });

  return (request: IncomingMessage, socket: Duplex, head: Buffer, session: Session): void => {
    const token = encryptToken(key, {
      connection: { type: session.target.type, settings: { ...guacdParameters(session), ...session.screen } },
    });
    request.url = `/?token=${encodeURIComponent(token)}`;
    inner.emit("upgrade", request, socket, head);
  };
}

/** The format that Crypt.js of guacamole-lite 1.2.0 reads. */
export function encryptToken(key: Buffer, value: unknown, escape = true): string {
  const iv = randomBytes(16);
  const cipher = createCipheriv(CYPHER, key, iv);
  let json = JSON.stringify(value);
  // The library decodes the settings as ASCII, which breaks a password such as "pässwort".
  if (escape) json = json.replace(/[\u007f-\uffff]/g, (c) => `\\u${c.charCodeAt(0).toString(16).padStart(4, "0")}`);
  const data = Buffer.concat([cipher.update(json, "utf8"), cipher.final()]);
  return Buffer.from(JSON.stringify({ iv: iv.toString("base64"), value: data.toString("base64") })).toString("base64");
}
