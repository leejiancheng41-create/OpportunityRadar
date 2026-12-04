import { createCipheriv, createDecipheriv, randomBytes } from "node:crypto";

import { DateTime } from "luxon";

import { MY_TIMEZONE } from "@/lib/clash";

const GOOGLE_AUTH_BASE = "https://accounts.google.com/o/oauth2/v2/auth";
const GOOGLE_TOKEN_URL = "https://oauth2.googleapis.com/token";
const GOOGLE_CALENDAR_API = "https://www.googleapis.com/calendar/v3";

export const GCAL_SCOPES = [
  "https://www.googleapis.com/auth/calendar.events",
  "https://www.googleapis.com/auth/calendar.readonly",
];

const RRULE_BYDAY_TO_ISO_WEEKDAY: Record<string, number> = {
  MO: 1,
  TU: 2,
  WE: 3,
  TH: 4,
  FR: 5,
  SA: 6,
  SU: 7,
};

export interface GcalEvent {
  id?: string;
  summary?: string;
  location?: string;
  start?: { dateTime?: string; date?: string; timeZone?: string };
  end?: { dateTime?: string; date?: string; timeZone?: string };
  recurrence?: string[];
}

export interface BusyInterval {
  start: string; // UTC ISO
  end: string; // UTC ISO
  title: string;
}

export interface CalendarEventInput {
  title: string;
  description?: string | null;
  location?: string | null;
  startIso: string;
  endIso: string | null;
}

// ---------------------------------------------------------------------------
// Encryption (AES-256-GCM, key = 64 hex chars = 32 bytes)
// ---------------------------------------------------------------------------

function encryptionKey(): Buffer {
  const hex = process.env.GOOGLE_TOKEN_ENCRYPTION_KEY;
  if (!hex || !/^[0-9a-fA-F]{64}$/.test(hex)) {
    throw new Error(
      "GOOGLE_TOKEN_ENCRYPTION_KEY must be a 64-character hex string (32 bytes)",
    );
  }
  return Buffer.from(hex, "hex");
}

/** AES-256-GCM encrypt; returns iv:authTag:ciphertext, all hex. */
export function encryptToken(plaintext: string): string {
  const iv = randomBytes(12);
  const cipher = createCipheriv("aes-256-gcm", encryptionKey(), iv);
  const encrypted = Buffer.concat([cipher.update(plaintext, "utf8"), cipher.final()]);
  return [
    iv.toString("hex"),
    cipher.getAuthTag().toString("hex"),
    encrypted.toString("hex"),
  ].join(":");
}

/** Decrypt a string produced by encryptToken; throws on tamper. */
export function decryptToken(payload: string): string {
  const [ivHex, tagHex, dataHex] = payload.split(":");
  if (!ivHex || !tagHex || !dataHex) {
    throw new Error("Malformed encrypted token payload");
  }
  const decipher = createDecipheriv(
    "aes-256-gcm",
    encryptionKey(),
    Buffer.from(ivHex, "hex"),
  );
  decipher.setAuthTag(Buffer.from(tagHex, "hex"));
  return Buffer.concat([
    decipher.update(Buffer.from(dataHex, "hex")),
    decipher.final(),
  ]).toString("utf8");
}

// ---------------------------------------------------------------------------
// OAuth
// ---------------------------------------------------------------------------

/**
 * Consent-screen URL (spec 4.6): offline access + prompt=consent so a
 * refresh token is always issued. `state` binds the dashboard token to a
 * random nonce carried through Google and verified in the callback.
 */
export function buildGoogleAuthUrl(dashboardToken: string): {
  url: string;
  state: string;
} {
  const nonce = randomBytes(16).toString("hex");
  const state = JSON.stringify({ token: dashboardToken, nonce });
  const params = new URLSearchParams({
    client_id: process.env.GOOGLE_OAUTH_CLIENT_ID ?? "",
    redirect_uri: getRedirectUri(),
    response_type: "code",
    scope: GCAL_SCOPES.join(" "),
    access_type: "offline",
    prompt: "consent",
    state,
  });
  return { url: `${GOOGLE_AUTH_BASE}?${params.toString()}`, state };
}

