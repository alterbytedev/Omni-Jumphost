/**
 * The files that people keep on the jump host: `<root>/<tenantId>/<userId>/Temporary` and `…/Persistent`.
 * The same folder is the drive of a remote desktop, so files appear and go without the gateway knowing.
 */
import { randomUUID } from "node:crypto";
import { createReadStream, createWriteStream, type ReadStream } from "node:fs";
import { lstat, mkdir, readdir, rename, rm } from "node:fs/promises";
import { join } from "node:path";
import { Transform, type Readable } from "node:stream";
import { pipeline } from "node:stream/promises";

export type Owner = { tenantId: string; userId: string };
export const PLACES = { temporary: "Temporary", persistent: "Persistent" } as const;
export type Place = keyof typeof PLACES;
export type StoredFile = { name: string; size: number; time: number };

const GB = 1024 ** 3;
export const LIMITS = { file: 2 * GB, place: 5 * GB };
export const TEMPORARY_MS = 24 * 60 * 60 * 1000;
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

const missing = (error: unknown): null => {
  if ((error as NodeJS.ErrnoException).code === "ENOENT") return null;
  throw error;
};
const stat = (path: string) => lstat(path).catch(missing);
const entries = async (folder: string): Promise<string[]> => (await readdir(folder).catch(missing)) ?? [];

/** Everything in a folder, also what a desktop put in a folder of its own. */
async function used(folder: string, skip: string): Promise<number> {
  let total = 0;
  for (const name of await entries(folder)) {
    if (name === skip || name.startsWith(PART)) continue;
    const found = await stat(join(folder, name));
    if (found?.isDirectory()) total += await used(join(folder, name), "");
    else total += found?.size ?? 0;
  }
  return total;
}

export function fileStore(root: string, limits = LIMITS) {
  /** Bytes that uploads on their way will take, by folder. */
  const coming = new Map<string, number>();

  async function ownerFolder({ tenantId, userId }: Owner): Promise<string> {
    if (![tenantId, userId].every((id) => /^[A-Za-z0-9_-]+$/.test(id))) throw new FileError("These files cannot be opened.", 403);
    const folder = join(root, tenantId, userId);
    for (const place of Object.values(PLACES)) await mkdir(join(folder, place), { recursive: true, mode: 0o700 });
    return folder;
  }
  const folderOf = async (owner: Owner, place: Place) => join(await ownerFolder(owner), PLACES[place]);

  /** The path of a file that is there. A link or a folder is not a file. */
  async function find(owner: Owner, place: Place, name: string) {
    const path = join(await folderOf(owner, place), checkName(name));
    const found = await stat(path);
    if (!found?.isFile()) throw new FileError("This file is not there any more.", 404);
    return { path, size: found.size };
  }

  /** Refuses a file that is too large, before anything of it is sent. Gives what reserves the room, and frees it. */
  async function reserve(folder: string, place: Place, name: string, size: number): Promise<() => void> {
    if (!Number.isSafeInteger(size) || size < 0) throw new FileError("The size of the file is missing.", 411);
    if (size > limits.file) throw new FileError(`A file can be ${limits.file / GB} GB at most.`, 413);
    const taken = await used(folder, name);
    if (taken + (coming.get(folder) ?? 0) + size > limits.place) {
      throw new FileError(`Your ${place} files are full (${limits.place / GB} GB).`, 413);
    }
    coming.set(folder, (coming.get(folder) ?? 0) + size);
    return () => { coming.set(folder, (coming.get(folder) ?? size) - size); };
  }

  return {
    ownerFolder,

    async list(owner: Owner, place: Place): Promise<StoredFile[]> {
      const folder = await folderOf(owner, place);
      const files: StoredFile[] = [];
      for (const name of await entries(folder)) {
        const found = name.startsWith(PART) ? null : await stat(join(folder, name));
        // ctime: when the file arrived here. A copy from Windows keeps the older mtime.
        if (found?.isFile()) files.push({ name, size: found.size, time: Math.round(found.ctimeMs) });
      }
      return files.sort((a, b) => a.name.localeCompare(b.name));
    },

    /** Writes a file of `size` bytes. A file of the same name is replaced, when the new one is whole. */
    async add(owner: Owner, place: Place, name: string, source: Readable, size: number): Promise<void> {
      const folder = await folderOf(owner, place);
      const release = await reserve(folder, place, checkName(name), size);
      const part = join(folder, `${PART}${randomUUID()}`);
      let arrived = 0;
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
      } finally {
        release();
        await rm(part, { force: true });
      }
    },

    async open(owner: Owner, place: Place, name: string): Promise<{ stream: ReadStream; size: number }> {
      const { path, size } = await find(owner, place, name);
      // Not more than what was just measured: a desktop may still be writing.
      return { size, stream: createReadStream(path, size ? { end: size - 1 } : {}) };
    },

    async remove(owner: Owner, place: Place, name: string): Promise<void> {
      await rm((await find(owner, place, name)).path);
    },

    /** Moves a temporary file to the persistent ones. */
    async keep(owner: Owner, name: string): Promise<void> {
      const { path, size } = await find(owner, "temporary", name);
      const folder = await folderOf(owner, "persistent");
      const release = await reserve(folder, "persistent", name, size);
      try {
        await rename(path, join(folder, name));
      } finally {
        release();
      }
    },

    /** Removes temporary files older than a day, and what never arrived whole. */
    async clean(now = Date.now()): Promise<void> {
      for (const tenant of await entries(root)) {
        for (const user of await entries(join(root, tenant))) {
          for (const [place, name] of Object.entries(PLACES)) {
            const folder = join(root, tenant, user, name);
            for (const file of await entries(folder)) {
              if (place !== "temporary" && !file.startsWith(PART)) continue;
              const found = await stat(join(folder, file));
              if (found && now - found.ctimeMs > TEMPORARY_MS) await rm(join(folder, file), { recursive: true, force: true });
            }
          }
        }
      }
    },
  };
}
export type FileStore = ReturnType<typeof fileStore>;
