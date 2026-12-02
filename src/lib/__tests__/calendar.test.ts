import { describe, expect, it } from "vitest";

import { buildGoogleCalendarUrl, buildIcsString } from "@/lib/calendar";

const HACKATHON = {
  title: "UM Tech Jam 2026",
  description: "24-hour hackathon at Dewan Kulif. Free entry.",
  location: "Universiti Malaya, Kuala Lumpur",
  event_start: "2026-12-12T09:00:00+08:00",
  event_end: "2026-12-13T17:00:00+08:00",
  registration_deadline: "2026-12-08T23:59:00+08:00",
};

describe("buildGoogleCalendarUrl", () => {
  it("builds a valid render URL with a T-24h 30-min reminder when a deadline exists", () => {
    const url = buildGoogleCalendarUrl(HACKATHON);
    expect(url).toMatch(/^https:\/\/calendar\.google\.com\/calendar\/render\?/);

    const parsed = new URL(url!);
    expect(parsed.searchParams.get("action")).toBe("TEMPLATE");
    expect(parsed.searchParams.get("text")).toBe("UM Tech Jam 2026");
    expect(parsed.searchParams.get("details")).toContain("hackathon");
    expect(parsed.searchParams.get("location")).toContain("Universiti Malaya");

    // deadline 2026-12-08T23:59+08:00 -> reminder 2026-12-07T15:59:00Z, 30 min
    const [start, end] = parsed.searchParams.get("dates")!.split("/");
    expect(start).toBe("20261207T155900Z");
    expect(end).toBe("20261207T162900Z");
  });

  it("uses the event window itself when there is no deadline", () => {
    const url = buildGoogleCalendarUrl({ ...HACKATHON, registration_deadline: null });
    const [start, end] = new URL(url!).searchParams.get("dates")!.split("/");
    expect(start).toBe("20261212T010000Z"); // 09:00+08:00
    expect(end).toBe("20261213T090000Z"); // 17:00+08:00
  });

  it("defaults a missing event_end to start + 2 hours", () => {
    const url = buildGoogleCalendarUrl({
      title: "Workshop",
      event_start: "2026-12-10T14:00:00+08:00",
      registration_deadline: null,
    });
    const [start, end] = new URL(url!).searchParams.get("dates")!.split("/");
    expect(start).toBe("20261210T060000Z");
    expect(end).toBe("20261210T080000Z");
  });

  it("returns null when there is neither deadline nor event start", () => {
    expect(buildGoogleCalendarUrl({ title: "Mystery poster" })).toBeNull();
  });
});

describe("buildIcsString", () => {
  it("produces valid VCALENDAR/VEVENT structure with T-24h and T-6h VALARMs", () => {
    const ics = buildIcsString(HACKATHON)!;

    expect(ics.startsWith("BEGIN:VCALENDAR")).toBe(true);
    expect(ics.endsWith("END:VCALENDAR")).toBe(true);
    expect(ics).toContain("VERSION:2.0");
    expect(ics).toContain("BEGIN:VEVENT");
    expect(ics).toContain("UID:");
    expect(ics).toContain("DTSTAMP:");
    // deadline-based reminder window
    expect(ics).toContain("DTSTART:20261207T155900Z");
    expect(ics).toContain("DTEND:20261207T162900Z");
    expect(ics).toContain("SUMMARY:UM Tech Jam 2026");
    expect(ics).toContain("LOCATION:Universiti Malaya\\, Kuala Lumpur");
    expect((ics.match(/BEGIN:VALARM/g) ?? []).length).toBe(2);
    expect(ics).toContain("TRIGGER:-PT24H");
    expect(ics).toContain("TRIGGER:-PT6H");
    // RFC 5545 line endings
    expect(ics).toContain("\r\n");
  });

  it("escapes newlines and commas in text fields", () => {
    const ics = buildIcsString({
      title: "Crew Gig",
      description: "Line 1\nLine 2, with; semicolon",
      event_start: "2026-12-10T14:00:00+08:00",
    })!;
    expect(ics).toContain("DESCRIPTION:Line 1\\nLine 2\\, with\\; semicolon");
    expect(ics).not.toMatch(/DESCRIPTION:[^\r\n]*\n[^\r\n]/);
  });

  it("falls back to the event window when only event_start exists", () => {
    const ics = buildIcsString({
      title: "Scholarship Talk",
      event_start: "2026-12-15T10:00:00+08:00",
    })!;
    expect(ics).toContain("DTSTART:20261215T020000Z");
    expect(ics).toContain("DTEND:20261215T040000Z"); // +2h default
  });

  it("returns null when there is no usable time", () => {
    expect(buildIcsString({ title: "No dates at all" })).toBeNull();
  });
});
