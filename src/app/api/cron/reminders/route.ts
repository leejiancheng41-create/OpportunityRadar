import { NextRequest, NextResponse } from "next/server";
import { timingSafeEqual } from "node:crypto";

import { runReminderSweep } from "@/lib/reminders";

export const runtime = "nodejs";
export const maxDuration = 60;

/**
 * GET /api/cron/reminders (spec M5) — called hourly by GitHub Actions.
 * Secured by `Authorization: Bearer <CRON_SECRET>`; a 403 is returned for
 * missing/wrong secrets so an attacker cannot burn the Resend quota.
 */
function isAuthorized(request: NextRequest): boolean {
  const secret = process.env.CRON_SECRET;
  if (!secret) return false;
  const header = request.headers.get("authorization");
  if (!header?.startsWith("Bearer ")) return false;
  const provided = header.slice("Bearer ".length);
  if (provided.length !== secret.length) return false;
  return timingSafeEqual(Buffer.from(provided), Buffer.from(secret));
}

export async function GET(request: NextRequest) {
  if (!isAuthorized(request)) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 403 });
  }

  try {
    const summary = await runReminderSweep();
    return NextResponse.json({ ok: true, ...summary });
  } catch (err) {
    return NextResponse.json(
      { ok: false, error: err instanceof Error ? err.message : "Sweep failed" },
      { status: 500 },
    );
  }
}
