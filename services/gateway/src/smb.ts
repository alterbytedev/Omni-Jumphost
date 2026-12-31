/**
 * The shared folders of a Windows host, over SMB with `smbclient`, with the login of the desktop. A path is
 * `/<share>/<folder>/…`, and `/` lists the shares. `C:\Users` is read as `/C$/Users`.
 */
import { spawn } from "node:child_process";
import type { Readable } from "node:stream";
import { fileURLToPath } from "node:url";
import type { Entry, Listing } from "./browse.ts";
import { checkName, MOST_DEEP, MOST_PARTS } from "./files.ts";
import { ScpError, type Item, type Sink } from "./scp.ts";

const CONFIG = fileURLToPath(new URL("../smb.conf", import.meta.url));
/** Seconds that one request to the host may take. */
const TIMEOUT = "60";

export type SmbLogin = { address: string; username: string; password: string };

const REASONS: [RegExp, string][] = [
  [/LOGON_FAILURE|ACCOUNT_|PASSWORD_/, "Windows did not accept the username or password for file sharing."],
  [/ACCESS_DENIED/, "Windows does not let this account open this. A local administrator needs a domain account, or remote UAC off, for C$."],
  [/BAD_NETWORK_NAME/, "This share does not exist, or the account may not open it."],
  [/OBJECT_NAME_NOT_FOUND|OBJECT_PATH_NOT_FOUND|NO_SUCH_FILE/, "No such file or folder on the host."],
  [/CONNECTION_REFUSED|HOST_UNREACHABLE|NETWORK_UNREACHABLE|IO_TIMEOUT|CONNECTION_RESET/, "The host does not answer on port 445, file sharing. A firewall may block it, or sharing is off."],
];

function reason(output: string): ScpError {
  const status = /NT_STATUS_\w+/.exec(output)?.[0];
  return new ScpError(REASONS.find(([pattern]) => pattern.test(status ?? ""))?.[1] ?? `Windows refused it (${status ?? "no reason given"}).`);
}

/**
 * The share and the parts below it. Every part goes into a command of smbclient, which splits commands at `;` also
 * inside quotes, and runs a shell after `!`. So a `;` or a quote is refused, and nothing else reaches that command.
 */
