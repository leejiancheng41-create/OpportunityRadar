import { beforeEach, describe, expect, it, vi } from "vitest";

import {
  buildGoogleAuthUrl,
  convertEventsToSlots,
  decryptToken,
  encryptToken,
  extractCourseCode,
  exchangeCodeForTokens,
  getAccessToken,
  getBusyIntervals,
  insertCalendarEvent,
  isInvalidGrant,
  parseOAuthState,
  rruleByDayToWeekdays,
} from "@/lib/google-calendar";

beforeEach(() => {
  vi.unstubAllEnvs();
  vi.stubEnv("GOOGLE_OAUTH_CLIENT_ID", "test-client-id.apps.googleusercontent.com");
  vi.stubEnv("GOOGLE_OAUTH_CLIENT_SECRET", "test-secret");
  vi.stubEnv(
    "GOOGLE_OAUTH_REDIRECT_URI",
    "https://example.vercel.app/api/auth/google/callback",
  );
  vi.stubEnv(
    "GOOGLE_TOKEN_ENCRYPTION_KEY",
    "a".repeat(64),
  );
  vi.restoreAllMocks();
});

function jsonResponse(body: unknown, status = 200): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: { "Content-Type": "application/json" },
  });
}

describe("OAuth URL builder", () => {
  it("includes calendar scopes, offline access, consent prompt, and state", () => {
    const { url, state } = buildGoogleAuthUrl("demojudge2026");
    expect(url).toContain("client_id=test-client-id");
    expect(url).toContain("redirect_uri=" + encodeURIComponent("https://example.vercel.app/api/auth/google/callback"));
    expect(url).toContain(`scope=${encodeURIComponent("https://www.googleapis.com/auth/calendar.events")}`);
    expect(url).toContain(encodeURIComponent("https://www.googleapis.com/auth/calendar.readonly"));
    expect(url).toContain("access_type=offline");
    expect(url).toContain("prompt=consent");
    const parsed = parseOAuthState(state);
    expect(parsed?.token).toBe("demojudge2026");
  });

  it("rejects tampered/garbage state", () => {
    expect(parseOAuthState("not-json")).toBeNull();
    expect(parseOAuthState(JSON.stringify({ token: "" }))).toBeNull();
  });
});

describe("token encryption round-trip", () => {
  it("encrypts and decrypts a refresh token", () => {
    const encrypted = encryptToken("1//0g-very-secret-refresh-token");
    expect(encrypted).not.toContain("very-secret");
    expect(encrypted.split(":")).toHaveLength(3);
    expect(decryptToken(encrypted)).toBe("1//0g-very-secret-refresh-token");
  });

  it("produces different ciphertext per call (random IV)", () => {
    expect(encryptToken("same")).not.toBe(encryptToken("same"));
  });

  it("throws on wrong-size key", () => {
    vi.stubEnv("GOOGLE_TOKEN_ENCRYPTION_KEY", "tooshort");
    expect(() => encryptToken("x")).toThrow(/64-character hex/);
  });

  it("detects invalid_grant conditions", () => {
    expect(isInvalidGrant(401, "")).toBe(true);
    expect(isInvalidGrant(400, '{"error": "invalid_grant"}')).toBe(true);
    expect(isInvalidGrant(400, "other")).toBe(false);
    expect(isInvalidGrant(500, "")).toBe(false);
  });
});

describe("code → token exchange", () => {
  it("posts to Google with client credentials and returns tokens", async () => {
    const fetchMock = vi.fn().mockResolvedValue(
      jsonResponse({
        access_token: "at",
        refresh_token: "rt",
        expires_in: 3600,
      }),
    );
    const result = await exchangeCodeForTokens("authcode-123", fetchMock);
    expect(result.refresh_token).toBe("rt");
    const [url, init] = fetchMock.mock.calls[0];
    expect(url).toBe("https://oauth2.googleapis.com/token");
    const body = init.body as URLSearchParams;
    expect(body.get("code")).toBe("authcode-123");
    expect(body.get("grant_type")).toBe("authorization_code");
    expect(body.get("redirect_uri")).toContain("/api/auth/google/callback");
  });

  it("throws when Google omits the refresh token", async () => {
    const fetchMock = vi
      .fn()
      .mockResolvedValue(jsonResponse({ access_token: "at", expires_in: 3600 }));
    await expect(exchangeCodeForTokens("code", fetchMock)).rejects.toThrow(
      /refresh token/,
    );
  });
});

