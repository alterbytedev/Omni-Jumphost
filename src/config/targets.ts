import { z } from "zod";

/** A host of `.env`, for the test servers. The list on the page is in the database: an empty one can import these. */
const targetSchema = z.object({
  id: z.string().regex(/^[A-Z0-9]+$/, "Use capital letters and digits in JUMP_TARGETS"),
  label: z.string().min(1),
  /** Where it stands in the menu. A slash makes a folder in a folder: `Jakarta/Switches`. */
  folder: z.string(),
  type: z.enum(["ssh", "telnet", "rdp"], "Use ssh, telnet or rdp"),
  host: z.string().min(1),
  port: z.coerce.number().int().min(1).max(65535),
  username: z.string().min(1),
  password: z.string().min(1),
  /** Lets this host use algorithms that OpenSSH switched off, with a warning on the page. */
  oldAlgorithms: z.stringbool(),
});
export type Target = z.infer<typeof targetSchema>;

/** `JUMP_TARGETS=TEST,SWITCH` names them; each one has its own `TARGET_<ID>_…` settings. */
export function readTargets(settings: Record<string, string | undefined>): Target[] {
  const ids = (settings.JUMP_TARGETS ?? "").split(",").map((id) => id.trim()).filter(Boolean);
  return ids.map((id) => {
    const read = (name: string) => settings[`TARGET_${id}_${name}`] || undefined;
    const result = targetSchema.safeParse({
      id, label: read("LABEL") ?? id, folder: read("FOLDER") ?? "", type: read("TYPE"), host: read("HOST"), port: read("PORT") ?? ({ rdp: "3389", telnet: "23" }[read("TYPE") ?? ""] ?? "22"),
      username: read("USERNAME"), password: read("PASSWORD"),
      oldAlgorithms: read("OLD_ALGORITHMS") ?? "false",
    });
    if (result.success) return result.data;
    // Names the setting, never its value: this ends up in a log.
    const names = result.error.issues.map(({ path }) => `TARGET_${id}_${String(path[0]).replace(/[A-Z]/g, "_$&").toUpperCase()}`);
    throw new Error(`Missing or wrong: ${names.join(", ")}. See docs/guide/gateway.md`);
  });
}
