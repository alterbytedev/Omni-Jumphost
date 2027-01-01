import { z } from "zod";
import { DEFAULT_TIME_ZONE, fromLocalTime } from "@/lib/time-zones";

/** The filter of the activity log, as it stands in the address of the page. What makes no sense is left out. */

export const ACTIVITY_TYPES = ["all", "changes", "sessions"] as const;
export type ActivityType = (typeof ACTIVITY_TYPES)[number];

export const ACTIVITY_RANGES = ["all", "24h", "7d", "30d", "custom"] as const;
export type ActivityRange = (typeof ACTIVITY_RANGES)[number];

/** As a `datetime-local` field gives it: a time in the chosen zone. */
const time = z.string().regex(/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}$/).refine((value) => !Number.isNaN(Date.parse(`${value}Z`))).optional().catch(undefined);

export const activityParamsSchema = z.object({
  type: z.enum(ACTIVITY_TYPES).catch("all"),
  range: z.enum(ACTIVITY_RANGES).catch("all"),
  from: time,
  to: time,
});
export type ActivityParams = z.infer<typeof activityParamsSchema>;

export interface ActivityFilter {
  type: ActivityType;
  from?: Date;
  /** Before this moment. */
  to?: Date;
}

const HOURS: Partial<Record<ActivityRange, number>> = { "24h": 24, "7d": 7 * 24, "30d": 30 * 24 };

export function toActivityFilter({ type, range, from, to }: ActivityParams, now = new Date(), timeZone = DEFAULT_TIME_ZONE): ActivityFilter {
  const hours = HOURS[range];
  if (hours) return { type, from: new Date(now.getTime() - hours * 3_600_000) };
  if (range !== "custom") return { type };
  // The last minute counts as a whole.
  return { type, from: from ? fromLocalTime(from, timeZone) : undefined, to: to ? new Date(fromLocalTime(to, timeZone).getTime() + 60_000) : undefined };
}

/** For the links that keep the filter. */
export function toActivityQuery({ type, range, from, to }: ActivityParams): Record<string, string> {
  return {
    ...(type !== "all" && { type }),
    ...(range !== "all" && { range }),
    ...(range === "custom" && from && { from }),
    ...(range === "custom" && to && { to }),
  };
}

export const RECORDING_KINDS = ["all", "ssh", "telnet", "rdp", "browser"] as const;
export type RecordingKind = (typeof RECORDING_KINDS)[number];

export const recordingParamsSchema = z.object({
  kind: z.enum(RECORDING_KINDS).catch("all"),
  range: z.enum(["all", "24h", "7d", "30d"]).catch("all"),
  q: z.string().trim().max(100).catch(""),
});
export type RecordingParams = z.infer<typeof recordingParamsSchema>;

/** From when a period counts, or undefined for all time. */
export function since(range: ActivityRange, now = new Date()): Date | undefined {
  const hours = HOURS[range];
  return hours ? new Date(now.getTime() - hours * 3_600_000) : undefined;
}

export function toRecordingQuery({ kind, range, q }: RecordingParams): Record<string, string> {
  return { ...(kind !== "all" && { kind }), ...(range !== "all" && { range }), ...(q && { q }) };
}
