/**
 * The name, size and direction of each file of a remote desktop, read from the instructions that pass the gateway.
 * A file goes by `file` (both ways), `put` (up) and `body` (the answer to `get`, down), then `blob`s and `end`.
 * https://guacamole.apache.org/doc/gug/protocol-reference.html
 */
type File = { name: string; bytes: number };

/** A listing of a folder comes as a `body` too, and is not a file. */
const LISTING = "application/vnd.glyptodon.guacamole.stream-index+json";

export function watchTransfers(log: (text: string) => void) {
  // The browser and guacd number their streams each by themselves.
  const up = new Map<string, File>();
  const down = new Map<string, File>();

  const end = (files: Map<string, File>, stream: string, how = "") => {
    const file = files.get(stream);
    if (!file) return;
    files.delete(stream);
    // The name is quoted: it may hold a line break.
    log(`file ${files === up ? "upload" : "download"} ${JSON.stringify(file.name)}: ${file.bytes} bytes${how}`);
  };
  const count = (files: Map<string, File>, [stream = "", data = ""]: string[]) => {
    const file = files.get(stream);
    if (file) file.bytes += Buffer.byteLength(data, "base64");
  };
  /** An answer that is not 0 ends the stream that the other side sends. */
  const answer = (files: Map<string, File>, [stream = "", , status = "0"]: string[]) => {
    if (status !== "0") end(files, stream, `, stopped with status ${status}`);
  };

  return {
    fromBrowser(opcode: string, args: string[]) {
      if (opcode === "file") up.set(args[0] ?? "", { name: args[2] ?? "", bytes: 0 });
      else if (opcode === "put") up.set(args[1] ?? "", { name: args[3] ?? "", bytes: 0 });
      else if (opcode === "blob") count(up, args);
      else if (opcode === "end") end(up, args[0] ?? "");
      else if (opcode === "ack") answer(down, args);
    },
    fromGuacd(opcode: string, args: string[]) {
      if (opcode === "file") down.set(args[0] ?? "", { name: args[2] ?? "", bytes: 0 });
      else if (opcode === "body" && args[2] !== LISTING) down.set(args[1] ?? "", { name: args[3] ?? "", bytes: 0 });
      else if (opcode === "blob") count(down, args);
      else if (opcode === "end") end(down, args[0] ?? "");
      else if (opcode === "ack") answer(up, args);
    },
    /** The session is over: what was on its way did not arrive whole. */
    close() {
      for (const files of [up, down]) for (const stream of [...files.keys()]) end(files, stream, ", not finished");
    },
  };
}