describe("access token refresh with in-memory cache", () => {
  it("refreshes once and caches, then serves from cache", async () => {
    const fetchMock = vi
      .fn()
      .mockResolvedValue(jsonResponse({ access_token: "tok1", expires_in: 3600 }));
    const encrypted = encryptToken("refresh-abc");

    expect(await getAccessToken(encrypted, fetchMock)).toBe("tok1");
    expect(await getAccessToken(encrypted, fetchMock)).toBe("tok1");
    expect(fetchMock).toHaveBeenCalledTimes(1);
  });

  it("caches per refresh token", async () => {
    const fetchMock = vi
      .fn()
      .mockImplementation(async (_url, init) => {
        const body = (init as RequestInit).body as URLSearchParams;
        return jsonResponse({ access_token: `tok-${body.get("refresh_token")}`, expires_in: 3600 });
      });
    const encryptedA = encryptToken("refresh-a");
    const encryptedB = encryptToken("refresh-b");
    await getAccessToken(encryptedA, fetchMock);
    await getAccessToken(encryptedB, fetchMock);
    expect(fetchMock).toHaveBeenCalledTimes(2);
  });
});

describe("getBusyIntervals", () => {
  it("fetches with singleEvents=true and skips all-day events", async () => {
    const fetchMock = vi.fn().mockResolvedValue(
      jsonResponse({
        items: [
          {
            id: "e1",
            summary: "Dentist",
            start: { dateTime: "2026-12-10T09:00:00+08:00" },
            end: { dateTime: "2026-12-10T10:00:00+08:00" },
          },
          {
            id: "allday",
            summary: "Holiday",
            start: { date: "2026-12-11" },
            end: { date: "2026-12-12" },
          },
        ],
      }),
    );
    const busy = await getBusyIntervals(
      "token",
      "primary",
      "2026-12-01T00:00:00Z",
      "2026-12-31T00:00:00Z",
      fetchMock,
    );
    expect(busy).toHaveLength(1);
    expect(busy[0]).toEqual({
      start: "2026-12-10T09:00:00+08:00",
      end: "2026-12-10T10:00:00+08:00",
      title: "Dentist",
    });
    const calledUrl = fetchMock.mock.calls[0][0] as string;
    expect(calledUrl).toContain("singleEvents=true");
    expect(calledUrl).toContain("timeMin=2026-12-01");
  });
});

describe("insertCalendarEvent", () => {
  it("posts event body with sendUpdates=none and defaults 1h end", async () => {
    const fetchMock = vi
      .fn()
      .mockResolvedValue(jsonResponse({ id: "ev1", htmlLink: "https://cal/ev1" }));
    const result = await insertCalendarEvent(
      "token",
      "primary",
      {
        title: "UM Tech Jam",
        description: "Hackathon",
        location: "DK1",
        startIso: "2026-12-10T14:30:00+08:00",
        endIso: null,
      },
      fetchMock,
    );
    expect(result.id).toBe("ev1");
    const [url, init] = fetchMock.mock.calls[0];
    expect(url).toContain("sendUpdates=none");
    const body = JSON.parse(init.body as string);
    expect(body.summary).toBe("UM Tech Jam");
    expect(body.start.timeZone).toBe("Asia/Kuala_Lumpur");
    expect(body.start.dateTime).toBe("2026-12-10T14:30:00.000+08:00");
    expect(body.end.dateTime).toBe("2026-12-10T15:30:00.000+08:00");
  });
});

