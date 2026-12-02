import { NextRequest, NextResponse } from "next/server";

import { userPatchSchema } from "@/lib/dashboard";
import { getSupabaseAdminClient } from "@/lib/supabase";
import type { UserRow } from "@/types/database";

export const runtime = "nodejs";

/**
 * PATCH /api/users/[token] — update the quick-copy profile fields
 * (Name, Matric No, Email, Faculty, Phone) for the dashboard token owner.
 */
export async function PATCH(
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

  const parsed = userPatchSchema.safeParse(body);
  if (!parsed.success) {
    return NextResponse.json(
      { error: "Invalid patch body", issues: parsed.error.issues },
      { status: 400 },
    );
  }

  const supabase = getSupabaseAdminClient();

  try {
    const { data: updated, error } = await supabase
      .schema("public")
      .from("users")
      .update(parsed.data)
      .eq("dashboard_token", token)
      .select()
      .maybeSingle();
    if (error) throw new Error(error.message);
    if (!updated) {
      return NextResponse.json({ error: "Invalid dashboard token" }, { status: 404 });
    }

    return NextResponse.json({ user: updated as UserRow });
  } catch (error) {
    const message = error instanceof Error ? error.message : "Failed to update user";
    console.error("[users] patch failed:", message);
    return NextResponse.json({ error: message }, { status: 500 });
  }
}
