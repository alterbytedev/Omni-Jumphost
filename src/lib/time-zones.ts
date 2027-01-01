import { formatDateTime } from "@/lib/utils";

/** The time zone that an admin chose for the screens. Stored times stay UTC. */

export const DEFAULT_TIME_ZONE = "UTC";

export const TIME_ZONES = [
  { value: "UTC", label: "UTC" },
  { value: "Asia/Jakarta", label: "GMT+7 · Jakarta, Bangkok (WIB)" },
  { value: "Asia/Singapore", label: "GMT+8 · Singapore, Kuala Lumpur" },
  { value: "Asia/Makassar", label: "GMT+8 · Makassar (WITA)" },
  { value: "Asia/Tokyo", label: "GMT+9 · Tokyo, Seoul" },
  { value: "Asia/Jayapura", label: "GMT+9 · Jayapura (WIT)" },
  { value: "Australia/Sydney", label: "GMT+10/11 · Sydney" },
  { value: "Pacific/Auckland", label: "GMT+12/13 · Auckland" },
  { value: "Asia/Kolkata", label: "GMT+5:30 · India" },
  { value: "Asia/Dubai", label: "GMT+4 · Dubai" },
  { value: "Asia/Riyadh", label: "GMT+3 · Riyadh" },
  { value: "Europe/Berlin", label: "GMT+1/2 · Berlin, Paris" },
  { value: "Europe/London", label: "GMT+0/1 · London" },
  { value: "America/New_York", label: "GMT-5/4 · New York" },
  { value: "America/Chicago", label: "GMT-6/5 · Chicago" },
  { value: "America/Los_Angeles", label: "GMT-8/7 · Los Angeles" },
] as const;

export const TIME_ZONE_VALUES = TIME_ZONES.map(({ value }) => value) as [string, ...string[]];

const wallClocks = new Map<string, Intl.DateTimeFormat>();

/** How far the zone is ahead of UTC at a moment. */
function offsetAt(moment: number, timeZone: string): number {
  let format = wallClocks.get(timeZone);
  if (!format) {
    format = new Intl.DateTimeFormat("en-US", { timeZone, hourCycle: "h23", year: "numeric", month: "2-digit", day: "2-digit", hour: "2-digit", minute: "2-digit", second: "2-digit" });
    wallClocks.set(timeZone, format);
  }
  const part = Object.fromEntries(format.formatToParts(moment).map(({ type, value }) => [type, Number(value)]));
  return Date.UTC(part.year, part.month - 1, part.day, part.hour, part.minute, part.second) - Math.floor(moment / 1000) * 1000;
}

/** The moment that a `datetime-local` field means, "2027-01-31T09:30", read in a time zone. */
export function fromLocalTime(value: string, timeZone: string): Date {
  const asUtc = Date.parse(`${value}Z`);
  // Twice: the first guess can be on the other side of a change to summer time.
  const guess = asUtc - offsetAt(asUtc, timeZone);
  return new Date(asUtc - offsetAt(guess, timeZone));
}

/** The time that ends a stored log text, such as "… of 18 Dec 2026, 09:30 UTC", shown in the chosen zone. */
export function summaryInZone(summary: string, timeZone: string): string {
  return summary.replace(/\d{1,2} [A-Z][a-z]{2,3} \d{4}, \d{2}:\d{2} UTC$/, (time) => formatDateTime(new Date(time.replace(",", "")), timeZone));
}
