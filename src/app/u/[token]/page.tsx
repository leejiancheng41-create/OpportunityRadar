import { notFound } from "next/navigation";

import { DashboardClient } from "@/components/DashboardClient";
import { getUserByDashboardToken } from "@/lib/dashboard";
import { getSupabaseAdminClient } from "@/lib/supabase";
import type { PosterRow, TimetableSlotRow } from "@/types/database";

export const dynamic = "force-dynamic";

/**
 * /u/[token] — personal magic-link dashboard (spec M3). The token in the
 * URL is the only credential; no login wall.
 */
export default async function UserDashboardPage({
  params,
}: {
  params: Promise<{ token: string }>;
}) {
  const { token } = await params;
  const supabase = getSupabaseAdminClient();

  const user = await getUserByDashboardToken(supabase, token);
  if (!user) notFound();

  const [postersResult, slotsResult] = await Promise.all([
    supabase
      .schema("public")
      .from("posters")
      .select("*")
      .eq("user_id", user.id)
      .order("registration_deadline", { ascending: true, nullsFirst: false })
      .order("created_at", { ascending: false }),
    supabase
      .schema("public")
      .from("timetable_slots")
      .select("*")
      .eq("user_id", user.id)
      .order("day_of_week", { ascending: true })
      .order("start_time", { ascending: true }),
  ]);

  const posters = (postersResult.data ?? []) as PosterRow[];
  const slots = (slotsResult.data ?? []) as TimetableSlotRow[];

  return <DashboardClient token={token} user={user} initialPosters={posters} initialSlots={slots} />;
}
