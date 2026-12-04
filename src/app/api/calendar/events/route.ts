import { NextRequest, NextResponse } from "next/server";
import { DateTime } from "luxon";

import { getUserByDashboardToken } from "@/lib/dashboard";
import { getAccessToken, isInvalidGrant, listEventsInRange } from "@/lib/google-calendar";
import { getSupabaseAdminClient } from "@/lib/supabase";

export const runtime = "nodejs";

/**
 * POST /api/calendar/events — body { token, start, end } (spec 4.6, month
 * view). Returns the user's REAL calendar events in the window with RRULEs
 * expanded, so the month calendar shows actual occurrences per date instead
 * of a uniform weekly projection.
 */
export async function POST(request: NextRequest) {
  let body: { token?: string; start?: string; end?: string };
  try {
    body = await request.json();
  } catch {
    return NextResponse.json({ error: "Expected JSON body" }, { status: 400 });
  }
  if (!body.token || !body.start || !body.end) {
    return NextResponse.json({ error: "Missing token, start, or end" }, { status: 400 });
  }

  const supabase = getSupabaseAdminClient();
  try {
    const user = await getUserByDashboardToken(supabase, body.token);
    if (!user) {
      return NextResponse.json({ error: "Invalid dashboard token" }, { status: 404 });
    }
    if (!user.google_calendar_connected || !user.google_refresh_token_encrypted) {
      // Not connected is not an error — the UI falls back to weekly slots.
      return NextResponse.json({ events: [], connected: false });
    }

    let accessToken: string;
    try {
      accessToken = await getAccessToken(user.google_refresh_token_encrypted);
    } catch (error) {
      const message = error instanceof Error ? error.message : String(error);
      if (isInvalidGrant(401, message) || isInvalidGrant(400, message)) {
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
          { error: "Google access was revoked — reconnect your calendar.", reconnect: true },
          { status: 401 },
        );
      }
      throw new Error(message);
    }

    const events = await listEventsInRange(
      accessToken,
      user.google_calendar_id ?? "primary",
      body.start,
      body.end,
    );

    // Flatten to just what the month calendar needs, in MY local dates.
    const items = events
      .map((event) => {
        const start = event.start?.dateTime ? DateTime.fromISO(event.start.dateTime, { setZone: true }) : null;
        const end = event.end?.dateTime ? DateTime.fromISO(event.end.dateTime, { setZone: true }) : null;
        if (!start?.isValid) return null; // skip all-day events for the busy view
        return {
          title: event.summary ?? "Busy",
          date: start.setZone("Asia/Kuala_Lumpur").toFormat("yyyy-MM-dd"),
          startTime: start.setZone("Asia/Kuala_Lumpur").toFormat("HH:mm"),
          endTime: end?.isValid ? end.setZone("Asia/Kuala_Lumpur").toFormat("HH:mm") : null,
        };
      })
      .filter((item): item is NonNullable<typeof item> => item !== null);

    return NextResponse.json({ events: items, connected: true });
  } catch (error) {
    const message = error instanceof Error ? error.message : "Calendar lookup failed";
    console.error("[gcal] events failed:", message);
    return NextResponse.json({ error: message }, { status: 500 });
  }
}
