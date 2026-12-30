/**
 * The files that people keep on the jump host: `<root>/<tenantId>/<userId>/Temporary` and `…/Persistent`.
 * The same folder is the drive of a remote desktop, so files appear and go without the gateway knowing.
 */
import { randomUUID } from "node:crypto";
import { createReadStream, createWriteStream, type ReadStream } from "node:fs";
import { lstat, mkdir, readdir, rename, rm, rmdir } from "node:fs/promises";
import { join } from "node:path";
import { Transform, type Readable } from "node:stream";
import { pipeline } from "node:stream/promises";

export type Owner = { tenantId: string; userId: string };
export const PLACES = { temporary: "Temporary", persistent: "Persistent" } as const;
export type Place = keyof typeof PLACES;
export type StoredFile = { name: string; size: number; time: number; isFolder: boolean };
/** One part of a folder. `path` is relative to the place, such as `logs/2026/a.txt`. */
export type Part = { path: string; isFolder: boolean; size: number };

const GB = 1024 ** 3;
export const LIMITS = { file: 2 * GB, place: 5 * GB };
export const TEMPORARY_MS = 24 * 60 * 60 * 1000;
/** A folder that is copied holds at most this, and is at most this deep. A link may lead back into itself. */
export const MOST_PARTS = 2000;
export const MOST_DEEP = 20;
/** A walk over all files is not repeated within this, so a folder of small files is not slow. */
const COUNTED_MS = 2000;
/** A file that is still on its way. */
const PART = ".jh-";

/** `status` is the HTTP status for the browser, and the message is for people. */
export class FileError extends Error {
  status: number;
  constructor(message: string, status = 400) {
    super(message);
    this.status = status;
  }
}

export function isPlace(value: unknown): value is Place {
  return value === "temporary" || value === "persistent";
}

/** A name of one file, which cannot lead anywhere else. */
export function checkName(name: string): string {
  // eslint-disable-next-line no-control-regex
  const isBad = !name || name === "." || name === ".." || /[/\\\u0000-\u001f\u007f]/.test(name) || name.startsWith(PART);
  if (isBad || Buffer.byteLength(name) > 255) throw new FileError("This name cannot be used.");
  return name;
}

/** A path below a place, each part a name of its own. Empty: the place itself. */
export function checkPath(path: string): string[] {
  if (!path) return [];
  const parts = path.split("/");
  if (parts.length > MOST_DEEP) throw new FileError("This folder is too deep.");
  return parts.map(checkName);
}

const missing = (error: unknown): null => {
  if ((error as NodeJS.ErrnoException).code === "ENOENT") return null;
  throw error;
};
const stat = (path: string) => lstat(path).catch(missing);
const entries = async (folder: string): Promise<string[]> => (await readdir(folder).catch(missing)) ?? [];

/** Everything in a folder, also what a desktop put in a folder of its own. */
async function used(folder: string): Promise<number> {
  let total = 0;
  for (const name of await entries(folder)) {
    if (name.startsWith(PART)) continue;
    const found = await stat(join(folder, name));
    if (found?.isDirectory()) total += await used(join(folder, name));
    else total += found?.size ?? 0;
  }
  return total;
}

/** Removes what is older than a day, and folders that are then empty. What never arrived whole goes too. */
async function sweep(folder: string, all: boolean, now: number): Promise<void> {
  for (const name of await entries(folder)) {
    const path = join(folder, name);
    const found = await stat(path);
    if (!found) continue;
    const isOld = now - found.ctimeMs > TEMPORARY_MS;
    if (found.isDirectory()) {
      await sweep(path, all, now);
      if (all && isOld) await rmdir(path).catch(() => {});
    } else if (isOld && (all || name.startsWith(PART))) {
      await rm(path, { force: true });
    }
  }
}

