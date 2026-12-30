/**
 * The requests for the files on the jump host, under /gateway/files. Each one has a ticket of its own, and the owner
 * of the files comes only from that ticket. Nothing here names a folder of the request.
 */
import { randomUUID } from "node:crypto";
import type { IncomingMessage, ServerResponse } from "node:http";
import { PassThrough, Readable } from "node:stream";
import { pipeline } from "node:stream/promises";
import { checkName, checkPath, FileError, isPlace, type FileStore, type Owner, type Part, type Place } from "./files.ts";
import type { HostSession } from "./host-files.ts";
import { ScpError, type Item } from "./scp.ts";
import type { Grant } from "./session.ts";
import { MOST_ZIP_BYTES, zip } from "./zip.ts";

export const FILES_PATH = "/gateway/files";

export type FileApiOptions = {
  store: FileStore;
  redeem: (ticket: string) => Promise<Grant | undefined>;
  origins: ReadonlySet<string>;
  /** The open sessions, over which files are copied to and from their hosts. */
  sessions: ReadonlyMap<string, HostSession>;
  log: (text: string) => void;
  /** The hosts with an always-on session of a person. */
  kept?: (owner: Owner) => string[];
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

/** The parts of a folder as SCP sends them: each folder is closed after its last part. */
function items(parts: Part[], open: (path: string) => Promise<Readable>): Item[] {
  const found: Item[] = [];
  const within = (folder: string) => parts.filter(({ path }) => path.startsWith(`${folder}/`) && !path.slice(folder.length + 1).includes("/"));
  const add = ({ path, isFolder, size }: Part): void => {
    const name = path.split("/").at(-1)!;
    if (!isFolder) return void found.push({ kind: "file", name, size, open: () => open(path) });
    found.push({ kind: "folder", name });
    within(path).forEach(add);
    found.push({ kind: "end" });
  };
  if (parts[0]) add(parts[0]);
  return found;
}

export function fileApi({ store, redeem, origins, sessions, log, kept = () => [] }: FileApiOptions) {
  /** The open session of the same person. */
  function hostSession(query: URLSearchParams, owner: Owner): HostSession {
    const session = sessions.get(query.get("session") ?? "");
    if (session?.owner.userId !== owner.userId || session.owner.tenantId !== owner.tenantId) {
      throw new FileError("This session is not open.", 404);
    }
    return session;
  }

  /** Copies between the store and the host of a session. */
  async function transfer(query: URLSearchParams, owner: Owner): Promise<{ name: string }> {
    const session = hostSession(query, owner);
    const path = query.get("path") ?? "";
    const place = query.get("place");
    if (!isPlace(place)) throw new FileError("Unknown request.", 404);
    const note = (what: string, name: string, bytes: number) =>
      log(`file ${what} ${JSON.stringify(name)}: ${bytes} bytes, ${session.host}, user ${owner.userId}`);
    let bytes = 0;

    if (query.has("fetch")) {
      const name = checkName(path.replace(/[\\/]+$/, "").split(/[\\/:]/).pop() ?? "");
      // Into the folder of the jump host that is on show.
      const top = [...checkPath(query.get("dir") ?? ""), name].join("/");
      await session.fetch(path, top, {
        folder: (to) => store.makeFolder(owner, place, to),
        file: async (to, size, content) => {
          await store.add(owner, place, to, Readable.from(content), size);
          bytes += size;
        },
      });
      note("fetched from the host", name, bytes);
      return { name };
    }
    const wanted = query.get("name") ?? "";
    if (!query.has("send")) throw new FileError("Unknown request.", 404);
    const parts = await store.tree(owner, place, wanted);
    await session.send(path, items(parts, async (one) => (await store.open(owner, place, one)).stream));
    const name = wanted.split("/").at(-1)!;
    note("sent to the host", name, parts.reduce((sum, part) => sum + (part.isFolder ? 0 : part.size), 0));
    return { name };
  }

  /** A folder reaches the computer as a zip, with the folder itself inside it. */
  async function saveFolder(response: ServerResponse, owner: Owner, place: Place, parts: Part[], name: string): Promise<number> {
    const skip = parts[0]!.path.length - name.length;
    const files = parts.filter((part) => !part.isFolder);
    const bytes = files.reduce((sum, part) => sum + part.size, 0);
    if (bytes > MOST_ZIP_BYTES) throw new FileError("This folder is too large to save at once. Save its files or folders apart.", 413);
    response.writeHead(200, {
      "Content-Type": "application/zip", "Content-Disposition": attachment(`${name}.zip`),
      "X-Content-Type-Options": "nosniff", "Cache-Control": "no-store",
    });
    await pipeline(Readable.from(zip(files.map(({ path, size }) => ({
      name: path.slice(skip), size, open: async () => (await store.open(owner, place, path)).stream,
    })))), response);
    return bytes;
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
      return { files: await store.list(owner, place, query.get("dir") ?? "") };
    }
    if (!checkPath(name).length) throw new FileError("This name cannot be used.");
    if (request.method === "GET") {
      const parts = await store.tree(owner, place, name);
      if (parts[0]!.isFolder) {
        note("saved to the computer", await saveFolder(response, owner, place, parts, name.split("/").at(-1)!));
        return;
      }
      const { stream, size } = await store.open(owner, place, name);
      response.writeHead(200, {
        "Content-Type": "application/octet-stream", "Content-Length": size, "Content-Disposition": attachment(name.split("/").at(-1)!),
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
      if (query.has("kept") && request.method === "GET") data = { hosts: kept(grant.owner) };
      else if (!query.has("session")) data = await answer(request, response, query, grant.owner);
      else if (request.method === "POST") data = await transfer(query, grant.owner);
      else if (request.method === "GET") data = await hostSession(query, grant.owner).list(query.get("path") ?? "");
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
