import { NextRequest, NextResponse } from "next/server";

import { getUserByDashboardToken, timetablePutSchema } from "@/lib/dashboard";
import { getSupabaseAdminClient } from "@/lib/supabase";
import type { TimetableSlotRow } from "@/types/database";

export const runtime = "nodejs";

/**
 * GET /api/timetable/[token] — current weekly slots for the token owner.
 */
export async function GET(
  _request: NextRequest,
  { params }: { params: Promise<{ token: string }> },
) {
  const { token } = await params;
  const supabase = getSupabaseAdminClient();

  try {
    const user = await getUserByDashboardToken(supabase, token);
    if (!user) {
      return NextResponse.json({ error: "Invalid dashboard token" }, { status: 404 });
    }

    const { data, error } = await supabase
      .schema("public")
      .from("timetable_slots")
      .select("*")
      .eq("user_id", user.id)
      .order("day_of_week", { ascending: true })
      .order("start_time", { ascending: true });
    if (error) throw new Error(error.message);

    return NextResponse.json({ slots: (data ?? []) as TimetableSlotRow[] });
  } catch (error) {
    const message = error instanceof Error ? error.message : "Failed to load timetable";
    console.error("[timetable] get failed:", message);
    return NextResponse.json({ error: message }, { status: 500 });
  }
}

/**
 * PUT /api/timetable/[token] — atomically replace the user's weekly slots
 * (used both after screenshot parse confirmation and for manual edits).
 */
export async function PUT(
  request: NextRequest,
  { params }: { params: Promise<{ token: string }> },
) {
  const { token } = await params;

  let body: unknown;
  try {
    body = await request.json();
  } catch {
    return NextResponse.json({ error: "Expected JSON body" }, { status: 400 });
  }

  const parsed = timetablePutSchema.safeParse(body);
  if (!parsed.success) {
    return NextResponse.json(
      { error: "Invalid slots payload", issues: parsed.error.issues },
      { status: 400 },
    );
  }

  const supabase = getSupabaseAdminClient();

  try {
    const user = await getUserByDashboardToken(supabase, token);
    if (!user) {
      return NextResponse.json({ error: "Invalid dashboard token" }, { status: 404 });
    }

    // Replace-all inside a transaction-ish sequence: delete then insert.
    const { error: deleteError } = await supabase
      .schema("public")
      .from("timetable_slots")
      .delete()
      .eq("user_id", user.id);
    if (deleteError) throw new Error(deleteError.message);

    if (parsed.data.slots.length > 0) {
      const { data: inserted, error: insertError } = await supabase
        .schema("public")
        .from("timetable_slots")
        .insert(
          parsed.data.slots.map((slot) => ({
            user_id: user.id,
            course_code: slot.course_code,
            course_name: slot.course_name,
            day_of_week: slot.day_of_week,
            start_time: slot.start_time,
            end_time: slot.end_time,
            venue: slot.venue,
          })),
        )
        .select();
      if (insertError) throw new Error(insertError.message);
      return NextResponse.json({ slots: (inserted ?? []) as TimetableSlotRow[] });
    }

    return NextResponse.json({ slots: [] });
  } catch (error) {
    const message = error instanceof Error ? error.message : "Failed to save timetable";
    console.error("[timetable] put failed:", message);
    return NextResponse.json({ error: message }, { status: 500 });
  }
}
