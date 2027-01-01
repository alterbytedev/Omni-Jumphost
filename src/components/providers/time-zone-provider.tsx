"use client";

import { createContext, useContext, type ReactNode } from "react";
import { DEFAULT_TIME_ZONE } from "@/lib/time-zones";
import { formatDate, formatDateTime } from "@/lib/utils";

const TimeZoneContext = createContext<string>(DEFAULT_TIME_ZONE);

/** Around the dashboard and the console window. */
export function TimeZoneProvider({ timeZone = DEFAULT_TIME_ZONE, children }: { timeZone?: string; children: ReactNode }) {
  return <TimeZoneContext value={timeZone}>{children}</TimeZoneContext>;
}

export const useTimeZone = () => useContext(TimeZoneContext);

/** A stored moment on a screen, in the chosen time zone. `isDay` leaves out the clock. */
export function LocalTime({ value, isDay }: { value: Date | string; isDay?: boolean }) {
  return (isDay ? formatDate : formatDateTime)(value, useTimeZone());
}
