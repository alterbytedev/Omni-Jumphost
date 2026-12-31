import { z } from "zod";

/** What the page asks before it connects: a ticket number, or what the person is going to do. */
export const notesSchema = z.object({ notes: z.string().trim().max(200, "Use at most 200 characters").optional() });

const login = {
  username: z.string().trim().max(120, "Use at most 120 characters").optional(),
  password: z.string().max(256, "Use at most 256 characters").optional(),
};

/** The form before a connect. A host without a saved password asks for it, and for the username when it has none. */
export const connectSchema = (asks?: "password" | "both") =>
  notesSchema.extend(login).superRefine(({ username, password }, context) => {
    if (asks === "both" && !username) context.addIssue({ code: "custom", path: ["username"], message: "Enter the username" });
    if (asks && !password) context.addIssue({ code: "custom", path: ["password"], message: "Enter the password" });
  });

export const startSessionSchema = z.object({
  target: z.string("Choose a host").max(60),
  /** The size of the room on the page. Only a remote desktop needs it: a terminal sends its own. */
  width: z.number().int().min(100).max(8192).optional(),
  height: z.number().int().min(100).max(8192).optional(),
  notes: z.string().trim().max(200).optional(),
  /** Only used for a host without a saved password. */
  ...login,
});
export type StartSession = z.infer<typeof startSessionSchema>;

export const redeemTicketSchema = z.object({ ticket: z.string().max(100) });

const sessionOf = {
  tenantId: z.string().max(60),
  userId: z.string().max(60),
  hostId: z.string().max(60),
  notes: z.string().max(200).optional(),
};

/** What the gateway says about a session, for the activity log. */
export const sessionEventSchema = z.object({
  ...sessionOf,
  recordingId: z.uuid().optional(),
  /** The recording is of a screen, not of a terminal. */
  screen: z.boolean().optional(),
  event: z.enum(["connected", "resumed", "failed", "ended"]),
  reason: z.string().max(200).optional(),
  seconds: z.number().int().min(0).optional(),
});
export type SessionEvent = z.infer<typeof sessionEventSchema>;

/** A part of the recording of a terminal, see services/gateway/src/record.ts. */
export const recordingPartSchema = z.object({
  ...sessionOf,
  recordingId: z.uuid(),
  seq: z.number().int().min(0).max(100_000),
  events: z.array(z.tuple([z.number().int().min(0), z.enum(["o", "i", "r"]), z.string()])).max(20_000),
  truncated: z.boolean(),
});
export type RecordingPartInput = z.infer<typeof recordingPartSchema>;
export type RecordedEvent = RecordingPartInput["events"][number];

/** Running sessions, as the gateway asks which of them may go on. */
export const sessionCheckSchema = z.object({
  sessions: z.array(z.object({ id: z.uuid(), tenantId: z.string().max(60), userId: z.string().max(60), hostId: z.string().max(60) })).max(10_000),
});
export type CheckedSession = z.infer<typeof sessionCheckSchema>["sessions"][number];

export const endSessionSchema = z.object({ reason: z.string().trim().max(200, "Use at most 200 characters").optional() });
