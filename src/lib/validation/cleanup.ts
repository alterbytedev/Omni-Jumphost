import { z } from "zod";

/** What to delete: the ticked ones, all that the filter shows, or all. */
export const cleanupSchema = z.union([
  z.object({ ids: z.array(z.string().min(1).max(64)).min(1).max(100) }),
  z.object({ matching: z.record(z.string(), z.string().max(200)) }),
  z.object({ all: z.literal(true) }),
]);
export type Cleanup = z.infer<typeof cleanupSchema>;
