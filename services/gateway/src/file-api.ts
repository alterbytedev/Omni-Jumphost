/**
 * The requests for the files on the jump host, under /gateway/files. Each one has a ticket of its own, and the owner
 * of the files comes only from that ticket. Nothing here names a folder of the request.
 */
import { randomUUID } from "node:crypto";
import type { IncomingMessage, ServerResponse } from "node:http";
import { PassThrough, Readable } from "node:stream";
import { pipeline } from "node:stream/promises";
import { listFolder } from "./browse.ts";
import { checkName, FileError, isPlace, type FileStore, type Owner, type Place } from "./files.ts";
import { fetchFile, ScpError, send } from "./scp.ts";
import type { Grant } from "./session.ts";
import type { SshSession } from "./ssh.ts";

export const FILES_PATH = "/gateway/files";

export type FileApiOptions = {
  store: FileStore;
  redeem: (ticket: string) => Promise<Grant | undefined>;
  origins: ReadonlySet<string>;
  /** The open terminals, over which files are copied to and from their hosts. */
  sessions: ReadonlyMap<string, SshSession>;
  log: (text: string) => void;
};

function json(response: ServerResponse, status: number, body: unknown): void {
  response.writeHead(status, { "Content-Type": "application/json", "Cache-Control": "no-store" }).end(JSON.stringify(body));
}

/** The body as its own stream, so a failure while writing leaves the connection for the answer. */
function bodyOf(request: IncomingMessage): PassThrough {
  const body = new PassThrough();
  request.pipe(body);
  request.on("close", () => { if (!request.complete) body.destroy(new FileError("The file did not arrive whole.")); });
  return body;
}

const attachment = (name: string): string =>
  `attachment; filename*=UTF-8''${encodeURIComponent(name).replace(/['()*]/g, (letter) => `%${letter.charCodeAt(0).toString(16)}`)}`;

export function fileApi({ store, redeem, origins, sessions, log }: FileApiOptions) {
  /** The open terminal of the same person. */
  function terminal(query: URLSearchParams, owner: Owner): SshSession {
    const session = sessions.get(query.get("session") ?? "");
    if (session?.owner.userId !== owner.userId || session.owner.tenantId !== owner.tenantId) {
      throw new FileError("This session is not open.", 404);
    }
    return session;
  }

  /** Copies one file between the store and the host of a terminal. */
  async function transfer(query: URLSearchParams, owner: Owner): Promise<{ name: string }> {
    const session = terminal(query, owner);
    const path = query.get("path") ?? "";
    const note = (what: string, name: string, bytes: number) =>
      log(`file ${what} ${JSON.stringify(name)}: ${bytes} bytes, ${session.host}, user ${owner.userId}`);

    const place = query.get("place");
    if (!isPlace(place)) throw new FileError("Unknown request.", 404);
    if (query.has("fetch")) {
      const name = checkName(path.split(/[/:]/).pop() ?? "");
      let bytes = 0;
      await session.run((client) => fetchFile(client, path, (size, content) => {
        bytes = size;
        return store.add(owner, place, name, Readable.from(content), size);
      }));
      note("fetched from the host", name, bytes);
      return { name };
    }
    const name = checkName(query.get("name") ?? "");
    if (!query.has("send")) throw new FileError("Unknown request.", 404);
    const { stream, size } = await store.open(owner, place, name);
    try {
      await session.run((client) => send(client, path, name, stream, size));
    } finally {
      stream.destroy();
    }
    note("sent to the host", name, size);
    return { name };
  }


  async function answer(request: IncomingMessage, response: ServerResponse, query: URLSearchParams, owner: Owner): Promise<unknown> {
    const wanted = query.get("place");
    if (!isPlace(wanted)) throw new FileError("Unknown request.", 404);
    const place: Place = wanted;
    const name = query.get("name");
    const note = (what: string, bytes: number) =>
      log(`file ${what} ${JSON.stringify(name)}: ${bytes} bytes, ${place} files of user ${owner.userId}`);

    if (name === null) {
      if (request.method !== "GET") throw new FileError("Unknown request.", 404);
      return { files: await store.list(owner, place) };
    }
    checkName(name);
    if (request.method === "GET") {
      const { stream, size } = await store.open(owner, place, name);
      response.writeHead(200, {
        "Content-Type": "application/octet-stream", "Content-Length": size, "Content-Disposition": attachment(name),
        "X-Content-Type-Options": "nosniff", "Cache-Control": "no-store",
      });
      await pipeline(stream, response);
      note("saved to the computer", size);
      return;
    }
    if (request.method === "PUT") {
      const size = Number(request.headers["content-length"] ?? Number.NaN);
      await store.add(owner, place, name, bodyOf(request), size);
      note("added from the computer", size);
    } else if (request.method === "DELETE") {
      await store.remove(owner, place, name);
      log(`file removed ${JSON.stringify(name)}: ${place} files of user ${owner.userId}`);
    } else if (request.method === "POST" && query.has("keep") && place === "temporary") {
      await store.keep(owner, name);
      log(`file kept ${JSON.stringify(name)}: user ${owner.userId}`);
    } else {
      throw new FileError("Unknown request.", 404);
    }
    return {};
  }

  /** `request.url` starts with FILES_PATH. */
  return async function handle(request: IncomingMessage, response: ServerResponse): Promise<void> {
    const id = randomUUID().slice(0, 8);
    try {
      // A browser names the origin on everything that changes something. A download by a link has none.
      const { origin } = request.headers;
      if (origin ? !origins.has(origin) : request.method !== "GET") throw new FileError("This page may not open files.", 403);
      const query = new URL(request.url ?? "/", "http://gateway").searchParams;
      const grant = await redeem(query.get("ticket") ?? "");
      // A ticket for a session holds the password of a host, and opens only that session.
      if (!grant || "target" in grant) throw new FileError("This request is too old. Try again.", 403);
      let data: unknown;
      if (!query.has("session")) data = await answer(request, response, query, grant.owner);
      else if (request.method === "POST") data = await transfer(query, grant.owner);
      else if (request.method === "GET") data = await terminal(query, grant.owner).run((client) => listFolder(client, query.get("path") ?? ""));
      else throw new FileError("Unknown request.", 404);
      if (data !== undefined) json(response, 200, { data });
    } catch (error) {
      // Not 502 for the host: a proxy in front, such as Cloudflare, puts its own page there, and the reason is lost.
      const status = error instanceof FileError ? error.status : error instanceof ScpError ? 422 : undefined;
      // Never the address of the request: the ticket is in it.
      log(`[${id}] ${request.method} files: ${(error as Error).message}`);
      // What still comes is read and dropped, so the browser gets the answer.
      request.resume();
      if (response.headersSent) response.destroy();
      else json(response, status ?? 500, { error: status ? (error as Error).message : "The files could not be opened." });
    }
  };
}
