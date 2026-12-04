import { NextRequest, NextResponse } from "next/server";

import { getUserByDashboardToken } from "@/lib/dashboard";
import {
  getAccessToken,
  insertCalendarEvent,
  isInvalidGrant,
  type CalendarEventInput,
} from "@/lib/google-calendar";
import { getSupabaseAdminClient } from "@/lib/supabase";
import type { UserRow } from "@/types/database";

export const runtime = "nodejs";

/**
 * POST /api/calendar/add-event — body { token, title, start, end?, description?, location? }
 * (spec 4.6). Inserts the poster's event (or T-24h deadline reminder) into the
 * user's primary calendar. The conflict popup decision happens client-side;
 * this endpoint just writes.
 */
export async function POST(request: NextRequest) {
  let body: {
    token?: string;
    title?: string;
    start?: string;
    end?: string;
    description?: string;
    location?: string;
  };
  try {
    body = await request.json();
  } catch {
    return NextResponse.json({ error: "Expected JSON body" }, { status: 400 });
  }
  if (!body.token || !body.title || !body.start) {
    return NextResponse.json(
      { error: "Missing token, title, or start" },
      { status: 400 },
    );
  }

  const supabase = getSupabaseAdminClient();
  try {
    const user = await getUserByDashboardToken(supabase, body.token);
    if (!user) {
      return NextResponse.json({ error: "Invalid dashboard token" }, { status: 404 });
    }

    const accessToken = await getAccessTokenOr401(supabase, user);
    if (accessToken instanceof NextResponse) return accessToken;

    const event: CalendarEventInput = {
      title: body.title,
      description: body.description ?? null,
      location: body.location ?? null,
      startIso: body.start,
      endIso: body.end ?? null,
    };
    const inserted = await insertCalendarEvent(
      accessToken,
      user.google_calendar_id ?? "primary",
      event,
    );
    return NextResponse.json({ event: inserted });
  } catch (error) {
    const message = error instanceof Error ? error.message : "Insert failed";
    console.error("[gcal] add-event failed:", message);
    return NextResponse.json({ error: message }, { status: 500 });
  }
}

async function getAccessTokenOr401(
  supabase: ReturnType<typeof getSupabaseAdminClient>,
  user: UserRow,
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
}
