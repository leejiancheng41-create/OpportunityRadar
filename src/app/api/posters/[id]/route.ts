import { NextRequest, NextResponse } from "next/server";

import { checkClash } from "@/lib/clash";
import { posterPatchSchema, type DbClient } from "@/lib/dashboard";
import { getSupabaseAdminClient } from "@/lib/supabase";
import type { PosterClashDetail, PosterRow } from "@/types/database";

export const runtime = "nodejs";

/**
 * PATCH /api/posters/[id] — update triage status and/or manually override
 * dates ("deadline extended to Friday!" follow-ups). Any date edit
 * recalculates the clash snapshot against the owner's weekly timetable.
 * Auth: the request must carry `dashboardToken` matching the poster's owner
 * (magic-token model — no login).
 */
export async function PATCH(
  request: NextRequest,
  { params }: { params: Promise<{ id: string }> },
) {
  const { id } = await params;

  let body: unknown;
  try {
    body = await request.json();
  } catch {
    return NextResponse.json({ error: "Expected JSON body" }, { status: 400 });
  }

  const parsed = posterPatchSchema.safeParse(body);
  if (!parsed.success) {
    return NextResponse.json(
      { error: "Invalid patch body", issues: parsed.error.issues },
      { status: 400 },
    );
  }

  const dashboardToken = request.headers.get("x-dashboard-token");
  if (!dashboardToken) {
    return NextResponse.json(
      { error: "Missing x-dashboard-token header" },
      { status: 401 },
    );
  }

  const supabase: DbClient = getSupabaseAdminClient();

  try {
    const { data: user, error: userError } = await supabase
      .schema("public")
      .from("users")
      .select("id")
      .eq("dashboard_token", dashboardToken)
      .maybeSingle();
    if (userError) throw new Error(userError.message);
    if (!user) {
      return NextResponse.json({ error: "Invalid dashboard token" }, { status: 401 });
    }

    const { data: poster, error: posterError } = await supabase
      .schema("public")
      .from("posters")
      .select("*")
      .eq("id", id)
      .maybeSingle();
    if (posterError) throw new Error(posterError.message);
    if (!poster) {
      return NextResponse.json({ error: "Poster not found" }, { status: 404 });
    }
    if (poster.user_id !== user.id) {
      return NextResponse.json({ error: "Poster not owned by this user" }, { status: 403 });
    }

    const patch = parsed.data;

    // Date edits recalibrate the clash snapshot (spec M3: deadline override
    // recalculating clash status).
    const dateEdited =
      patch.event_start !== undefined ||
      patch.event_end !== undefined ||
      patch.registration_deadline !== undefined;
    if (dateEdited) {
      const { data: slots, error: slotsError } = await supabase
        .schema("public")
        .from("timetable_slots")
        .select("*")
        .eq("user_id", user.id);
      if (slotsError) throw new Error(slotsError.message);

      const clash = checkClash(
        patch.event_start !== undefined ? patch.event_start : poster.event_start,
        patch.event_end !== undefined ? patch.event_end : poster.event_end,
        slots ?? [],
      );
      Object.assign(patch, {
        clash_status: clash.status,
        clash_details: clash.conflicts satisfies PosterClashDetail[],
      });
    }

    const { data: updated, error: updateError } = await supabase
      .schema("public")
      .from("posters")
      .update(patch)
      .eq("id", id)
      .select()
      .single();
    if (updateError) throw new Error(updateError.message);

    return NextResponse.json({ poster: updated as PosterRow });
  } catch (error) {
    const message = error instanceof Error ? error.message : "Failed to update poster";
    console.error("[posters] patch failed:", message);
    return NextResponse.json({ error: message }, { status: 500 });
  }
}
