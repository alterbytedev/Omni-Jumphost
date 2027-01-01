import { clsx, type ClassValue } from "clsx"
import { twMerge } from "tailwind-merge"

export function cn(...inputs: ClassValue[]) {
  return twMerge(clsx(inputs))
}

/** The moment so many days from now. Negative for the past. */
export function daysFromNow(days: number): Date {
  return new Date(Date.now() + days * 24 * 60 * 60 * 1000);
}

const DATE: Intl.DateTimeFormatOptions = { day: "numeric", month: "short", year: "numeric" };
const DATE_TIME: Intl.DateTimeFormatOptions = { ...DATE, hour: "2-digit", minute: "2-digit", timeZoneName: "short" };

// Making a format is slow, and a table asks for the same one for each row.
const formats = new Map<string, Intl.DateTimeFormat>();

function formatIn(options: Intl.DateTimeFormatOptions, timeZone: string, date: Date | string): string {
  const key = `${options === DATE ? "d" : "t"}${timeZone}`;
  let format = formats.get(key);
  if (!format) formats.set(key, (format = new Intl.DateTimeFormat("en-GB", { ...options, timeZone })));
  return format.format(new Date(date));
}

/** "18 Dec 2026". Fixed locale and a given time zone, so server and browser agree. Also takes the text of an API. */
export function formatDate(date: Date | string, timeZone = "UTC"): string {
  return formatIn(DATE, timeZone, date);
}

/** "18 Dec 2026, 09:30 UTC". For moments that people compare with logs. On a screen: `LocalTime`, in the chosen time zone. */
export function formatDateTime(date: Date | string, timeZone = "UTC"): string {
  return formatIn(DATE_TIME, timeZone, date);
}

const agoFormat = new Intl.RelativeTimeFormat("en-GB", { numeric: "auto" });

/** "5 minutes ago", "yesterday", and the date after a week. Changes with the clock, so not in text that the server draws. */
export function formatAgo(date: Date | string, now = new Date()): string {
  const minutes = Math.floor((now.getTime() - new Date(date).getTime()) / 60_000);
  if (minutes < 1) return "just now";
  if (minutes < 60) return agoFormat.format(-minutes, "minute");
  if (minutes < 24 * 60) return agoFormat.format(-Math.floor(minutes / 60), "hour");
  const days = Math.floor(minutes / (24 * 60));
  return days <= 7 ? agoFormat.format(-days, "day") : formatDate(date);
}

/** One after the other, each after the one before is done: for work that may not happen all at once. */
export const inTurn = <T,>(items: T[], work: (item: T) => Promise<unknown>): Promise<unknown> =>
  items.reduce<Promise<unknown>>((before, item) => before.then(() => work(item)), Promise.resolve());

/** How long someone did nothing. */
export const idleText = (seconds: number): string => (seconds < 60 ? "active" : `idle ${Math.floor(seconds / 60)} min`);

/** "45 s", "12 min", "3 h 5 min". */
export function durationText(milliseconds: number): string {
  const seconds = Math.max(0, Math.round(milliseconds / 1000));
  if (seconds < 60) return `${seconds} s`;
  const minutes = Math.floor(seconds / 60);
  return minutes < 60 ? `${minutes} min` : `${Math.floor(minutes / 60)} h ${minutes % 60} min`;
}
