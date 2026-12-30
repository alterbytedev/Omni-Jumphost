import { toast } from "sonner";
import { apiFetch } from "@/lib/api";
import { uploadFile } from "@/lib/upload";
import { GATEWAY_PATH } from "./open-session";

/** The files on the jump host, see services/gateway/src/file-api.ts. Each request has a ticket of its own. */
export type Place = "temporary" | "persistent";
export type StoredFile = { name: string; size: number; time: number };
export type HostEntry = StoredFile & { isFolder: boolean };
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

export async function listFiles(place: Place): Promise<StoredFile[]> {
  return (await apiFetch<{ files: StoredFile[] }>(await address({ place }))).files;
}

/** A folder of the host of an open terminal. An empty path is its home folder. */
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

export const addFile = (place: Place, file: File): Promise<boolean> =>
  tell(`Adding ${file.name}`, async (id) => {
    if (file.size > MOST_BYTES) throw new Error("A file can be 2 GB at most.");
    await uploadFile(await address({ place, name: file.name }), file, {
      asBody: true,
      onProgress: (percent) => toast.loading(`Adding ${file.name}: ${Math.round(percent)}%`, { id }),
    });
    return `${file.name} is in ${PLACES[place].title}`;
  });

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
    link.download = name;
    link.click();
  } catch (error) {
    toast.error(error instanceof Error ? error.message : "The file could not be saved.");
  }
}

/** Copies a file over SCP to the host of an open terminal. An empty path is its home folder. */
export const sendToHost = (session: string, place: Place, name: string, path: string): Promise<boolean> =>
  tell(`Sending ${name} to the host`, async () => {
    await apiFetch(await address({ session, send: "", place, name, path }), { method: "POST" });
    return `${name} is on the host, in ${path || "the home folder"}`;
  });

export const fetchFromHost = (session: string, path: string, place: Place): Promise<boolean> =>
  tell(`Downloading ${path} from the host`, async () => {
    const { name } = await apiFetch<{ name: string }>(await address({ session, fetch: "", path, place }), { method: "POST" });
    return `${name} is in ${PLACES[place].title}`;
  });