export function getRedirectUri(): string {
  return (
    process.env.GOOGLE_OAUTH_REDIRECT_URI ??
    `${process.env.NEXT_PUBLIC_APP_URL ?? ""}/api/auth/google/callback`
  );
}

export interface ParsedOAuthCallback {
  code: string;
  dashboardToken: string;
}

/** Validate the state blob round-tripped through Google. */
export function parseOAuthState(rawState: string): { token: string } | null {
  try {
    const parsed = JSON.parse(rawState) as { token?: string; nonce?: string };
    if (typeof parsed.token !== "string" || !parsed.token || !parsed.nonce) return null;
    return { token: parsed.token };
  } catch {
    return null;
  }
}

export interface TokenExchangeResult {
  refresh_token: string;
  access_token: string;
  expires_in: number;
}

/** Exchange an auth code for tokens at Google's token endpoint. */
export async function exchangeCodeForTokens(
  code: string,
  fetchImpl: typeof fetch = fetch,
): Promise<TokenExchangeResult> {
  const response = await fetchImpl(GOOGLE_TOKEN_URL, {
    method: "POST",
    headers: { "Content-Type": "application/x-www-form-urlencoded" },
    body: new URLSearchParams({
      code,
      client_id: process.env.GOOGLE_OAUTH_CLIENT_ID ?? "",
      client_secret: process.env.GOOGLE_OAUTH_CLIENT_SECRET ?? "",
      redirect_uri: getRedirectUri(),
      grant_type: "authorization_code",
    }),
  });
  if (!response.ok) {
    throw new Error(`Google token exchange failed: ${response.status}`);
  }
  const data = (await response.json()) as TokenExchangeResult & {
    refresh_token?: string;
  };
  if (!data.refresh_token) {
    throw new Error("Google did not return a refresh token");
  }
  return data as TokenExchangeResult;
}

// ---------------------------------------------------------------------------
// Access tokens (in-memory cache per server instance)
// ---------------------------------------------------------------------------

interface CachedToken {
  accessToken: string;
  expiresAtMs: number;
}

const accessTokenCache = new Map<string, CachedToken>();

export function clearAccessTokenCache(): void {
  accessTokenCache.clear();
}

/**
 * Get a valid access token for the stored encrypted refresh token, refreshing
 * via Google when missing/near-expiry and caching the result in memory.
 */
export async function getAccessToken(
  encryptedRefreshToken: string,
  fetchImpl: typeof fetch = fetch,
): Promise<string> {
  const cached = accessTokenCache.get(encryptedRefreshToken);
  if (cached && Date.now() < cached.expiresAtMs) return cached.accessToken;

  const response = await fetchImpl(GOOGLE_TOKEN_URL, {
    method: "POST",
    headers: { "Content-Type": "application/x-www-form-urlencoded" },
    body: new URLSearchParams({
      refresh_token: decryptToken(encryptedRefreshToken),
      client_id: process.env.GOOGLE_OAUTH_CLIENT_ID ?? "",
      client_secret: process.env.GOOGLE_OAUTH_CLIENT_SECRET ?? "",
      grant_type: "refresh_token",
    }),
  });
  if (!response.ok) {
    throw new Error(`Google token refresh failed: ${response.status}`);
  }
  const data = (await response.json()) as { access_token: string; expires_in: number };
  // Refresh 60s early to dodge clock skew.
  const expiresAtMs = Date.now() + (data.expires_in - 60) * 1000;
  accessTokenCache.set(encryptedRefreshToken, {
    accessToken: data.access_token,
    expiresAtMs,
  });
  return data.access_token;
}

/** True when a Google error means the refresh token is dead (user revoked). */
export function isInvalidGrant(status: number, message: string): boolean {
  if (status === 401) return true;
  return status === 400 && /invalid_grant/i.test(message);
}

// ---------------------------------------------------------------------------
// Calendar reads / writes
// ---------------------------------------------------------------------------

/**
 * Fetch one-off events overlapping [timeMin, timeMax) with singleEvents=true
 * (expands RRULEs), skipping all-day events without a dateTime.
 */
