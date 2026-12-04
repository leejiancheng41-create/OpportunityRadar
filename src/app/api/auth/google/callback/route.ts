import { NextRequest, NextResponse } from "next/server";

import { getUserByDashboardToken } from "@/lib/dashboard";
import {
  encryptToken,
  exchangeCodeForTokens,
  isInvalidGrant,
  parseOAuthState,
} from "@/lib/google-calendar";
import { getSupabaseAdminClient } from "@/lib/supabase";

export const runtime = "nodejs";

/**
 * GET /api/auth/google/callback (spec 4.6) — validate state, exchange the
 * code, AES-256-GCM encrypt the refresh token, mark the user connected, and
 * bounce back to the dashboard.
 */
export async function GET(request: NextRequest) {
  const supabase = getSupabaseAdminClient();
  const code = request.nextUrl.searchParams.get("code");
  const state = request.nextUrl.searchParams.get("state");
  const errorParam = request.nextUrl.searchParams.get("error");

  const fail = (reason: string, status = 400) => {
    console.error("[gcal] callback failed:", reason);
    return NextResponse.json({ error: reason }, { status });
  };

  if (errorParam) return fail(`Google consent error: ${errorParam}`);
  if (!code || !state) return fail("Missing code or state");

  const parsedState = parseOAuthState(state);
  if (!parsedState) return fail("Invalid OAuth state");

  try {
    const user = await getUserByDashboardToken(supabase, parsedState.token);
    if (!user) return fail("Invalid dashboard token", 404);

    const tokens = await exchangeCodeForTokens(code);

    const { error } = await supabase
      .schema("public")
      .from("users")
      .update({
        google_calendar_connected: true,
        google_refresh_token_encrypted: encryptToken(tokens.refresh_token),
        google_calendar_id: "primary",
        updated_at: new Date().toISOString(),
      })
      .eq("id", user.id);
    if (error) throw new Error(error.message);

    return NextResponse.redirect(
      `${request.nextUrl.origin}/u/${parsedState.token}?gcal=connected`,
    );
  } catch (error) {
    const message = error instanceof Error ? error.message : "Token exchange failed";
    if (isInvalidGrant(400, message) || isInvalidGrant(401, message)) {
      return fail("Google rejected the authorization — try reconnecting");
    }
    return fail(message, 500);
  }
}