export function fileStore(root: string, limits = LIMITS) {
  /** Bytes that uploads on their way will take, by folder. */
  const coming = new Map<string, number>();
  const counted = new Map<string, { bytes: number; at: number }>();

  async function taken(folder: string): Promise<{ bytes: number; at: number }> {
    const known = counted.get(folder);
    if (known && Date.now() - known.at <= COUNTED_MS) return known;
    const bytes = await used(folder);
    // Another upload may have counted meanwhile, and added to it since.
    const other = counted.get(folder);
    if (other && other !== known) return other;
    const found = { bytes, at: Date.now() };
    counted.set(folder, found);
    return found;
  }

  async function ownerFolder({ tenantId, userId }: Owner): Promise<string> {
    if (![tenantId, userId].every((id) => /^[A-Za-z0-9_-]+$/.test(id))) throw new FileError("These files cannot be opened.", 403);
    const folder = join(root, tenantId, userId);
    for (const place of Object.values(PLACES)) await mkdir(join(folder, place), { recursive: true, mode: 0o700 });
    return folder;
  }
  const folderOf = async (owner: Owner, place: Place) => join(await ownerFolder(owner), PLACES[place]);

  /** The path of what `path` names below a place. Every folder on the way has to be one, not a link. */
  async function locate(owner: Owner, place: Place, path: string) {
    let at = await folderOf(owner, place);
    const parts = checkPath(path);
    for (const part of parts.slice(0, -1)) {
      at = join(at, part);
      if (!(await stat(at))?.isDirectory()) throw new FileError("This file is not there any more.", 404);
    }
    at = join(at, parts.at(-1) ?? "");
    const found = await stat(at);
    if (!found?.isFile() && !found?.isDirectory()) throw new FileError("This file is not there any more.", 404);
    return { path: at, size: found.size, isFolder: found.isDirectory() };
  }

  /** Makes the folders of `path`, one by one, so none of them can be a link. */
  async function makeFolders(base: string, parts: string[]): Promise<string> {
    let at = base;
    for (const part of parts) {
      at = join(at, part);
      await mkdir(at, { mode: 0o700 }).catch((error: NodeJS.ErrnoException) => { if (error.code !== "EEXIST") throw error; });
      if (!(await stat(at))?.isDirectory()) throw new FileError(`${part} is a file, not a folder.`);
    }
    return at;
  }

  /** Refuses a file that is too large, before anything of it is sent. Gives what reserves the room, and frees it. */
  async function reserve(folder: string, place: Place, size: number, replaced: number): Promise<(arrived: boolean) => void> {
    if (!Number.isSafeInteger(size) || size < 0) throw new FileError("The size of the file is missing.", 411);
    if (size > limits.file) throw new FileError(`A file can be ${limits.file / GB} GB at most.`, 413);
    const known = await taken(folder);
    if (known.bytes - replaced + (coming.get(folder) ?? 0) + size > limits.place) {
      throw new FileError(`Your ${place} files are full (${limits.place / GB} GB).`, 413);
    }
    coming.set(folder, (coming.get(folder) ?? 0) + size);
    return (arrived) => {
      coming.set(folder, (coming.get(folder) ?? size) - size);
      // The count of now, which may be a newer one than at the start.
      const now = counted.get(folder);
      if (arrived && now) now.bytes += size - replaced;
    };
  }

  return {
    ownerFolder,

    async list(owner: Owner, place: Place, folder = ""): Promise<StoredFile[]> {
      const found = await locate(owner, place, folder);
      if (!found.isFolder) throw new FileError("This is not a folder.");
      const files: StoredFile[] = [];
      for (const name of await entries(found.path)) {
        const one = name.startsWith(PART) ? null : await stat(join(found.path, name));
        // ctime: when the file arrived here. A copy from Windows keeps the older mtime.
        if (one?.isFile() || one?.isDirectory()) files.push({ name, size: one.size, time: Math.round(one.ctimeMs), isFolder: one.isDirectory() });
      }
      return files.sort((a, b) => Number(b.isFolder) - Number(a.isFolder) || a.name.localeCompare(b.name));
    },

    /** A file, or a folder with all that is in it, a folder before its parts. */
    async tree(owner: Owner, place: Place, path: string): Promise<Part[]> {
      if (!path) throw new FileError("Choose a file or a folder.");
      const top = await locate(owner, place, path);
      const parts: Part[] = [{ path, isFolder: top.isFolder, size: top.size }];
      for (let next = 0; next < parts.length; next++) {
        const { path: folder, isFolder } = parts[next]!;
        if (!isFolder) continue;
        for (const found of await this.list(owner, place, folder)) {
          parts.push({ path: `${folder}/${found.name}`, isFolder: found.isFolder, size: found.size });
        }
        if (parts.length > MOST_PARTS) throw new FileError(`A folder with more than ${MOST_PARTS} files cannot be copied at once.`, 413);
      }
      return parts;
    },

    async makeFolder(owner: Owner, place: Place, path: string): Promise<void> {
      await makeFolders(await folderOf(owner, place), checkPath(path));
    },

    /** Writes a file of `size` bytes. A file of the same name is replaced, when the new one is whole. */
    async add(owner: Owner, place: Place, path: string, source: Readable, size: number): Promise<void> {
      const base = await folderOf(owner, place);
      const parts = checkPath(path);
      const name = checkName(parts.pop() ?? "");
      const folder = await makeFolders(base, parts);
      const before = await stat(join(folder, name));
      const release = await reserve(base, place, size, before?.isFile() ? before.size : 0);
      const part = join(folder, `${PART}${randomUUID()}`);
      let arrived = 0;
      let isWhole = false;
      const count = new Transform({
        transform(chunk: Buffer, _encoding, done) {
          arrived += chunk.length;
          if (arrived > size) done(new FileError("The file is larger than it said."));
          else done(null, chunk);
        },
      });
      try {
        await pipeline(source, count, createWriteStream(part, { flags: "wx", mode: 0o600 }));
        if (arrived !== size) throw new FileError("The file did not arrive whole.");
        await rename(part, join(folder, name));
        isWhole = true;
      } finally {
        release(isWhole);
        await rm(part, { force: true });
      }
    },

    async open(owner: Owner, place: Place, path: string): Promise<{ stream: ReadStream; size: number }> {
      const found = await locate(owner, place, path);
      if (found.isFolder) throw new FileError("This is a folder.");
      // Not more than what was just measured: a desktop may still be writing.
      return { size: found.size, stream: createReadStream(found.path, found.size ? { end: found.size - 1 } : {}) };
    },

    /** A file, or a folder with all that is in it. */
    async remove(owner: Owner, place: Place, path: string): Promise<void> {
      if (!path) throw new FileError("Choose a file or a folder.");
      const found = await locate(owner, place, path);
      await rm(found.path, { recursive: true, force: true });
      counted.delete(await folderOf(owner, place));
    },

    /** Moves a temporary file or folder to the persistent ones, into their top folder. */
    async keep(owner: Owner, path: string): Promise<void> {
      if (!path) throw new FileError("Choose a file or a folder.");
      const found = await locate(owner, "temporary", path);
      const base = await folderOf(owner, "persistent");
      const name = path.split("/").at(-1)!;
      const before = await stat(join(base, name));
      if (before?.isDirectory() || (before && found.isFolder)) throw new FileError(`${name} is in your persistent files already.`);
      const size = found.isFolder ? await used(found.path) : found.size;
      // A folder is many files: only the room of the place counts for it.
      if (found.isFolder && (await taken(base)).bytes + size > limits.place) throw new FileError(`Your persistent files are full (${limits.place / GB} GB).`, 413);
      const release = found.isFolder ? () => {} : await reserve(base, "persistent", size, before?.size ?? 0);
      let isMoved = false;
      try {
        await rename(found.path, join(base, name));
        isMoved = true;
      } finally {
        release(isMoved);
        counted.delete(base);
        counted.delete(await folderOf(owner, "temporary"));
      }
    },

    /** Removes temporary files older than a day, and what never arrived whole. */
    async clean(now = Date.now()): Promise<void> {
      for (const tenant of await entries(root)) {
        for (const user of await entries(join(root, tenant))) {
          for (const [place, name] of Object.entries(PLACES)) {
            await sweep(join(root, tenant, user, name), place === "temporary", now);
          }
        }
      }
      counted.clear();
    },
  };
}
export type FileStore = ReturnType<typeof fileStore>;