export async function getBusyIntervals(
  accessToken: string,
  calendarId: string,
  timeMinIso: string,
  timeMaxIso: string,
  fetchImpl: typeof fetch = fetch,
): Promise<BusyInterval[]> {
  const params = new URLSearchParams({
    timeMin: timeMinIso,
    timeMax: timeMaxIso,
    singleEvents: "true",
    orderBy: "startTime",
    maxResults: "250",
  });
  const response = await fetchImpl(
    `${GOOGLE_CALENDAR_API}/calendars/${encodeURIComponent(calendarId)}/events?${params}`,
    { headers: { Authorization: `Bearer ${accessToken}` } },
  );
  if (!response.ok) {
    throw new Error(`Google calendar list failed: ${response.status}`);
  }
  const data = (await response.json()) as { items?: GcalEvent[] };
  const busy: BusyInterval[] = [];
  for (const event of data.items ?? []) {
    const start = event.start?.dateTime;
    const end = event.end?.dateTime;
    if (!start || !end) continue; // skip all-day events — not precise busy blocks
    busy.push({ start, end, title: event.summary ?? "Busy" });
  }
  return busy;
}

/** Insert an event into the user's calendar (sendUpdates=none, spec 4.6). */
export async function insertCalendarEvent(
  accessToken: string,
  calendarId: string,
  event: CalendarEventInput,
  fetchImpl: typeof fetch = fetch,
): Promise<{ id: string; htmlLink: string | null }> {
  const start = DateTime.fromISO(event.startIso, { setZone: true });
  if (!start.isValid) throw new Error("Invalid event start time");
  const parsedEnd = event.endIso ? DateTime.fromISO(event.endIso, { setZone: true }) : null;
  const end =
    parsedEnd && parsedEnd.isValid && parsedEnd > start
      ? parsedEnd
      : start.plus({ hours: 1 });

  const response = await fetchImpl(
    `${GOOGLE_CALENDAR_API}/calendars/${encodeURIComponent(calendarId)}/events?sendUpdates=none`,
    {
      method: "POST",
      headers: {
        Authorization: `Bearer ${accessToken}`,
        "Content-Type": "application/json",
      },
      body: JSON.stringify({
        summary: event.title,
        description: event.description ?? undefined,
        location: event.location ?? undefined,
        start: { dateTime: start.toISO(), timeZone: MY_TIMEZONE },
        end: { dateTime: end.toISO(), timeZone: MY_TIMEZONE },
      }),
    },
  );
  if (!response.ok) {
    throw new Error(`Google calendar insert failed: ${response.status}`);
  }
  const data = (await response.json()) as { id: string; htmlLink?: string };
  return { id: data.id, htmlLink: data.htmlLink ?? null };
}

// ---------------------------------------------------------------------------
// Timetable import: GCal events → timetable_slots
// ---------------------------------------------------------------------------


export interface ImportedSlot {
  course_code: string;
  course_name: string | null;
  day_of_week: number;
  start_time: string; // HH:MM:00 local MY
  end_time: string;
  venue: string | null;
}

/**
 * Extract a course code like "WIA2007" from an event title, else null.
 */
export function extractCourseCode(title: string): string | null {
  const match = /\b([A-Z]{2,4}\s?\d{4})\b/.exec(title.toUpperCase());
  return match ? match[1].replace(/\s+/g, "") : null;
}

/**
 * Convert an RRULE string's BYDAY into ISO day-of-week numbers.
 * Handles "FREQ=WEEKLY;BYDAY=MO,WE" and multi-day rules. Returns [] when the
 * rule is not weekly (or has no BYDAY we can map).
 */
export function rruleByDayToWeekdays(rrule: string): number[] {
  const upper = rrule.toUpperCase();
  if (!upper.includes("FREQ=WEEKLY")) return [];
  const bydayMatch = /BYDAY=([A-Z,]+)/.exec(upper);
  if (!bydayMatch) return [];
  return bydayMatch[1]
    .split(",")
    .map((day) => RRULE_BYDAY_TO_ISO_WEEKDAY[day])
    .filter((day): day is number => typeof day === "number");
}

