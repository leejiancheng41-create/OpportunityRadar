import { describe, expect, it } from "vitest";

import {
  checkClashAgainstBusy,
  type TimetableSlot,
} from "@/lib/clash";

const MON_2PM: TimetableSlot = {
  course_code: "WIA2007",
  course_name: "Mobile App Dev",
  day_of_week: 1,
  start_time: "14:00",
  end_time: "16:00",
  venue: "Lab B",
};

const THU_2PM: TimetableSlot = {
  course_code: "WIA1005",
  course_name: null,
  day_of_week: 4,
  start_time: "14:00",
  end_time: "16:00",
  venue: null,
};

describe("checkClashAgainstBusy", () => {
  it("reports a typed slot conflict when the event hits a weekly class", () => {
    const result = checkClashAgainstBusy(
      "2026-12-07T14:30:00+08:00", // Monday
      "2026-12-07T15:30:00+08:00",
      [MON_2PM],
      [],
    );
    expect(result.status).toBe("clash");
    expect(result.conflicts).toEqual([
      expect.objectContaining({ type: "slot", course_code: "WIA2007" }),
    ]);
  });

  it("reports a typed calendar_event conflict for one-off busy intervals", () => {
    const result = checkClashAgainstBusy(
      "2026-12-08T10:00:00+08:00",
      "2026-12-08T11:00:00+08:00",
      [],
      [
        {
          start: "2026-12-08T10:30:00+08:00",
          end: "2026-12-08T12:00:00+08:00",
          title: "Make-up class WIA1005",
        },
      ],
    );
    expect(result.status).toBe("clash");
    expect(result.conflicts).toEqual([
      { type: "calendar_event", title: "Make-up class WIA1005", start: "2026-12-08T10:30:00+08:00", end: "2026-12-08T12:00:00+08:00" },
    ]);
  });

  it("merges weekly-slot and calendar-event conflicts in one payload", () => {
    const result = checkClashAgainstBusy(
      "2026-12-10T14:00:00+08:00", // Thursday
      "2026-12-10T15:00:00+08:00",
      [THU_2PM],
      [
        {
          start: "2026-12-10T14:45:00+08:00",
          end: "2026-12-10T15:30:00+08:00",
          title: "Career talk",
        },
      ],
    );
    expect(result.status).toBe("clash");
    expect(result.conflicts.map((c) => c.type)).toEqual(["slot", "calendar_event"]);
  });

  it("returns free when neither timetable nor calendar conflicts", () => {
    const result = checkClashAgainstBusy(
      "2026-12-08T20:00:00+08:00",
      "2026-12-08T21:00:00+08:00",
      [MON_2PM, THU_2PM],
      [
        {
          start: "2026-12-08T09:00:00+08:00",
          end: "2026-12-08T10:00:00+08:00",
          title: "Morning briefing",
        },
      ],
    );
    expect(result.status).toBe("free");
    expect(result.conflicts).toEqual([]);
  });

  it("falls back to weekly-only status when the event has no start", () => {
    expect(checkClashAgainstBusy(null, null, [MON_2PM], []).status).toBe("unknown");
  });

  it("ignores malformed busy intervals", () => {
    const result = checkClashAgainstBusy(
      "2026-12-08T10:00:00+08:00",
      "2026-12-08T11:00:00+08:00",
      [],
      [{ start: "garbage", end: "alsogarbage", title: "Broken" }],
    );
    expect(result.status).toBe("free");
  });
});
