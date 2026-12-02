import { NextRequest, NextResponse } from "next/server";

import { buildIcsString } from "@/lib/calendar";
import { getSupabaseAdminClient } from "@/lib/supabase";

export const runtime = "nodejs";

/**
 * GET /api/posters/[id]/ics
 * Streams a valid text/calendar file with T-24h / T-6h VALARMs for the poster.
 */
export async function GET(
  _request: NextRequest,
  { params }: { params: Promise<{ id: string }> },
) {
  const { id } = await params;
  const supabase = getSupabaseAdminClient();

  const { data: poster, error } = await supabase
    .schema("public")
    .from("posters")
    .select(
      "title, summary, venue, event_start, event_end, registration_deadline",
    )
    .eq("id", id)
    .maybeSingle();
  if (error) {
    return NextResponse.json({ error: error.message }, { status: 500 });
  }
  if (!poster) {
    return NextResponse.json({ error: "Poster not found" }, { status: 404 });
  }

  const ics = buildIcsString({
    title: poster.title,
    description: poster.summary,
    location: poster.venue,
    event_start: poster.event_start,
    event_end: poster.event_end,
    registration_deadline: poster.registration_deadline,
  });
  if (!ics) {
    return NextResponse.json(
      { error: "Poster has no usable event time or deadline" },
      { status: 422 },
    );
  }

  return new NextResponse(ics, {
    status: 200,
    headers: {
      "Content-Type": "text/calendar; charset=utf-8",
      "Content-Disposition": `attachment; filename="opportunityradar-${id}.ics"`,
    },
  });
}
