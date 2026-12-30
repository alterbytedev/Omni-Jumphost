import { toast } from "sonner";
import { apiFetch } from "@/lib/api";
import { uploadFile } from "@/lib/upload";
import { GATEWAY_PATH } from "./open-session";

/** The files on the jump host, see services/gateway/src/file-api.ts. Each request has a ticket of its own. */
export type Place = "temporary" | "persistent";
export type StoredFile = { name: string; size: number; time: number; isFolder: boolean };
export type HostEntry = StoredFile;
export type HostListing = { path: string; entries: HostEntry[]; isCut: boolean };

export const PLACES: Record<Place, { title: string; folder: string; note: string }> = {
  temporary: { title: "Temporary files", folder: "Temporary", note: "Removed after 24 hours" },
  persistent: { title: "Persistent files", folder: "Persistent", note: "Stay until you delete them" },
};

/** What dragged rows carry: files of the jump host, or paths of the host. */
export const FILE_DRAG = "application/x-jumphost-file";
export const HOST_DRAG = "application/x-host-file";
const MOST_BYTES = 2 * 1024 ** 3;

async function address(query: Record<string, string>): Promise<string> {
  const { ticket } = await apiFetch<{ ticket: string }>("/api/sessions/files", { method: "POST" });
  return `${GATEWAY_PATH}/files?${new URLSearchParams({ ...query, ticket })}`;
}

/** The hosts with an always-on session of this person. */
export async function listKept(): Promise<string[]> {
  return (await apiFetch<{ hosts: string[] }>(await address({ kept: "" }))).hosts;
}

/** The files in `dir` of a place. Empty: its top. */
export async function listFiles(place: Place, dir: string): Promise<StoredFile[]> {
  return (await apiFetch<{ files: StoredFile[] }>(await address({ place, dir }))).files;
}

/** A folder of the host of an open session. An empty path is where it starts: home, or the shares of Windows. */
export async function listHost(session: string, path: string): Promise<HostListing> {
  return apiFetch<HostListing>(await address({ session, path }));
}

/** Shows how one piece of work goes, in one toast. False when it failed. */
async function tell(doing: string, work: (id: string | number) => Promise<string>): Promise<boolean> {
  const id = toast.loading(doing);
  try {
    toast.success(await work(id), { id });
    return true;
  } catch (error) {
    toast.error(error instanceof Error ? error.message : "That did not work. Try again.", { id });
    return false;
  }
}

/** A file of the computer, and where it goes below the folder: its name, or `folder/…/name`. */
export type Upload = { path: string; file: File };

async function walk(entry: FileSystemEntry, folder: string): Promise<Upload[]> {
  const path = folder + entry.name;
  if (entry.isFile) {
    const file = await new Promise<File>((done, fail) => (entry as FileSystemFileEntry).file(done, fail));
    return [{ path, file }];
  }
  const reader = (entry as FileSystemDirectoryEntry).createReader();
  const next = () => new Promise<FileSystemEntry[]>((done, fail) => reader.readEntries(done, fail));
  // A browser gives a folder in parts, and an empty one at the end.
  const rest = async (): Promise<FileSystemEntry[]> => {
    const part = await next();
    return part.length ? [...part, ...(await rest())] : [];
  };
  return (await Promise.all((await rest()).map((one) => walk(one, `${path}/`)))).flat();
}

/** What was dropped from the computer, also whole folders. Call it in the drop itself: the browser forgets soon. */
export function dropped(data: DataTransfer): Promise<Upload[]> {
  const files = [...data.files].map((file) => ({ path: file.name, file }));
  const entries = [...(data.items ?? [])].map((item) => item.webkitGetAsEntry?.()).filter((entry) => entry !== null && entry !== undefined);
  if (!entries.some((entry) => entry.isDirectory)) return Promise.resolve(files);
  return Promise.all(entries.map((entry) => walk(entry, ""))).then((found) => found.flat());
}

/** What a picker for files or for a folder gave. */
export const picked = (files: FileList | null): Upload[] => [...(files ?? [])].map((file) => ({ path: file.webkitRelativePath || file.name, file }));

/**
 * Adds files one after the other into `dir` of a place, in one toast. Gives the names of the files and folders at
 * the top that are there whole.
 */
export async function addFiles(place: Place, dir: string, uploads: Upload[]): Promise<string[]> {
  const top = (path: string) => path.split("/")[0]!;
  const names = [...new Set(uploads.map(({ path }) => top(path)))];
  if (!names.length) return [];
  const what = names.length === 1 ? names[0]! : `${names.length} items`;
  const failed = new Set<string>();
  await tell(`Adding ${what}`, async (id) => {
    let error: unknown;
    await uploads.reduce(async (before, { path, file }, at) => {
      await before;
      const count = uploads.length > 1 ? ` ${at + 1} of ${uploads.length}` : "";
      try {
        if (file.size > MOST_BYTES) throw new Error(`${file.name}: a file can be 2 GB at most.`);
        await uploadFile(await address({ place, name: dir ? `${dir}/${path}` : path }), file, {
          asBody: true,
          onProgress: (percent) => toast.loading(`Adding ${what}${count}: ${Math.round(percent)}%`, { id }),
        });
      } catch (caught) {
        failed.add(top(path));
        error = caught;
      }
    }, Promise.resolve());
    if (error) throw error;
    return `${what} is in ${PLACES[place].title}`;
  });
  return names.filter((name) => !failed.has(name));
}

export const removeFile = (place: Place, name: string): Promise<boolean> =>
  tell(`Deleting ${name}`, async () => {
    await apiFetch(await address({ place, name }), { method: "DELETE" });
    return `${name} is deleted`;
  });

export const keepFile = (name: string): Promise<boolean> =>
  tell(`Keeping ${name}`, async () => {
    await apiFetch(await address({ place: "temporary", name, keep: "" }), { method: "POST" });
    return `${name} is in Persistent files`;
  });

/** The browser saves it by itself, also a large one. */
export async function saveFile(place: Place, name: string): Promise<void> {
  try {
    const link = document.createElement("a");
    link.href = await address({ place, name, download: "" });
    // The answer names it: a folder comes as a zip.
    link.download = "";
    link.click();
  } catch (error) {
    toast.error(error instanceof Error ? error.message : "The file could not be saved.");
  }
}

/** Copies to the host of an open session: over SCP for a terminal, over SMB for a desktop. */
export const sendToHost = (session: string, place: Place, name: string, path: string): Promise<boolean> =>
  tell(`Sending ${name} to the host`, async () => {
    await apiFetch(await address({ session, send: "", place, name, path }), { method: "POST" });
    return `${name} is on the host, in ${path || "the home folder"}`;
  });

export const fetchFromHost = (session: string, path: string, place: Place, dir: string): Promise<boolean> =>
  tell(`Downloading ${path} from the host`, async () => {
    const { name } = await apiFetch<{ name: string }>(await address({ session, fetch: "", path, place, dir }), { method: "POST" });
    return `${name} is in ${PLACES[place].title}`;
  });
