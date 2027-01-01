import { summaryInZone as inZone } from "@/lib/time-zones";
import { describe, expect, it } from "vitest";
import { fromLocalTime, TIME_ZONES } from "@/lib/time-zones";
import { formatDate, formatDateTime } from "@/lib/utils";
import { toActivityFilter } from "@/lib/validation/activity";
import { timeZoneSchema } from "@/lib/validation/tenant";

describe("time zones", () => {
  const moment = "2026-12-31T20:30:00Z";

  it("shows a stored moment in the chosen zone, also on another day", () => {
    expect(formatDateTime(moment)).toBe("31 Dec 2026, 20:30 UTC");
    expect(formatDateTime(moment, "Asia/Jakarta")).toBe("1 Jan 2027, 03:30 GMT+7");
    expect(formatDate(moment, "Asia/Jakarta")).toBe("1 Jan 2027");
  });

  it("reads a typed time in that zone, with and without summer time", () => {
    expect(fromLocalTime("2027-01-01T07:00", "Asia/Jakarta").toISOString()).toBe("2027-01-01T00:00:00.000Z");
    expect(fromLocalTime("2027-01-15T12:00", "Europe/Berlin").toISOString()).toBe("2027-01-15T11:00:00.000Z");
    expect(fromLocalTime("2027-07-15T12:00", "Europe/Berlin").toISOString()).toBe("2027-07-15T10:00:00.000Z");
  });

  it("filters the log by the typed times of that zone, the last minute included", () => {
    const filter = toActivityFilter({ type: "all", range: "custom", from: "2027-01-01T00:00", to: "2027-01-01T00:00" }, new Date(), "Asia/Jakarta");
    expect(filter.from?.toISOString()).toBe("2026-12-31T17:00:00.000Z");
    expect(filter.to?.toISOString()).toBe("2026-12-31T17:01:00.000Z");
  });

  it("offers only zones that exist, and refuses others", () => {
    for (const { value } of TIME_ZONES) expect(() => formatDateTime(moment, value)).not.toThrow();
    expect(timeZoneSchema.safeParse({ timeZone: "Mars/Base" }).success).toBe(false);
  });
});

describe("summaryInZone", () => {
  it("shows the time at the end of a log text in the zone, also in September", () => {
    expect(inZone("viewed the session of a@b.co of 31 Dec 2026, 20:30 UTC", "Asia/Jakarta")).toBe("viewed the session of a@b.co of 1 Jan 2027, 03:30 GMT+7");
    expect(inZone("viewed of 1 Sept 2026, 00:00 UTC", "Asia/Jakarta")).toBe("viewed of 1 Sept 2026, 07:00 GMT+7");
  });

  it("leaves other texts as they are", () => {
    expect(inZone("imported 5 hosts from a CSV file", "Asia/Jakarta")).toBe("imported 5 hosts from a CSV file");
  });
});
