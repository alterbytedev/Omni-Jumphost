/**
 * A zip without compression, so a folder reaches a computer as one file. Written as it is read, never kept whole.
 * https://pkware.cachefly.net/webdocs/casestudies/APPNOTE.TXT
 */
import { crc32 } from "node:zlib";
import type { Readable } from "node:stream";

/** Without ZIP64, sizes and places are 32 bits. */
export const MOST_ZIP_BYTES = 0xf0000000;

export type ZipEntry = { name: string; size: number; open: () => Promise<Readable> };

/** Flag 11: names are UTF-8. Date: 1 January 1980, the first that zip knows. */
function header(signature: number, name: Buffer, crc: number, size: number, offset?: number): Buffer {
  const isCentral = offset !== undefined;
  const fields = Buffer.alloc(isCentral ? 46 : 30);
  let at = fields.writeUInt32LE(signature, 0);
  if (isCentral) at = fields.writeUInt16LE(20, at);
  at = fields.writeUInt16LE(20, at);
  at = fields.writeUInt16LE(0x0800, at);
  at = fields.writeUInt16LE(0, at);
  at = fields.writeUInt32LE(0x00210000, at);
  at = fields.writeUInt32LE(crc, at);
  at = fields.writeUInt32LE(size, at);
  at = fields.writeUInt32LE(size, at);
  fields.writeUInt16LE(name.length, at);
  if (isCentral) fields.writeUInt32LE(offset, 42);
  return Buffer.concat([fields, name]);
}

/** Each file is read twice: its checksum stands before it. A file that changes in between stops the zip. */
export async function* zip(entries: readonly ZipEntry[]): AsyncGenerator<Buffer> {
  const central: Buffer[] = [];
  let offset = 0;
  for (const { name, size, open } of entries) {
    const encoded = Buffer.from(name);
    let crc = 0;
    for await (const chunk of await open()) crc = crc32(chunk as Buffer, crc);
    const local = header(0x04034b50, encoded, crc, size);
    central.push(header(0x02014b50, encoded, crc, size, offset));
    yield local;
    let again = 0;
    for await (const chunk of await open()) {
      again = crc32(chunk as Buffer, again);
      yield chunk as Buffer;
    }
    if (again !== crc) throw new Error("A file changed while it was saved");
    offset += local.length + size;
  }
  const directory = Buffer.concat(central);
  const end = Buffer.alloc(22);
  end.writeUInt32LE(0x06054b50, 0);
  end.writeUInt16LE(central.length, 8);
  end.writeUInt16LE(central.length, 10);
  end.writeUInt32LE(directory.length, 12);
  end.writeUInt32LE(offset, 16);
  yield Buffer.concat([directory, end]);
}
