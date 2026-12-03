import { z } from "zod";

import type { SupabaseClient } from "@supabase/supabase-js";

import type { Database, UserRow } from "@/types/database";

export type DbClient = SupabaseClient<Database>;

export type TriageStatus = "inbox" | "saved" | "registered" | "passed";

/**
 * Resolve a dashboard token to its user row (spec M3: magic-token auth —
 * the token in the URL is the only credential).
 */
export async function getUserByDashboardToken(
  supabase: DbClient,
  dashboardToken: string,
): Promise<UserRow | null> {
  const { data, error } = await supabase
    .schema("public")
    .from("users")
    .select("*")
    .eq("dashboard_token", dashboardToken)
    .maybeSingle();
  if (error) throw new Error(`User lookup failed: ${error.message}`);
  return (data as UserRow | null) ?? null;
}

export const triageStatusSchema = z.enum([
  "inbox",
  "saved",
  "registered",
  "passed",
]);

export const posterPatchSchema = z
  .object({
    triage_status: triageStatusSchema.optional(),
    registration_deadline: z.string().datetime({ offset: true }).nullable().optional(),
    event_start: z.string().datetime({ offset: true }).nullable().optional(),
    event_end: z.string().datetime({ offset: true }).nullable().optional(),
    title: z.string().min(1).optional(),
  })
  .refine(
    (patch) => Object.keys(patch).length > 0,
    { message: "Patch body must contain at least one updatable field" },
  );

export const userPatchSchema = z
  .object({
    full_name: z.string().max(120).nullable().optional(),
    matric_no: z.string().max(40).nullable().optional(),
    email: z.string().email().nullable().optional(),
    faculty: z.string().max(120).nullable().optional(),
    phone_display: z.string().max(40).nullable().optional(),
    year_of_study: z.string().max(20).nullable().optional(),
    email_reminders_enabled: z.boolean().optional(),
  })
  .refine(
    (patch) => Object.keys(patch).length > 0,
    { message: "Patch body must contain at least one updatable field" },
  );

export const timetableSlotSchema = z.object({
  course_code: z.string().min(1).max(20),
  course_name: z.string().max(120).nullish().default(null),
  day_of_week: z.number().int().min(1).max(7),
  start_time: z.string().regex(/^\d{2}:\d{2}$/),
  end_time: z.string().regex(/^\d{2}:\d{2}$/),
  venue: z.string().max(120).nullish().default(null),
});

export const timetablePutSchema = z.object({
  slots: z.array(timetableSlotSchema),
});
