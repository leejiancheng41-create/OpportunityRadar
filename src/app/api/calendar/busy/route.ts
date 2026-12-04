import { NextRequest, NextResponse } from "next/server";
import { DateTime } from "luxon";

import { getUserByDashboardToken } from "@/lib/dashboard";
import {
  getAccessToken,
  getBusyIntervals,
  isInvalidGrant,
  type BusyInterval,
} from "@/lib/google-calendar";
import { getSupabaseAdminClient } from "@/lib/supabase";
import type { UserRow } from "@/types/database";

export const runtime = "nodejs";

/**
 * POST /api/calendar/busy — body { token, start, end } (spec 4.6). Returns
 * the user's one-off busy intervals over the poster's event window so the
 * client can run the merged clash check before inserting into GCal.
 */
export async function POST(request: NextRequest) {
  let body: { token?: string; start?: string; end?: string };
  try {
    body = (await request.json()) as { token?: string; start?: string; end?: string };
  } catch {
    return NextResponse.json({ error: "Expected JSON body" }, { status: 400 });
  }
  if (!body.token || !body.start) {
    return NextResponse.json({ error: "Missing token or start" }, { status: 400 });
  }

  const supabase = getSupabaseAdminClient();
  try {
    const user = await getUserByDashboardToken(supabase, body.token);
    if (!user) {
      return NextResponse.json({ error: "Invalid dashboard token" }, { status: 404 });
    }

    const accessToken = await getAccessTokenOr401(supabase, user);
    if (accessToken instanceof NextResponse) return accessToken;

    const start = DateTime.fromISO(body.start, { setZone: true });
    if (!start.isValid) {
      return NextResponse.json({ error: "Invalid start time" }, { status: 400 });
    }
    const parsedEnd = body.end ? DateTime.fromISO(body.end, { setZone: true }) : null;
    const end =
      parsedEnd && parsedEnd.isValid && parsedEnd > start
        ? parsedEnd
        : start.plus({ days: 1 });

    const busy = await getBusyIntervals(
      accessToken,
      user.google_calendar_id ?? "primary",
      start.toISO() as string,
      end.toISO() as string,
    );
    return NextResponse.json({ busy: busy satisfies BusyInterval[] });
  } catch (error) {
    const message = error instanceof Error ? error.message : "Busy lookup failed";
    console.error("[gcal] busy failed:", message);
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
