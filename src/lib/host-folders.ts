/** A folder of hosts is a path: names with a slash between them. "" is the top. */

export const folderName = (path: string): string => path.slice(path.lastIndexOf("/") + 1);
export const parentFolder = (path: string): string => path.slice(0, Math.max(0, path.lastIndexOf("/")));
export const inFolder = (path: string, folder: string): boolean => path === folder || path.startsWith(`${folder}/`);

/** Every folder that these paths name, also the ones they are in. Sorted, without "". */
export function allFolders(paths: readonly string[]): string[] {
  const found = new Set<string>();
  // Up until one that is known: what is above it is there too.
  for (let path of paths) for (; path && !found.has(path); path = parentFolder(path)) found.add(path);
  return [...found].sort((a, b) => a.localeCompare(b));
}

export const FOLDER_COLORS = ["red", "orange", "yellow", "green", "blue", "purple"] as const;
export type FolderColor = (typeof FOLDER_COLORS)[number];
/** What a folder is marked with. */
export interface FolderMark {
  color?: FolderColor;
  isProduction?: boolean;
}

/** The marks that hold in a folder: the color of the nearest one that has one, and production when any is. */
export function markOf(folder: string, marks: Readonly<Record<string, FolderMark>>): FolderMark {
  const held: FolderMark = {};
  for (let path = folder; path; path = parentFolder(path)) {
    const mark = Object.hasOwn(marks, path) ? marks[path]! : undefined;
    if (mark?.color) held.color ??= mark.color;
    if (mark?.isProduction) held.isProduction = true;
  }
  return held;
}

/** A row of the tree of hosts: a folder, or a host in one. */
export type FolderRow<H> = { depth: number } & ({ folder: string; host?: undefined } | { folder?: undefined; host: H });

/**
 * The rows of the tree from top to bottom: in each folder first its folders, then its hosts. `folders` is what
 * `allFolders` gives. A closed folder hides what is in it. With a word, only what matches and the folders on
 * the way to it.
 */
export function folderRows<H extends { folder: string; label: string }>(folders: readonly string[], hosts: readonly H[], closed: ReadonlySet<string>, word = ""): FolderRow<H>[] {
  const shownHosts = word ? hosts.filter(({ label }) => label.toLowerCase().includes(word)) : hosts;
  const shownFolders = word
    ? allFolders([...folders.filter((path) => folderName(path).toLowerCase().includes(word)), ...shownHosts.map(({ folder }) => folder)])
    : folders;
  const under = new Map<string, string[]>();
  for (const path of shownFolders) {
    const found = under.get(parentFolder(path));
    if (found) found.push(path);
    else under.set(parentFolder(path), [path]);
  }
  const held = new Map<string, H[]>();
  for (const host of shownHosts) {
    const found = held.get(host.folder);
    if (found) found.push(host);
    else held.set(host.folder, [host]);
  }
  const rows: FolderRow<H>[] = [];
  const walk = (path: string, depth: number) => {
    for (const folder of under.get(path) ?? []) {
      rows.push({ depth, folder });
      if (!closed.has(folder)) walk(folder, depth + 1);
    }
    for (const host of held.get(path) ?? []) rows.push({ depth, host });
  };
  walk("", 0);
  return rows;
}
