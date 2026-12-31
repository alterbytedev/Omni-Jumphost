import { z } from "zod";

/** The filter of the audit log, as it stands in the address of the page. What makes no sense is left out. */

export const ACTIVITY_TYPES = ["all", "changes", "sessions", "recorded"] as const;
export type ActivityType = (typeof ACTIVITY_TYPES)[number];

export const ACTIVITY_RANGES = ["all", "24h", "7d", "30d", "custom"] as const;
export type ActivityRange = (typeof ACTIVITY_RANGES)[number];

/** As a `datetime-local` field gives it. The log shows UTC, so it is read as UTC. */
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

export function toActivityFilter({ type, range, from, to }: ActivityParams, now = new Date()): ActivityFilter {
  const hours = HOURS[range];
  if (hours) return { type, from: new Date(now.getTime() - hours * 3_600_000) };
  if (range !== "custom") return { type };
  // The last minute counts as a whole.
  return { type, from: from ? new Date(`${from}Z`) : undefined, to: to ? new Date(Date.parse(`${to}Z`) + 60_000) : undefined };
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
