import { z } from "zod";

/** A machine to connect to. In M0 they come from the environment; the product keeps them in the database. */
const targetSchema = z.object({
  id: z.string().regex(/^[A-Z0-9]+$/, "Use capital letters and digits in JUMP_TARGETS"),
  label: z.string().min(1),
  type: z.enum(["ssh"], "Only ssh works in step 1"),
  host: z.string().min(1),
  port: z.coerce.number().int().min(1).max(65535),
  username: z.string().min(1),
  password: z.string().min(1),
});
export type Target = z.infer<typeof targetSchema>;

/** `JUMP_TARGETS=TEST,SWITCH` names them; each one has its own `TARGET_<ID>_…` settings. */
export function readTargets(settings: Record<string, string | undefined>): Target[] {
  const ids = (settings.JUMP_TARGETS ?? "").split(",").map((id) => id.trim()).filter(Boolean);
  return ids.map((id) => {
    const read = (name: string) => settings[`TARGET_${id}_${name}`] || undefined;
    const result = targetSchema.safeParse({
      id, label: read("LABEL") ?? id, type: read("TYPE"), host: read("HOST"), port: read("PORT") ?? "22",
      username: read("USERNAME"), password: read("PASSWORD"),
    });
    if (result.success) return result.data;
    // Names the setting, never its value: this ends up in a log.
    const names = result.error.issues.map(({ path }) => `TARGET_${id}_${String(path[0]).toUpperCase()}`);
    throw new Error(`Missing or wrong: ${names.join(", ")}. See docs/guide/gateway.md`);
  });
}
