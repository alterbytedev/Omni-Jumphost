import { z } from "zod";

/** The columns of a CSV file of hosts. The first row names them, in any order. */
export const IMPORT_COLUMNS = ["name", "protocol", "address", "port", "username", "password", "folder", "notes"] as const;

export const MOST_IMPORTED = 500;

export const importHostsSchema = z.object({
  csv: z.string().trim().min(1, "Paste the lines, or choose a file").max(200_000, "Use a smaller file"),
});