describe("RRULE → timetable slots", () => {
  it("maps BYDAY to ISO weekdays", () => {
    expect(rruleByDayToWeekdays("RRULE:FREQ=WEEKLY;BYDAY=MO,WE")).toEqual([1, 3]);
    expect(rruleByDayToWeekdays("RRULE:FREQ=WEEKLY;BYDAY=TH")).toEqual([4]);
    expect(rruleByDayToWeekdays("RRULE:FREQ=WEEKLY;BYDAY=SA,SU")).toEqual([6, 7]);
  });

  it("ignores non-weekly rules", () => {
    expect(rruleByDayToWeekdays("RRULE:FREQ=DAILY;BYDAY=MO")).toEqual([]);
  });

  it("converts a recurring class event to MY-time slots", () => {
    const slots = convertEventsToSlots([
      {
        summary: "WIA2007 Mobile App Dev Lab",
        location: "Lab B",
        recurrence: ["RRULE:FREQ=WEEKLY;BYDAY=TH"],
        start: { dateTime: "2026-12-03T14:00:00+08:00" },
        end: { dateTime: "2026-12-03T16:00:00+08:00" },
      },
    ]);
    expect(slots).toEqual([
      {
        course_code: "WIA2007",
        course_name: "WIA2007 Mobile App Dev Lab",
        day_of_week: 4,
        start_time: "14:00:00",
        end_time: "16:00:00",
        venue: "Lab B",
      },
    ]);
  });

  it("expands multi-day BYDAY into one slot per day", () => {
    const slots = convertEventsToSlots([
      {
        summary: "WIA1005 Programming",
        recurrence: ["RRULE:FREQ=WEEKLY;BYDAY=MO,WE"],
        start: { dateTime: "2026-12-01T09:00:00+08:00" },
        end: { dateTime: "2026-12-01T11:00:00+08:00" },
      },
    ]);
    expect(slots.map((s) => s.day_of_week)).toEqual([1, 3]);
  });

  it("converts a UTC-scheduled class into MY wall time (+8)", () => {
    const slots = convertEventsToSlots([
      {
        summary: "WIA3001 Networks",
        recurrence: ["RRULE:FREQ=WEEKLY;BYDAY=TU"],
        start: { dateTime: "2026-12-02T06:00:00Z" },
        end: { dateTime: "2026-12-02T08:00:00Z" },
      },
    ]);
    expect(slots[0].start_time).toBe("14:00:00");
    expect(slots[0].end_time).toBe("16:00:00");
  });

  it("skips non-recurring and non-course events", () => {
    const slots = convertEventsToSlots([
      {
        summary: "Gym session",
        start: { dateTime: "2026-12-01T08:00:00+08:00" },
        end: { dateTime: "2026-12-01T09:00:00+08:00" },
      },
      {
        summary: "WIA2007 Lab (no rrule field but has recurrence empty)",
        recurrence: [],
        start: { dateTime: "2026-12-01T08:00:00+08:00" },
        end: { dateTime: "2026-12-01T09:00:00+08:00" },
      },
    ]);
    expect(slots).toEqual([]);
  });

  it("detects a class series from repeated one-off events (Google Classroom style)", () => {
    // Same course, Thursday 16:00-18:00, three separate weekly instances
    const thursdays = ["2026-11-26", "2026-12-03", "2026-12-10"];
    const slots = convertEventsToSlots([
      ...thursdays.map((date) => ({
        summary: "WIA2007 - MOBILE APPLICATION DEVELOPMENT (5)",
        start: { dateTime: `${date}T16:00:00+08:00` },
        end: { dateTime: `${date}T18:00:00+08:00` },
      })),
      // a different-time instance of the same course must NOT merge in
      {
        summary: "WIA2007 - MOBILE APPLICATION DEVELOPMENT (5)",
        start: { dateTime: "2026-11-27T08:00:00+08:00" },
        end: { dateTime: "2026-11-27T10:00:00+08:00" },
      },
      // a one-off single occurrence is dropped
      {
        summary: "WIA1005 - PROGRAMMING (2)",
        start: { dateTime: "2026-12-01T09:00:00+08:00" },
        end: { dateTime: "2026-12-01T11:00:00+08:00" },
      },
    ]);
    expect(slots).toHaveLength(1);
    expect(slots[0]).toMatchObject({
      course_code: "WIA2007",
      day_of_week: 4,
      start_time: "16:00:00",
      end_time: "18:00:00",
    });
  });

  it("extracts course codes with optional space", () => {
    expect(extractCourseCode("WIA2007 Mobile App Dev")).toBe("WIA2007");
    expect(extractCourseCode("Lab: WIA 2007")).toBe("WIA2007");
    expect(extractCourseCode("Lunch with dean")).toBeNull();
  });
});
