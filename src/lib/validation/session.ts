import { z } from "zod";

export const startSessionSchema = z.object({
  target: z.string("Choose a host").max(60),
  /** M0 compares two relays, so the page chooses one. */
  relay: z.enum(["lite", "own"]),
  width: z.number().int().min(100).max(8192),
  height: z.number().int().min(100).max(8192),
});
export type StartSession = z.infer<typeof startSessionSchema>;

export const redeemTicketSchema = z.object({ ticket: z.string().max(100) });
