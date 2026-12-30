/** The files of the host of an open session, over which its owner copies. SCP for a terminal, SMB for a desktop. */
import type { Listing } from "./browse.ts";
import type { Owner } from "./files.ts";
import type { Item, Sink } from "./scp.ts";

export type HostSession = {
  owner: Owner;
  /** Host and port, for the log. */
  host: string;
  list: (path: string) => Promise<Listing>;
  /** Reads the file or folder at `path`, and calls it `top`. */
  fetch: (path: string, top: string, sink: Sink) => Promise<void>;
  /** Writes into the folder at `path`. */
  send: (path: string, items: readonly Item[]) => Promise<void>;
};

/** By the id that only the browser of the session got. */
export const hostSessions = new Map<string, HostSession>();
