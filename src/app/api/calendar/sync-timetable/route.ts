import { NextRequest, NextResponse } from "next/server";
import { DateTime } from "luxon";

import { getUserByDashboardToken } from "@/lib/dashboard";
import {
  convertEventsToSlots,
  getAccessToken,
  isInvalidGrant,
  type ImportedSlot,
} from "@/lib/google-calendar";
import { getSupabaseAdminClient } from "@/lib/supabase";
import type { UserRow } from "@/types/database";

export const runtime = "nodejs";

const SEMESTER_MONTHS_BACK = 3;
const SEMESTER_MONTHS_FORWARD = 6;

/**
 * POST /api/calendar/sync-timetable — body { token } (spec 4.6). Fetches the
 * user's primary calendar over the current semester window and returns a
 * preview of course-like recurring events as timetable slots. The user
 * confirms before the client replaces their slots via PUT /api/timetable/[token].
 */
export async function POST(request: NextRequest) {
  let body: { token?: string };
  try {
    body = (await request.json()) as { token?: string };
  } catch {
    return NextResponse.json({ error: "Expected JSON body" }, { status: 400 });
  }
  if (!body.token) {
    return NextResponse.json({ error: "Missing token" }, { status: 400 });
  }

  const supabase = getSupabaseAdminClient();
  try {
    const user = await getUserByDashboardToken(supabase, body.token);
    if (!user) {
      return NextResponse.json({ error: "Invalid dashboard token" }, { status: 404 });
    }

    const accessToken = await getAccessTokenOr401(supabase, user, request.nextUrl.origin, body.token);
    if (accessToken instanceof NextResponse) return accessToken;

    const now = DateTime.now();
    const timeMin = now.minus({ months: SEMESTER_MONTHS_BACK }).toISO();
    const timeMax = now.plus({ months: SEMESTER_MONTHS_FORWARD }).toISO();
    if (!timeMin || !timeMax) {
      return NextResponse.json({ error: "Could not compute semester window" }, { status: 500 });
    }

    // singleEvents=true expands RRULEs; convertEventsToSlots re-reads the raw
    // recurrence from the event list, so request without expansion for import.
    const calendarId = user.google_calendar_id ?? "primary";
    const events = await listEventsRaw(accessToken, calendarId, timeMin, timeMax);
    const slots = convertEventsToSlots(events);

    return NextResponse.json({ slots: slots satisfies ImportedSlot[] });
  } catch (error) {
    const message = error instanceof Error ? error.message : "Timetable sync failed";
    console.error("[gcal] sync-timetable failed:", message);
    return NextResponse.json({ error: message }, { status: 500 });
  }
}

/** Shared 401-on-dead-refresh-token handling. */
async function getAccessTokenOr401(
  supabase: ReturnType<typeof getSupabaseAdminClient>,
  user: UserRow,
  origin: string,
  token: string,
): Promise<string | NextResponse> {
  if (!user.google_calendar_connected || !user.google_refresh_token_encrypted) {
    return NextResponse.json(
      { error: "Google Calendar is not connected", reconnect: true },
      { status: 401 },
    );
  }
  try {
    return await getAccessToken(user.google_refresh_token_encrypted);
  } catch (error) {
    const message = error instanceof Error ? error.message : String(error);
    if (isInvalidGrant(401, message) || isInvalidGrant(400, message)) {
      // Refresh token revoked → auto-disconnect, surface reconnect UI.
      await supabase
        .schema("public")
        .from("users")
        .update({
          google_calendar_connected: false,
          google_refresh_token_encrypted: null,
          google_calendar_id: null,
          updated_at: new Date().toISOString(),
        })
        .eq("id", user.id);
      return NextResponse.json(
        {
          error: "Google access was revoked — reconnect your calendar.",
          reconnect: true,
        },
        { status: 401 },
      );
    }
    throw new Error(message);
  }
}

/** List events without RRULE expansion so convertEventsToSlots can read recurrence. */
async function listEventsRaw(
  accessToken: string,
  calendarId: string,
  timeMin: string,
  timeMax: string,
): Promise<Parameters<typeof convertEventsToSlots>[0]> {
  const params = new URLSearchParams({
    timeMin,
    timeMax,
    maxResults: "250",
  });
  const response = await fetch(
    `https://www.googleapis.com/calendar/v3/calendars/${encodeURIComponent(calendarId)}/events?${params}`,
    { headers: { Authorization: `Bearer ${accessToken}` } },
  );
  if (!response.ok) {
    throw new Error(`Google calendar list failed: ${response.status}`);
  }
  const data = (await response.json()) as { items?: Parameters<typeof convertEventsToSlots>[0] };
  return data.items ?? [];
}
