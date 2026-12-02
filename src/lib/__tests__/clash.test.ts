import { describe, expect, it } from "vitest";

import { checkClash, type TimetableSlot } from "@/lib/clash";

const THU_2_4_PM: TimetableSlot = {
  course_code: "WIA2007",
  course_name: "Mobile App Dev Lab",
  day_of_week: 4, // Thursday
  start_time: "14:00",
  end_time: "16:00",
  venue: "Lab Komputer 3",
};

const SAT_9_12: TimetableSlot = {
  course_code: "GPU1001",
  course_name: null,
  day_of_week: 6, // Saturday
  start_time: "09:00",
  end_time: "12:00",
  venue: null,
};

describe("checkClash", () => {
  it("returns unknown when event_start is null", () => {
    expect(checkClash(null, null, [THU_2_4_PM])).toEqual({
      status: "unknown",
      conflicts: [],
    });
  });

  it("returns unknown when event_start is an invalid ISO string", () => {
    expect(checkClash("not-a-date", null, [THU_2_4_PM]).status).toBe("unknown");
  });

  it("detects an exact clash", () => {
    // Thu 2026-12-10 14:00-16:00 MY time vs Thu 14:00-16:00 slot
    const result = checkClash(
      "2026-12-10T14:00:00+08:00",
      "2026-12-10T16:00:00+08:00",
      [THU_2_4_PM],
    );
    expect(result.status).toBe("clash");
    expect(result.conflicts).toHaveLength(1);
    expect(result.conflicts[0].course_code).toBe("WIA2007");
  });

  it("treats back-to-back slots as free: event 16:00-18:00 vs class 14:00-16:00", () => {
    const result = checkClash(
      "2026-12-10T16:00:00+08:00",
      "2026-12-10T18:00:00+08:00",
      [THU_2_4_PM],
    );
    expect(result).toEqual({ status: "free", conflicts: [] });
  });

  it("is free for a weekend event when only weekday classes exist", () => {
    // Sat 2026-12-12 14:00-18:00 MY time vs Thursday class
    const result = checkClash(
      "2026-12-12T14:00:00+08:00",
      "2026-12-12T18:00:00+08:00",
      [THU_2_4_PM],
    );
    expect(result).toEqual({ status: "free", conflicts: [] });
  });

  it("detects a Saturday event clashing with a Saturday class", () => {
    const result = checkClash(
      "2026-12-12T10:00:00+08:00",
      "2026-12-12T11:30:00+08:00",
      [SAT_9_12],
    );
    expect(result.status).toBe("clash");
    expect(result.conflicts[0].course_code).toBe("GPU1001");
  });

  it("handles a UTC-04:00 input that lands on a MY Thursday evening", () => {
    // 2026-12-10T02:00-04:00 === 2026-12-10T14:00+08:00
    const result = checkClash(
      "2026-12-10T02:00:00-04:00",
      "2026-12-10T04:00:00-04:00",
      [THU_2_4_PM],
    );
    expect(result.status).toBe("clash");
  });

  it("handles the UTC+8 midnight boundary: event ending 00:30 next day", () => {
    // Fri 2026-12-11 23:00 -> Sat 2026-12-12 00:30 MY time; spans Fri(5) and Sat(6)
    const result = checkClash(
      "2026-12-11T23:00:00+08:00",
      "2026-12-12T00:30:00+08:00",
      [SAT_9_12, { ...THU_2_4_PM, course_code: "FRI0001", day_of_week: 5, start_time: "22:00", end_time: "23:30" }],
    );
    // The Friday class 22:00-23:30 overlaps 23:00-23:30; Saturday class starts 09:00 so no overlap.
    expect(result.status).toBe("clash");
    expect(result.conflicts).toHaveLength(1);
    expect(result.conflicts[0].course_code).toBe("FRI0001");
  });

  it("checks every day spanned by a multi-day event", () => {
    // Thu 2026-12-10 09:00 -> Sat 2026-12-12 17:00 MY time spans Thu, Fri, Sat
    const result = checkClash(
      "2026-12-10T09:00:00+08:00",
      "2026-12-12T17:00:00+08:00",
      [THU_2_4_PM, SAT_9_12],
    );
    expect(result.status).toBe("clash");
    expect(result.conflicts.map((c) => c.course_code).sort()).toEqual([
      "GPU1001",
      "WIA2007",
    ]);
  });

  it("returns free for an all-day date-only event on a day with no classes", () => {
    const result = checkClash("2026-12-13", null, [THU_2_4_PM]);
    expect(result.status).toBe("free");
  });

  it("defaults a missing event_end to a 1-hour window that still clash-checks", () => {
    // Thu 14:30 with no end: 1-hour default overlaps the 14:00-16:00 class
    const result = checkClash("2026-12-10T14:30:00+08:00", null, [THU_2_4_PM]);
    expect(result.status).toBe("clash");
  });
});
