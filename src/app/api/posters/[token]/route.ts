import { NextRequest, NextResponse } from "next/server";

import {
  getUserByDashboardToken,
  type DbClient,
} from "@/lib/dashboard";
import { getSupabaseAdminClient } from "@/lib/supabase";
import type { PosterRow } from "@/types/database";

export const runtime = "nodejs";

/**
 * GET /api/posters/[token] — list posters for the user behind a dashboard
 * token (magic-token auth), sorted by soonest registration deadline first,
 * unknown deadlines last.
 */
export async function GET(
  _request: NextRequest,
  { params }: { params: Promise<{ token: string }> },
) {
  const { token } = await params;
  const supabase: DbClient = getSupabaseAdminClient();

  try {
    const user = await getUserByDashboardToken(supabase, token);
    if (!user) {
      return NextResponse.json({ error: "Invalid dashboard token" }, { status: 404 });
    }

    const { data, error } = await supabase
      .schema("public")
      .from("posters")
      .select("*")
      .eq("user_id", user.id)
      .order("registration_deadline", { ascending: true, nullsFirst: false })
      .order("created_at", { ascending: false });
    if (error) throw new Error(error.message);

    return NextResponse.json({ user, posters: (data ?? []) as PosterRow[] });
  } catch (error) {
    const message = error instanceof Error ? error.message : "Failed to list posters";
    console.error("[posters] list failed:", message);
    return NextResponse.json({ error: message }, { status: 500 });
  }
}
