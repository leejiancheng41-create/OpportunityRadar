import { NextRequest, NextResponse } from "next/server";

import { extractTimetableFromImage } from "@/lib/ai";
import { getSupabaseAdminClient } from "@/lib/supabase";

export const runtime = "nodejs";
export const maxDuration = 60;

const MAX_IMAGE_BYTES = 8 * 1024 * 1024;

/**
 * POST /api/timetable/parse
 * multipart/form-data: file (timetable screenshot), dashboardToken.
 * Extracts slots via Gemini and REPLACES the user's timetable_slots.
 * Returns the saved slots as the preview/confirmation payload.
 */
export async function POST(request: NextRequest) {
  let formData: FormData;
  try {
    formData = await request.formData();
  } catch {
    return NextResponse.json(
      { error: "Expected multipart/form-data with 'file' and 'dashboardToken'" },
      { status: 400 },
    );
  }

  const file = formData.get("file");
  const dashboardToken = formData.get("dashboardToken");
  if (!(file instanceof File)) {
    return NextResponse.json({ error: "Missing 'file' field" }, { status: 400 });
  }
  if (typeof dashboardToken !== "string" || !dashboardToken.trim()) {
    return NextResponse.json(
      { error: "Missing 'dashboardToken' field" },
      { status: 400 },
    );
  }
  if (file.size > MAX_IMAGE_BYTES) {
    return NextResponse.json({ error: "Image too large (max 8MB)" }, { status: 413 });
  }

  const supabase = getSupabaseAdminClient();

  // Resolve user by dashboard token.
  const { data: user, error: userError } = await supabase
    .schema("public")
    .from("users")
    .select("id")
    .eq("dashboard_token", dashboardToken.trim())
    .maybeSingle();
  if (userError) {
    return NextResponse.json({ error: userError.message }, { status: 500 });
  }
  if (!user) {
    return NextResponse.json({ error: "Unknown dashboard token" }, { status: 404 });
  }

  // Extract slots with Gemini.
  let extracted;
  try {
    extracted = await extractTimetableFromImage({
      imageBuffer: Buffer.from(await file.arrayBuffer()),
      mimeType: file.type || "image/jpeg",
      nowIso: new Date().toISOString(),
    });
  } catch (error) {
    const message = error instanceof Error ? error.message : "Extraction failed";
    console.error("[timetable] extraction failed:", message);
    return NextResponse.json({ error: message }, { status: 500 });
  }

  // Replace the user's slots atomically: delete then insert.
  const { error: deleteError } = await supabase
    .schema("public")
    .from("timetable_slots")
    .delete()
    .eq("user_id", user.id);
  if (deleteError) {
    return NextResponse.json({ error: deleteError.message }, { status: 500 });
  }

  if (extracted.slots.length > 0) {
    const { data: inserted, error: insertError } = await supabase
      .schema("public")
      .from("timetable_slots")
      .insert(
        extracted.slots.map((slot) => ({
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
    if (insertError) {
      return NextResponse.json({ error: insertError.message }, { status: 500 });
    }
    return NextResponse.json({ slots: inserted });
  }

  return NextResponse.json({ slots: [] });
}
