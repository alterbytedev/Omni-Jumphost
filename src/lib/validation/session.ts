import { z } from "zod";

export const startSessionSchema = z.object({
  target: z.string("Choose a host").max(60),
  /** The size of the room on the page. Only a remote desktop needs it: a terminal sends its own. */
  width: z.number().int().min(100).max(8192).optional(),
  height: z.number().int().min(100).max(8192).optional(),
});
export type StartSession = z.infer<typeof startSessionSchema>;

export const redeemTicketSchema = z.object({ ticket: z.string().max(100) });
