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
