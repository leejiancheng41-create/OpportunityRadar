import { DateTime } from "luxon";
import { describe, expect, it } from "vitest";

import { countdownTo, formatMyDateTime } from "@/lib/format";

describe("formatMyDateTime", () => {
  it("formats ISO timestamps in Asia/Kuala_Lumpur", () => {
    const formatted = formatMyDateTime("2026-12-12T09:00:00+08:00");
    expect(formatted).toMatch(/Sat 12 Dec/);
    expect(formatted).toMatch(/9:00 AM/);
  });

  it("converts UTC input into MY time", () => {
    // 2026-12-12T01:00:00Z == 09:00 MY
    expect(formatMyDateTime("2026-12-12T01:00:00Z")).toMatch(/9:00 AM/);
  });

  it('returns "Not stated" for null/invalid input', () => {
    expect(formatMyDateTime(null)).toBe("Not stated");
    expect(formatMyDateTime("garbage")).toBe("Not stated");
  });
});

describe("countdownTo", () => {
  const now = DateTime.fromISO("2026-12-02T10:00:00+08:00");

  it("labels multi-day deadlines and marks <=2 days as soon", () => {
    const result = countdownTo("2026-12-04T10:00:00+08:00", now);
    expect(result).toEqual({ label: "2d 0h left", urgency: "soon" });
  });

  it("labels a relaxed deadline as not urgent", () => {
    const result = countdownTo("2026-12-20T10:00:00+08:00", now);
    expect(result.label).toMatch(/^\d+d \d+h left$/);
    expect(result.urgency).toBe("none");
  });

  it("labels hours/minutes as soon", () => {
    expect(countdownTo("2026-12-02T12:30:00+08:00", now).label).toBe("2h 30m left");
    expect(countdownTo("2026-12-02T10:30:00+08:00", now).label).toBe("30m left");
  });

  it("marks passed deadlines as closed", () => {
    expect(countdownTo("2026-12-01T10:00:00+08:00", now)).toEqual({
      label: "Closed",
      urgency: "closed",
    });
  });

  it("handles missing deadlines", () => {
    expect(countdownTo(null, now)).toEqual({
      label: "No deadline stated",
      urgency: "unknown",
    });
  });
});
