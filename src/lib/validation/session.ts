import { z } from "zod";

/** What the page asks before it connects: a ticket number, or what the person is going to do. */
export const notesSchema = z.object({ notes: z.string().trim().max(200, "Use at most 200 characters").optional() });

export const startSessionSchema = z.object({
  target: z.string("Choose a host").max(60),
  /** The size of the room on the page. Only a remote desktop needs it: a terminal sends its own. */
  width: z.number().int().min(100).max(8192).optional(),
  height: z.number().int().min(100).max(8192).optional(),
  notes: z.string().trim().max(200).optional(),
});
export type StartSession = z.infer<typeof startSessionSchema>;

export const redeemTicketSchema = z.object({ ticket: z.string().max(100) });

/** What the gateway says about a session, for the activity log. */
export const sessionEventSchema = z.object({
  tenantId: z.string().max(60),
  userId: z.string().max(60),
  hostId: z.string().max(60),
  event: z.enum(["connected", "resumed", "failed", "ended"]),
  reason: z.string().max(200).optional(),
  seconds: z.number().int().min(0).optional(),
  notes: z.string().max(200).optional(),
});
export type SessionEvent = z.infer<typeof sessionEventSchema>;
