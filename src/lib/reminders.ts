import type { SupabaseClient } from "@supabase/supabase-js";
import { DateTime } from "luxon";

import { formatMyDateTime } from "@/lib/format";
import { getSupabaseAdminClient } from "@/lib/supabase";
import type { Database } from "@/types/database";

type PosterRow = Database["public"]["Tables"]["posters"]["Row"];
type UserRow = Database["public"]["Tables"]["users"]["Row"];

export type SupabaseLike = SupabaseClient<Database>;

const TWENTY_FOUR_HOURS_MS = 24 * 3_600_000;
const SIX_HOURS_MS = 6 * 3_600_000;

export interface ReminderTarget {
  poster: PosterRow;
  user: UserRow | null;
  window: "24h" | "6h";
}

export interface ReminderSweepSummary {
  due24h: number;
  due6h: number;
  sent: number;
  skipped: number;
  failed: number;
}

/**
 * Pure window classifier (spec M5): a saved poster with a valid future
 * registration deadline is due a 24h reminder iff it lands within the next
 * 24 hours and `reminded_24h_at` is unset; same rule at 6 hours. Closed
 * deadlines are never reminded. The flags stay null until the email is
 * actually sent, so nothing double-fires.
 */
export function isDue24h(poster: PosterRow, now: DateTime): boolean {
  if (poster.triage_status !== "saved") return false;
  if (poster.reminded_24h_at) return false;
  const deadline = DateTime.fromISO(poster.registration_deadline ?? "", { setZone: true });
  if (!deadline.isValid) return false;
  const msLeft = deadline.diff(now).milliseconds;
  return msLeft > 0 && msLeft <= TWENTY_FOUR_HOURS_MS;
}

export function isDue6h(poster: PosterRow, now: DateTime): boolean {
  if (poster.triage_status !== "saved") return false;
  if (poster.reminded_6h_at) return false;
  const deadline = DateTime.fromISO(poster.registration_deadline ?? "", { setZone: true });
  if (!deadline.isValid) return false;
  const msLeft = deadline.diff(now).milliseconds;
  return msLeft > 0 && msLeft <= SIX_HOURS_MS;
}

function hoursLeftLabel(deadlineIso: string, now: DateTime): string {
  const msLeft = DateTime.fromISO(deadlineIso, { setZone: true }).diff(now).milliseconds;
  const hours = Math.max(1, Math.round(msLeft / 3_600_000));
  return hours >= 24 ? "less than 24 hours" : `about ${hours} hour${hours === 1 ? "" : "s"}`;
}

export interface ReminderEmail {
  to: string;
  subject: string;
  html: string;
  text: string;
}

/**
 * Reminder email body (spec M5): poster title, live countdown, 1-tap
 * registration link and dashboard link. Flat teal styling to match the app.
 */
export function buildReminderEmail(
  poster: PosterRow,
  user: UserRow | null,
  window: "24h" | "6h",
  appUrl: string,
  now: DateTime,
): ReminderEmail | null {
  const to = user?.email;
  if (!to) return null;

  const firstName = (user?.full_name ?? "").split(" ")[0] || "there";
  const deadline = formatMyDateTime(poster.registration_deadline);
  const urgency = window === "6h" ? "Closes in " : "Deadline in ";
  const subject = `⏰ ${poster.title} — ${urgency}${hoursLeftLabel(poster.registration_deadline!, now)}`;

  const registerBtn = poster.primary_action_url
    ? `<a href="${poster.primary_action_url}" style="display:inline-block;background:#0D9488;color:#ffffff;padding:12px 24px;border-radius:8px;text-decoration:none;font-weight:600;font-family:'Plus Jakarta Sans',Arial,sans-serif;">Register now →</a>`
    : `<p style="color:#64748B;">No registration link was found on the poster — check the dashboard.</p>`;

  const html = `
<div style="font-family:'Plus Jakarta Sans',Arial,sans-serif;max-width:560px;margin:0 auto;color:#0F172A;">
  <p style="color:#64748B;font-size:13px;">${window === "6h" ? "⏰ Final call" : "🔔 Reminder"} — registration closes ${window === "6h" ? "in hours" : "within 24 hours"}.</p>
  <h1 style="font-size:20px;margin:8px 0;">${poster.title}</h1>
  <p style="margin:4px 0;font-size:14px;">⏰ Closes: <strong>${deadline}</strong></p>
  ${poster.venue ? `<p style="margin:4px 0;font-size:14px;">📍 ${poster.venue}</p>` : ""}
  <div style="margin:20px 0;">${registerBtn}</div>
  <p style="font-size:13px;">
    <a href="${appUrl}/u/${user?.dashboard_token ?? ""}" style="color:#0D9488;">Open your OpportunityRadar dashboard</a>
  </p>
  <p style="color:#94A3B8;font-size:12px;margin-top:24px;">You are receiving this because you saved this poster and enabled email reminders. Hi ${firstName}, good luck!</p>
</div>`.trim();

  const text = [
    window === "6h" ? "⏰ FINAL CALL" : "🔔 REMINDER",
    "",
    poster.title,
    `Closes: ${deadline}`,
    poster.primary_action_url ? `Register: ${poster.primary_action_url}` : "Register: no link found on poster",
    `Dashboard: ${appUrl}/u/${user?.dashboard_token ?? ""}`,
  ].join("\n");

  return { to, subject, html, text };
}

