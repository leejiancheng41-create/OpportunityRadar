import { NextRequest, NextResponse } from "next/server";

import { getUserByDashboardToken } from "@/lib/dashboard";
import { clearAccessTokenCache } from "@/lib/google-calendar";
import { getSupabaseAdminClient } from "@/lib/supabase";

export const runtime = "nodejs";

/**
 * POST /api/auth/google/disconnect — body { token }. Deletes stored tokens
 * and flips the connected flag (spec 4.6).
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

    const { error } = await supabase
      .schema("public")
      .from("users")
      .update({
        google_calendar_connected: false,
        google_refresh_token_encrypted: null,
        google_calendar_id: null,
        updated_at: new Date().toISOString(),
      })
      .eq("id", user.id);
    if (error) throw new Error(error.message);

    clearAccessTokenCache();
    return NextResponse.json({ connected: false });
  } catch (error) {
    const message = error instanceof Error ? error.message : "Disconnect failed";
    console.error("[gcal] disconnect failed:", message);
    return NextResponse.json({ error: message }, { status: 500 });
  }
}