/** A class series candidate: same course code + weekday + start/end time. */
interface ClassSeriesKey {
  courseCode: string;
  dayOfWeek: number;
  startTime: string;
  endTime: string;
}

/**
 * Convert Google Calendar events into weekly timetable slots (spec 4.6).
 * Two sources feed the timetable:
 * 1. Weekly-recurring events with an RRULE BYDAY (classic manually-created classes).
 * 2. Series of repeated one-off events — e.g. Google Classroom syncs each
 *    class instance separately — where the same course code appears on the
 *    same weekday at the same time at least MIN_SERIES_OCCURRENCES times.
 * All times are expressed in Asia/Kuala_Lumpur wall time.
 */
export function convertEventsToSlots(events: GcalEvent[]): ImportedSlot[] {
  const slots: ImportedSlot[] = [];
  const series = new Map<string, { key: ClassSeriesKey; count: number; title: string; venue: string | null }>();

  for (const event of events) {
    const startIso = event.start?.dateTime;
    const endIso = event.end?.dateTime;
    if (!startIso || !endIso) continue;

    const start = DateTime.fromISO(startIso, { setZone: true }).setZone(MY_TIMEZONE);
    const end = DateTime.fromISO(endIso, { setZone: true }).setZone(MY_TIMEZONE);
    if (!start.isValid || !end.isValid || end <= start) continue;

    const title = (event.summary ?? "").trim();
    const courseCode = extractCourseCode(title);
    if (!courseCode) continue; // keep only events whose title matches course patterns

    const venue = event.location?.trim() || null;
    const startTime = start.toFormat("HH:mm:ss");
    const endTime = end.toFormat("HH:mm:ss");

    // Source 1: real weekly RRULE — import directly per BYDAY.
    const days = (event.recurrence ?? [])
      .flatMap((rule) => rruleByDayToWeekdays(rule))
      .filter((day, index, all) => all.indexOf(day) === index)
      .sort((a, b) => a - b);
    if (days.length > 0) {
      for (const day of days) {
        slots.push({
          course_code: courseCode,
          course_name: title || null,
          day_of_week: day,
          start_time: startTime,
          end_time: endTime,
          venue,
        });
      }
      continue;
    }

    // Source 2: accumulate one-off occurrences into series candidates.
    const key = `${courseCode}|${start.weekday}|${startTime}|${endTime}`;
    const existing = series.get(key);
    if (existing) existing.count += 1;
    else
      series.set(key, {
        key: { courseCode, dayOfWeek: start.weekday, startTime, endTime },
        count: 1,
        title,
        venue,
      });
  }

  // Emit series that repeat enough times to look like a weekly class.
  for (const { key, count, title, venue } of series.values()) {
    if (count < MIN_SERIES_OCCURRENCES) continue;
    slots.push({
      course_code: key.courseCode,
      course_name: title || null,
      day_of_week: key.dayOfWeek,
      start_time: key.startTime,
      end_time: key.endTime,
      venue,
    });
  }
  return slots;
}

const MIN_SERIES_OCCURRENCES = 2;

/**
 * List the user's actual events in [timeMin, timeMax) with RRULEs expanded
 * (singleEvents=true) — real occurrences on their real dates, including
 * skipped weeks, make-up classes, and one-off commitments.
 */
export async function listEventsInRange(
  accessToken: string,
  calendarId: string,
  timeMinIso: string,
  timeMaxIso: string,
  fetchImpl: typeof fetch = fetch,
): Promise<GcalEvent[]> {
  const params = new URLSearchParams({
    timeMin: timeMinIso,
    timeMax: timeMaxIso,
    singleEvents: "true",
    orderBy: "startTime",
    maxResults: "250",
  });
  const response = await fetchImpl(
    `${GOOGLE_CALENDAR_API}/calendars/${encodeURIComponent(calendarId)}/events?${params}`,
    { headers: { Authorization: `Bearer ${accessToken}` } },
  );
  if (!response.ok) {
    throw new Error(`Google calendar list failed: ${response.status}`);
  }
  const data = (await response.json()) as { items?: GcalEvent[] };
  return data.items ?? [];
}
