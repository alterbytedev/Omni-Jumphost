/**
 * SCP over one `exec` channel of a signed-in SSH connection, because old devices and network gear have it where they
 * have no SFTP. One file at a time, no folders.
 * https://web.archive.org/web/2023/https://blogs.oracle.com/linux/post/how-the-scp-protocol-works
 */
import type { Client, ClientChannel } from "ssh2";
import type { Readable } from "node:stream";

/** No byte in either direction for this long: the copy hangs. */
const IDLE_MS = 60_000;

/** The reason of the host, or ours, to show to a person. */
export class ScpError extends Error {}
/** The host gave no channel. Another connection may get one. */
export class NoChannelError extends Error {}

/**
 * A path for the command line of the host. A plain one is left as it is: the SCP server of a network device takes
 * quotes as part of the name.
 */
export function shellPath(path: string): string {
  if (/[\u0000-\u001f\u007f]/.test(path)) throw new ScpError("This path cannot be used.");
  const safe = path.startsWith("-") ? `./${path}` : path || ".";
  return /^[A-Za-z0-9._/:~@+-]+$/.test(safe) ? safe : `'${safe.replaceAll("'", `'\\''`)}'`;
}

/** Reads what the host says, a line or a number of bytes at a time. */
class Replies {
  #chunks: AsyncIterator<Buffer>;
  #buffer: Buffer = Buffer.alloc(0);
  #said = "";
  #seen: () => void;

  constructor(channel: ClientChannel, seen: () => void) {
    this.#chunks = (channel as AsyncIterable<Buffer>)[Symbol.asyncIterator]();
    this.#seen = seen;
    // Unread, it would stall the channel. It says why there is no SCP.
    channel.stderr.on("data", (data: Buffer) => { if (this.#said.length < 500) this.#said += data.toString(); });
  }

  /** Why the copy was stopped from here. */
  stopped = "";

  closed(): ScpError {
    if (this.stopped) return new ScpError(this.stopped);
    return new ScpError(this.#said.trim().split("\n")[0] || "The host ended the copy. Does it allow SCP?");
  }

  async #more(): Promise<void> {
    // A channel that was destroyed makes this fail: the reason is ours.
    const next = await this.#chunks.next().catch(() => { throw this.closed(); });
    if (next.done) throw this.closed();
    this.#seen();
    this.#buffer = Buffer.concat([this.#buffer, next.value]);
  }

  /** Up to `most` bytes, at least one. */
  async take(most: number): Promise<Buffer> {
    while (!this.#buffer.length) await this.#more();
    const part = this.#buffer.subarray(0, most);
    this.#buffer = this.#buffer.subarray(part.length);
    return part;
  }

  async line(): Promise<string> {
    let end = this.#buffer.indexOf(10);
    while (end === -1) {
      if (this.#buffer.length > 4096) throw new ScpError("The host sent no SCP.");
      await this.#more();
      end = this.#buffer.indexOf(10);
    }
    const line = this.#buffer.toString("utf8", 0, end);
    this.#buffer = this.#buffer.subarray(end + 1);
    return line;
  }

  /** 0 is yes. 1 and 2 come with the reason. */
  async ok(): Promise<void> {
    const [code] = await this.take(1);
    if (code !== 0) throw new ScpError((code === 1 || code === 2 ? await this.line() : "") || "The host refused the file.");
  }
}

type Copy<T> = (channel: ClientChannel, replies: Replies, seen: () => void) => Promise<T>;

async function copy<T>(client: Client, command: string, run: Copy<T>): Promise<T> {
  const channel = await new Promise<ClientChannel>((done, fail) => {
    try {
      client.exec(command, (error, opened) => (error ? fail(new NoChannelError(error.message)) : done(opened)));
    } catch (error) {
      fail(new NoChannelError((error as Error).message));
    }
  });
  channel.on("error", () => {});
  let timer: NodeJS.Timeout | undefined;
  const seen = (): void => {
    clearTimeout(timer);
    timer = setTimeout(() => {
      replies.stopped = "The host stopped answering.";
      channel.destroy();
    }, IDLE_MS);
  };
  const replies = new Replies(channel, seen);
  seen();
  try {
    return await run(channel, replies, seen);
  } finally {
    clearTimeout(timer);
    channel.close();
  }
}

/** What goes to the host: a file, or a folder and what is in it up to its `end`. */
export type Item =
  | { kind: "file"; name: string; size: number; open: () => Promise<Readable> }
  | { kind: "folder"; name: string }
  | { kind: "end" };

/** Copies to `path`, or into it when it is a folder. Empty: the home folder. */
export function send(client: Client, path: string, items: readonly Item[]): Promise<void> {
  const recursive = items.some((item) => item.kind === "folder") ? "-r " : "";
  return copy(client, `scp ${recursive}-t ${shellPath(path)}`, async (channel, replies, seen) => {
    await replies.ok();
    const gone = new Promise<never>((_done, fail) => channel.once("close", () => fail(replies.closed())));
    gone.catch(() => {});
    for (const item of items) {
      if (item.kind !== "file") {
        channel.write(item.kind === "folder" ? `D0755 0 ${item.name}\n` : "E\n");
        await replies.ok();
        continue;
      }
      // Opened before the host hears of the file, so a file that went away stops the copy cleanly.
      const source = await item.open();
      try {
        channel.write(`C0644 ${item.size} ${item.name}\n`);
        await replies.ok();
        for await (const chunk of source) {
          seen();
          if (channel.destroyed) throw replies.closed();
          if (!channel.write(chunk)) await Promise.race([new Promise<void>((done) => channel.once("drain", () => done())), gone]);
        }
        channel.write("\0");
        await replies.ok();
      } finally {
        source.destroy();
      }
    }
  });
}

/** Where what comes from the host goes. A path is relative: the folder that was asked for, and what is in it. */
export type Sink = {
  folder: (path: string) => Promise<void>;
  /** Must read all of `content`. */
  file: (path: string, size: number, content: AsyncIterable<Buffer>) => Promise<void>;
};

/** More than this in one folder is not copied. A link on the host may lead back into itself. */
const MOST_ITEMS = 2000;
const MOST_DEEP = 20;

/**
 * Reads the file or folder at `path`, and calls it `top`. The names inside a folder are the host's: `check` has to
 * refuse one that leads elsewhere.
 */
export function fetch(client: Client, path: string, top: string, check: (name: string) => string, sink: Sink): Promise<void> {
  return copy(client, `scp -r -f ${shellPath(path)}`, async (channel, replies) => {
    const folders: string[] = [];
    let items = 0;
    channel.write("\0");
    while (items === 0 || folders.length > 0) {
      const line = await replies.line();
      // A reason of the host starts with the byte 1 or 2.
      if (line.startsWith("\u0001") || line.startsWith("\u0002")) throw new ScpError(line.slice(1));
      if (line === "E" && folders.length > 0) {
        folders.pop();
        channel.write("\0");
        continue;
      }
      const [, kind, size = "", name = ""] = /^([CD])[0-7]{4} (\d{1,15}) (.+)$/.exec(line) ?? [];
      // Times are not asked for, and a second file at the top is not what was asked.
      if (!kind || (items > 0 && folders.length === 0)) throw new ScpError("The host sent something that was not asked for.");
      if (++items > MOST_ITEMS) throw new ScpError(`A folder with more than ${MOST_ITEMS} files cannot be copied at once.`);
      const to = folders.length === 0 ? top : `${folders.at(-1)}/${check(name)}`;
      channel.write("\0");
      if (kind === "D") {
        if (folders.length >= MOST_DEEP) throw new ScpError("This folder is too deep.");
        await sink.folder(to);
        folders.push(to);
        continue;
      }
      let left = Number(size);
      await sink.file(to, left, (async function* () {
        while (left > 0) {
          const part = await replies.take(left);
          left -= part.length;
          yield part;
        }
        // The host says whether it could read all of it, before the file counts as whole.
        await replies.ok();
        channel.write("\0");
      })());
    }
  });
}
