import { z } from "zod";

export const startSessionSchema = z.object({
  target: z.string("Choose a host").max(60),
});
export type StartSession = z.infer<typeof startSessionSchema>;

export const redeemTicketSchema = z.object({ ticket: z.string().max(100) });
