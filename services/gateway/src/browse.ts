/**
 * The folders of a host, to pick files in. SCP cannot list them, so this asks SFTP, which most servers have. Only
 * names are read: the files themselves are copied by SCP.
 */
import type { Client, SFTPWrapper } from "ssh2";
import { NoChannelError, ScpError } from "./scp.ts";

export type Entry = { name: string; size: number; time: number; isFolder: boolean };
export type Listing = { path: string; entries: Entry[]; isCut: boolean };

/** A folder with more is cut off: the page could not show it. */
const MOST = 2000;
const TIMEOUT_MS = 20_000;
const NO_LIST = "This host cannot list its folders. Type the path of the file.";
const TYPE = 0o170000;
const FOLDER = 0o040000;
const LINK = 0o120000;

const call = <T>(run: (done: (error: Error | null | undefined, result: T) => void) => void): Promise<T> =>
  new Promise((done, fail) => run((error, result) => (error ? fail(error) : done(result))));

function open(client: Client): Promise<SFTPWrapper> {
  return new Promise((done, fail) => {
    const refuse = (message: string) => fail(/channel open failure/i.test(message) ? new NoChannelError(message) : new ScpError(NO_LIST));
    try {
      client.sftp((error, sftp) => (error ? refuse(error.message) : done(sftp)));
    } catch (error) {
      refuse((error as Error).message);
    }
  });
}

async function read(sftp: SFTPWrapper, wanted: string): Promise<Listing> {
  // Also turns "" and "." into the home folder, and takes `..` out.
  const path = await call<string>((done) => sftp.realpath(wanted || ".", done));
  const found = await call<{ filename: string; attrs: { mode: number; size: number; mtime: number } }[]>((done) => sftp.readdir(path, done));
  const shown = found.filter(({ filename }) => filename !== "." && filename !== "..");
  const entries = await Promise.all(shown.slice(0, MOST).map(async ({ filename, attrs }): Promise<Entry> => {
    let isFolder = (attrs.mode & TYPE) === FOLDER;
    // A link to a folder is one to open. A link that leads nowhere stays a file.
    if ((attrs.mode & TYPE) === LINK) {
      const target = await call<{ mode: number }>((done) => sftp.stat(`${path}/${filename}`, done)).catch(() => undefined);
      isFolder = ((target?.mode ?? 0) & TYPE) === FOLDER;
    }
    return { name: filename, size: attrs.size, time: attrs.mtime * 1000, isFolder };
  }));
  entries.sort((a, b) => Number(b.isFolder) - Number(a.isFolder) || a.name.localeCompare(b.name));
  return { path, entries, isCut: shown.length > MOST };
}

export async function listFolder(client: Client, wanted: string): Promise<Listing> {
  if (/[\u0000-\u001f\u007f]/.test(wanted)) throw new ScpError("This path cannot be used.");
  const sftp = await open(client);
  let timer: NodeJS.Timeout | undefined;
  try {
    return await Promise.race([
      read(sftp, wanted),
      new Promise<never>((_done, fail) => { timer = setTimeout(() => fail(new ScpError("The host stopped answering.")), TIMEOUT_MS); }),
    ]);
  } catch (error) {
    // The reason of the host, such as "Permission denied" or "No such file".
    throw error instanceof ScpError ? error : new ScpError(`${wanted || "The home folder"}: ${(error as Error).message}`);
  } finally {
    clearTimeout(timer);
    sftp.end();
  }
}
