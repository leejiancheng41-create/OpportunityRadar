import { NextRequest, NextResponse } from "next/server";

import { buildGoogleAuthUrl } from "@/lib/google-calendar";

export const runtime = "nodejs";

/**
 * GET /api/auth/google/start?token=<dashboard_token> (spec 4.6) — redirect to
 * Google's consent screen. Login-free: the dashboard token is the credential.
 */
export async function GET(request: NextRequest) {
  const token = request.nextUrl.searchParams.get("token");
  if (!token) {
    return NextResponse.json({ error: "Missing token" }, { status: 400 });
  }
  try {
    const { url } = buildGoogleAuthUrl(token);
    return NextResponse.redirect(url);
  } catch (error) {
    const message = error instanceof Error ? error.message : "OAuth is not configured";
    console.error("[gcal] start failed:", message);
    return NextResponse.json(
      { error: "Google Calendar sync is not configured on this deployment." },
      { status: 500 },
    );
  }
}