/**
 * Send one email via the Resend REST API. Throws on non-2xx so the sweep
 * can mark only emails that actually went out.
 */
export async function sendReminderEmail(
  email: ReminderEmail,
  config: { apiKey: string; from: string },
): Promise<void> {
  const res = await fetch("https://api.resend.com/emails", {
    method: "POST",
    headers: {
      Authorization: `Bearer ${config.apiKey}`,
      "Content-Type": "application/json",
    },
    body: JSON.stringify({
      from: config.from,
      to: [email.to],
      subject: email.subject,
      html: email.html,
      text: email.text,
    }),
  });
  if (!res.ok) {
    throw new Error(`Resend send failed: ${res.status} ${await res.text()}`);
  }
}

/**
 * One cron sweep (spec M5): fetch saved posters whose deadline falls in the
 * 24h / 6h windows with the matching flag unset, send emails, then mark
 * `reminded_24h_at` / `reminded_6h_at` so nothing ever double-fires.
 * Client + sender are injectable for tests.
 */
export async function runReminderSweep(
  now: DateTime = DateTime.now(),
  deps: {
    supabase?: SupabaseLike;
    sendEmail?: (email: ReminderEmail) => Promise<void>;
    appUrl?: string;
    resendApiKey?: string;
    reminderFromEmail?: string;
  } = {},
): Promise<ReminderSweepSummary> {
  const supabase = deps.supabase ?? getSupabaseAdminClient();
  const appUrl = deps.appUrl ?? process.env.NEXT_PUBLIC_APP_URL ?? "";
  const resendApiKey = deps.resendApiKey ?? process.env.RESEND_API_KEY ?? "";
  const reminderFromEmail =
    deps.reminderFromEmail ?? process.env.REMINDER_FROM_EMAIL ?? "";

  const nowIso = now.toISO()!;
  const in24hIso = now.plus({ milliseconds: TWENTY_FOUR_HOURS_MS }).toISO()!;

  const fetchCandidates = async (): Promise<PosterRow[]> => {
    const base = supabase
      .from("posters")
      .select("*")
      .eq("triage_status", "saved")
      .not("registration_deadline", "is", null)
      .gt("registration_deadline", nowIso)
      .lte("registration_deadline", in24hIso)
      .or("reminded_24h_at.is.null,and(reminded_24h_at.not.is.null,reminded_6h_at.is.null)");
    const { data, error } = await base;
    if (error) throw new Error(`Reminder query failed: ${error.message}`);
    return (data ?? []) as PosterRow[];
  };

  const fetchUser = async (userId: string | null): Promise<UserRow | null> => {
    if (!userId) return null;
    const { data, error } = await supabase
      .from("users")
      .select("*")
      .eq("id", userId)
      .maybeSingle();
    if (error) throw new Error(`User fetch failed: ${error.message}`);
    return (data as UserRow | null) ?? null;
  };

  const mark = async (posterId: string, window: "24h" | "6h") => {
    // The 6h email supersedes 24h, so both flags are closed together.
    // In the 24h branch reminded_6h_at is guaranteed null, so resetting it
    // to null is a no-op that keeps the single update payload well-typed.
    const patch = {
      reminded_24h_at: nowIso,
      reminded_6h_at: window === "6h" ? nowIso : null,
    };
    const { error } = await supabase
      .schema("public")
      .from("posters")
      .update(patch)
      .eq("id", posterId);
    if (error) throw new Error(`Failed to mark reminder: ${error.message}`);
  };

  const sendEmail =
    deps.sendEmail ??
    ((email: ReminderEmail) =>
      sendReminderEmail(email, {
        apiKey: resendApiKey,
        from: reminderFromEmail,
      }));

  const summary: ReminderSweepSummary = { due24h: 0, due6h: 0, sent: 0, skipped: 0, failed: 0 };

  const candidates = await fetchCandidates();
  const userCache = new Map<string, UserRow | null>();

  for (const poster of candidates) {
    // A 6h-due poster is always also within 24h; the 6h email supersedes the
    // 24h one, so we send once and mark both flags.
    const windows: Array<"24h" | "6h"> = isDue6h(poster, now)
      ? ["6h"]
      : isDue24h(poster, now)
        ? ["24h"]
        : [];

    for (const window of windows) {
      if (window === "24h") summary.due24h += 1;
      else summary.due6h += 1;

      if (!userCache.has(poster.user_id ?? "")) {
        userCache.set(poster.user_id ?? "", await fetchUser(poster.user_id));
      }
      const user = userCache.get(poster.user_id ?? "") ?? null;

      if (!user || !user.email_reminders_enabled) {
        summary.skipped += 1;
        continue;
      }

      const email = buildReminderEmail(poster, user, window, appUrl, now);
      if (!email) {
        summary.skipped += 1;
        continue;
      }

      try {
        await sendEmail(email);
        await mark(poster.id, window);
        summary.sent += 1;
      } catch {
        summary.failed += 1;
      }
    }
  }

  return summary;
}
