import { DateTime } from "luxon";

export interface CalendarEventInput {
  title: string;
  description?: string | null;
  location?: string | null;
  /** ISO timestamps with any offset; rendered as UTC in outputs. */
  event_start?: string | null;
  event_end?: string | null;
  registration_deadline?: string | null;
}

const GCAL_RENDER_BASE = "https://calendar.google.com/calendar/render";

/**
 * Build a 1-tap Google Calendar quick-add URL (spec 4.4).
 * - If a registration_deadline exists: a 30-min reminder event at T-24h before it.
 * - Else if the event itself exists: the event window (end defaults to start + 2h).
 */
export function buildGoogleCalendarUrl(event: CalendarEventInput): string | null {
  const { text, details, location, start, end } = resolveEventWindow(event);
  if (!start || !end) return null;

  const params = new URLSearchParams();
  params.set("action", "TEMPLATE");
  params.set("text", text);
  // GCal expects UTC "YYYYMMDDTHHMMSSZ" (or local with ctz); UTC is offset-safe.
  params.set("dates", `${formatGcalUtc(start)}/${formatGcalUtc(end)}`);
  if (details) params.set("details", details);
  if (location) params.set("location", location);

  return `${GCAL_RENDER_BASE}?${params.toString()}`;
}

/**
 * Generate an RFC 5545 .ics file string with VALARM reminders at T-24h and
 * T-6h (spec 4.4). Returns null when the event has no usable time.
 */
export function buildIcsString(event: CalendarEventInput): string | null {
  const { text, details, location, start, end } = resolveEventWindow(event);
  if (!start || !end) return null;

  const lines: string[] = [
    "BEGIN:VCALENDAR",
    "VERSION:2.0",
    "PRODID:-//OpportunityRadar//Poster Reminder//EN",
    "CALSCALE:GREGORIAN",
    "METHOD:PUBLISH",
    "BEGIN:VEVENT",
    `UID:${generateIcsUid(start)}`,
    `DTSTAMP:${formatIcsUtc(DateTime.utc())}`,
    `DTSTART:${formatIcsUtc(start)}`,
    `DTEND:${formatIcsUtc(end)}`,
    ...escapeIcsText("SUMMARY", text),
    ...escapeIcsText("DESCRIPTION", details ?? ""),
    ...escapeIcsText("LOCATION", location ?? ""),
    "BEGIN:VALARM",
    "ACTION:DISPLAY",
    ...escapeIcsText("DESCRIPTION", text),
    "TRIGGER:-PT24H",
    "END:VALARM",
    "BEGIN:VALARM",
    "ACTION:DISPLAY",
    ...escapeIcsText("DESCRIPTION", text),
    "TRIGGER:-PT6H",
    "END:VALARM",
    "END:VEVENT",
    "END:VCALENDAR",
  ];

  // RFC 5545 requires CRLF line endings.
  return lines.join("\r\n");
}

interface EventWindow {
  text: string;
  details?: string;
  location?: string;
  start: DateTime | null;
  end: DateTime | null;
}

function resolveEventWindow(event: CalendarEventInput): EventWindow {
  const deadline = event.registration_deadline
    ? DateTime.fromISO(event.registration_deadline, { setZone: true })
    : null;
  const eventStart = event.event_start
    ? DateTime.fromISO(event.event_start, { setZone: true })
    : null;

  let start: DateTime | null = null;
  let end: DateTime | null = null;

  if (deadline && deadline.isValid) {
    // 30-min reminder event at T-24h before the deadline.
    start = deadline.minus({ hours: 24 });
    end = start.plus({ minutes: 30 });
  } else if (eventStart && eventStart.isValid) {
    const eventEnd = event.event_end
      ? DateTime.fromISO(event.event_end, { setZone: true })
      : null;
    start = eventStart;
    end =
      eventEnd && eventEnd.isValid && eventEnd > eventStart
        ? eventEnd
        : eventStart.plus({ hours: 2 }); // poster default per spec 4.2
  }

  return {
    text: event.title,
    details: event.description ?? undefined,
    location: event.location ?? undefined,
    start: start && start.isValid ? start.setZone("utc") : null,
    end: end && end.isValid ? end.setZone("utc") : null,
  };
}

function formatGcalUtc(dt: DateTime): string {
  return dt.toUTC().toFormat("yyyyMMdd'T'HHmmss'Z'");
}

function formatIcsUtc(dt: DateTime): string {
  return dt.toUTC().toFormat("yyyyMMdd'T'HHmmss'Z'");
}

function generateIcsUid(start: DateTime): string {
  return `${formatIcsUtc(start)}-${Math.random().toString(36).slice(2, 10)}@opportunityradar`;
}

/** RFC 5545 text escaping, split into folded-width-safe single lines. */
function escapeIcsText(key: string, value: string): string[] {
  const escaped = value
    .replace(/\\/g, "\\\\")
    .replace(/;/g, "\\;")
    .replace(/,/g, "\\,")
    .replace(/\r\n|\r|\n/g, "\\n");
  return [`${key}:${escaped}`];
}
