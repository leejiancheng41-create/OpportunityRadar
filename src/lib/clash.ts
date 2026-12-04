import { DateTime, Interval } from "luxon";

export const MY_TIMEZONE = "Asia/Kuala_Lumpur";

export interface TimetableSlot {
  course_code: string;
  course_name?: string | null;
  /** ISO day-of-week: 1=Monday ... 7=Sunday */
  day_of_week: number;
  /** Local MY time, e.g. "14:00" or "14:00:00" */
  start_time: string;
  end_time: string;
  venue?: string | null;
}

export interface ClashConflict {
  course_code: string;
  course_name: string | null;
  day_of_week: number;
  start_time: string;
  end_time: string;
  venue: string | null;
}

export interface ClashResult {
  status: "free" | "clash" | "unknown";
  conflicts: ClashConflict[];
}

/**
 * Check a poster's event window against the user's weekly timetable in
 * Asia/Kuala_Lumpur (spec 4.3). Intervals are half-open [start, end):
 * [A_start, A_end) and [B_start, B_end) clash iff A_start < B_end && B_start < A_end.
 */
export function checkClash(
  eventStartIso: string | null,
  eventEndIso: string | null,
  slots: TimetableSlot[],
): ClashResult {
  if (!eventStartIso) return { status: "unknown", conflicts: [] };

  const start = DateTime.fromISO(eventStartIso, { setZone: true });
  if (!start.isValid) return { status: "unknown", conflicts: [] };

  // No end time: treat as a 1-hour event so single-instant events still clash-check.
  const parsedEnd = eventEndIso ? DateTime.fromISO(eventEndIso, { setZone: true }) : null;
  const end =
    parsedEnd && parsedEnd.isValid && parsedEnd > start
      ? parsedEnd
      : start.plus({ hours: 1 });

  const myStart = start.setZone(MY_TIMEZONE);
  const myEnd = end.setZone(MY_TIMEZONE);

  // All calendar days the event spans, in MY local time.
  const days: number[] = [];
  for (let day = myStart.startOf("day"); day <= myEnd; day = day.plus({ days: 1 })) {
    days.push(day.weekday); // luxon weekday is already ISO: 1=Mon ... 7=Sun
  }

  const conflicts: ClashConflict[] = [];
  for (const slot of slots) {
    if (!days.includes(slot.day_of_week)) continue;

    const slotInterval = slotToInterval(myStart, slot);
    if (!slotInterval) continue;

    const eventInterval = Interval.fromDateTimes(myStart, myEnd);
    if (eventInterval.isValid && slotInterval.isValid && eventInterval.overlaps(slotInterval)) {
      conflicts.push({
        course_code: slot.course_code,
        course_name: slot.course_name ?? null,
        day_of_week: slot.day_of_week,
        start_time: slot.start_time,
        end_time: slot.end_time,
        venue: slot.venue ?? null,
      });
    }
  }

  return { status: conflicts.length > 0 ? "clash" : "free", conflicts };
}

/**
 * Build the slot's interval on the event's start day in MY local time.
 * Handles slots crossing midnight (end <= start means it spills into the next day).
 */
function slotToInterval(eventDay: DateTime, slot: TimetableSlot): Interval | null {
  const day = eventDay.plus({ days: slot.day_of_week - eventDay.weekday });
  const startTime = parseTimeString(slot.start_time);
  const endTime = parseTimeString(slot.end_time);
  if (!startTime || !endTime) return null;

  const slotStart = day.startOf("day").plus({ minutes: startTime });
  let slotEnd = day.startOf("day").plus({ minutes: endTime });
  if (slotEnd <= slotStart) slotEnd = slotEnd.plus({ days: 1 }); // midnight-crossing class

  return Interval.fromDateTimes(slotStart, slotEnd);
}

function parseTimeString(time: string): number | null {
  const match = /^(\d{1,2}):(\d{2})(?::(\d{2}))?$/.exec(time.trim());
  if (!match) return null;
  const hours = Number(match[1]);
  const minutes = Number(match[2]);
  if (hours > 24 || minutes > 59) return null;
  return hours * 60 + minutes;
}

/** One-off calendar event clash (spec 4.6): from GCal busy/free lookup. */
export interface CalendarEventConflict {
  type: "calendar_event";
  title: string;
  start: string; // UTC ISO
  end: string;
}

/** Weekly class clash, tagged with its discriminator. */
export interface SlotConflict extends ClashConflict {
  type: "slot";
}

export type ExtendedConflict = SlotConflict | CalendarEventConflict;

export interface ExtendedClashResult {
  status: "free" | "clash" | "unknown";
  conflicts: ExtendedConflict[];
}

/**
 * Merge weekly-slot conflicts (spec 4.3) with one-off GCal busy intervals.
 * Each weekly conflict is reported on the event's start day only (slots are
 * recurring, so a weekend class appearing in the event's day-span is the
 * meaningful check); busy intervals overlap the event window directly.
 */
export function checkClashAgainstBusy(
  eventStartIso: string | null,
  eventEndIso: string | null,
  slots: TimetableSlot[],
  busyIntervals: BusyIntervalInput[],
): ExtendedClashResult {
  const weekly = checkClash(eventStartIso, eventEndIso, slots);
  if (!eventStartIso) return { status: weekly.status, conflicts: [] };

  const start = DateTime.fromISO(eventStartIso, { setZone: true });
  const parsedEnd = eventEndIso ? DateTime.fromISO(eventEndIso, { setZone: true }) : null;
  const end =
    parsedEnd && parsedEnd.isValid && parsedEnd > start
      ? parsedEnd
      : start.plus({ hours: 1 });
  if (!start.isValid) return { status: weekly.status, conflicts: [] };

  const eventInterval = Interval.fromDateTimes(start, end);
  const conflicts: ExtendedConflict[] = weekly.conflicts.map((conflict) => ({
    ...conflict,
    type: "slot" as const,
  }));

  for (const busy of busyIntervals) {
    const busyStart = DateTime.fromISO(busy.start, { setZone: true });
    const busyEnd = DateTime.fromISO(busy.end, { setZone: true });
    if (!busyStart.isValid || !busyEnd.isValid) continue;
    const busyInterval = Interval.fromDateTimes(busyStart, busyEnd);
    if (
      eventInterval.isValid &&
      busyInterval.isValid &&
      eventInterval.overlaps(busyInterval)
    ) {
      conflicts.push({
        type: "calendar_event",
        title: busy.title,
        start: busy.start,
        end: busy.end,
      });
    }
  }

  return {
    status: conflicts.length > 0 ? "clash" : "free",
    conflicts,
  };
}

export interface BusyIntervalInput {
  start: string;
  end: string;
  title: string;
}