export function parsePath(path: string): string[] {
  const parts = path.split(/[\\/]+/).filter(Boolean).map((part, at) => (at === 0 && /^[A-Za-z]:$/.test(part) ? `${part[0]!.toUpperCase()}$` : part));
  for (const part of parts) {
    if (part === "." || part === ".." || /[;"<>|*?:\u0000-\u001f\u007f]/.test(part)) throw new ScpError(`This name cannot be used over file sharing: ${part}`);
  }
  return parts;
}

const inShare = (parts: string[]): string => `"\\${parts.join("\\")}"`;

type Run = { output?: (chunk: Buffer) => boolean | void; input?: Readable };

/** One run of smbclient. The password goes in the environment, never on the command line. */
function smbclient(login: SmbLogin, words: string[], { input }: Run = {}) {
  const [, domain, username = login.username] = /^([^\\]+)\\(.+)$/.exec(login.username) ?? [];
  const child = spawn("smbclient", [`--configfile=${CONFIG}`, "-p", "445", "-t", TIMEOUT, "-U", username, ...(domain ? ["-W", domain] : []), ...words], {
    env: { PATH: process.env.PATH, PASSWD: login.password },
    stdio: [input ? "pipe" : "ignore", "pipe", "ignore"],
  });
  if (input && child.stdin) {
    // A program that stopped takes no more, and its exit says why.
    child.stdin.on("error", () => {});
    input.on("error", () => child.kill());
    input.pipe(child.stdin);
  }
  const exit = new Promise<number>((done, fail) => {
    child.on("error", () => fail(new ScpError("File sharing is not installed in the gateway.")));
    child.on("close", (code) => done(code ?? 1));
  });
  exit.catch(() => {});
  return { child, exit };
}

/** A command whose answer is text. smbclient ends with 0 after some failures, so the text counts too. */
async function ask(login: SmbLogin, words: string[], run: Run = {}, allowed?: RegExp): Promise<string> {
  const { child, exit } = smbclient(login, words, run);
  const chunks: Buffer[] = [];
  child.stdout!.on("data", (chunk: Buffer) => chunks.push(chunk));
  const code = await exit;
  const output = Buffer.concat(chunks).toString();
  const failed = /^.*NT_STATUS_\w+.*$/m.exec(output)?.[0];
  if ((code !== 0 || failed) && !(failed && allowed?.test(failed))) throw reason(failed ?? output);
  return output;
}

const LINE = /^ {2}(.*?) +([A-Za-z]*) +(\d+) {2}[A-Z][a-z]{2} ([A-Z][a-z]{2}) +(\d+) (\d\d:\d\d:\d\d) (\d{4})$/;

export function parseListing(output: string): Entry[] {
  return output.split("\n").flatMap((line) => {
    const [, name, attributes = "", size, month, day, time, year] = LINE.exec(line) ?? [];
    if (!name || name === "." || name === "..") return [];
    const changed = Date.parse(`${day} ${month} ${year} ${time} UTC`);
    return [{ name, size: Number(size), time: Number.isNaN(changed) ? 0 : changed, isFolder: attributes.includes("D") }];
  });
}

export function smbFiles(login: SmbLogin) {
  /** After a refused password no more tries: each one counts towards the lock of the account. */
  let isRefused: ScpError | undefined;
  async function command(share: string, text: string, run?: Run, allowed?: RegExp): Promise<string> {
    if (isRefused) throw isRefused;
    try {
      return await ask(login, [`//${login.address}/${share}`, "-c", text], run, allowed);
    } catch (error) {
      if (/username or password/.test((error as Error).message)) isRefused = error as ScpError;
      throw error;
    }
  }

  const entries = async ([share, ...parts]: string[]) => parseListing(await command(share!, `ls ${inShare([...parts, "*"])}`));

  async function shares(): Promise<Entry[]> {
    if (isRefused) throw isRefused;
    const output = await ask(login, ["-g", "-L", `//${login.address}`]);
    return output.split("\n").flatMap((line) => {
      const [type, name] = line.split("|");
      return type === "Disk" && name ? [{ name, size: 0, time: 0, isFolder: true }] : [];
    });
  }

  async function list(path: string): Promise<Listing> {
    const parts = parsePath(path);
    const found = parts.length ? await entries(parts) : await shares();
    found.sort((a, b) => Number(b.isFolder) - Number(a.isFolder) || a.name.localeCompare(b.name));
    return { path: `/${parts.join("/")}`, entries: found.slice(0, MOST_PARTS), isCut: found.length > MOST_PARTS };
  }

  async function get([share, ...parts]: string[], size: number, to: string, sink: Sink): Promise<void> {
    const { child, exit } = smbclient(login, [`//${login.address}/${share}`, "-c", `get ${inShare(parts)} -`]);
    let start = "";
    try {
      await sink.file(to, size, (async function* () {
        for await (const chunk of child.stdout as AsyncIterable<Buffer>) {
          if (start.length < 500) start += chunk.toString("utf8", 0, 500);
          yield chunk;
        }
        // Before the file counts as whole.
        if ((await exit) !== 0) throw reason(start);
      })());
    } finally {
      child.kill();
    }
  }

  async function fetch(path: string, top: string, sink: Sink): Promise<void> {
    const parts = parsePath(path);
    if (!parts.length) throw new ScpError("Choose a share or something in it.");
    let count = 0;
    const take = async (from: string[], to: string, isFolder: boolean, size: number, deep: number): Promise<void> => {
      if (++count > MOST_PARTS) throw new ScpError(`A folder with more than ${MOST_PARTS} files cannot be copied at once.`);
      if (!isFolder) return get(from, size, to, sink);
      if (deep > MOST_DEEP) throw new ScpError("This folder is too deep.");
      await sink.folder(to);
      for (const entry of await entries(from)) {
        parsePath(entry.name);
        await take([...from, entry.name], `${to}/${checkName(entry.name)}`, entry.isFolder, entry.size, deep + 1);
      }
    };
    if (parts.length === 1) return take(parts, top, true, 0, 1);
    const [share, ...inside] = parts;
    const [found] = parseListing(await command(share!, `ls ${inShare(inside)}`));
    if (!found) throw new ScpError("No such file or folder on the host.");
    await take(parts, top, found.isFolder, found.size, 1);
  }

  async function send(path: string, items: readonly Item[]): Promise<void> {
    const parts = parsePath(path);
    const [share] = parts;
    if (!share) throw new ScpError("Open a share first, such as C$.");
    const at = parts.slice(1);
    for (const item of items) {
      if (item.kind === "end") {
        at.pop();
        continue;
      }
      const [name] = parsePath(item.name);
      if (item.kind === "folder") {
        at.push(name!);
        await command(share, `mkdir ${inShare(at)}`, {}, /OBJECT_NAME_COLLISION/);
        continue;
      }
      const source = await item.open();
      try {
        await command(share, `put - ${inShare([...at, name!])}`, { input: source });
      } finally {
        source.destroy();
      }
    }
  }

  async function size(path: string): Promise<number> {
    const [share, ...inside] = parsePath(path);
    const [found] = parseListing(await command(share!, `ls ${inShare(inside)}`));
    if (!found) throw new ScpError("No such file or folder on the host.");
    return found.size;
  }

  /** A file that is not there is removed. */
  async function remove(path: string): Promise<void> {
    const [share, ...inside] = parsePath(path);
    await command(share!, `del ${inShare(inside)}`, {}, /OBJECT_NAME_NOT_FOUND|OBJECT_PATH_NOT_FOUND|NO_SUCH_FILE/);
  }

  return { list, fetch, send, size, remove };
}
