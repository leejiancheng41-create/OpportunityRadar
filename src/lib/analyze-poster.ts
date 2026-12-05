import type { SupabaseClient } from "@supabase/supabase-js";

import {
  extractPosterFromImageOrText,
  type PosterExtraction,
} from "@/lib/ai";
import { checkClash, type ClashResult, type TimetableSlot } from "@/lib/clash";
import { decodeQrFromBuffer } from "@/lib/qr";
import { getSupabaseAdminClient } from "@/lib/supabase";
import type { Database, PosterRow } from "@/types/database";

export interface AnalyzePosterInput {
  imageBuffer: Buffer;
  mimeType?: string;
  caption?: string | null;
  /** Dashboard token of the submitting user; null for anonymous /demo usage. */
  dashboardToken?: string | null;
  /** Source label stored on the poster row. */
  source?: "whatsapp" | "telegram" | "web" | "demo";
  nowIso?: string;
}

export interface AnalyzePosterResult {
  poster: PosterRow;
  extraction: PosterExtraction;
  decodedQrUrl: string | null;
  clash: ClashResult;
}

const POSTERS_BUCKET = "posters";

/**
 * Full poster analysis pipeline (spec 4.2 / M2 step 2):
 * QR decode → Gemini vision extraction → primary URL selection
 * (decoded QR wins over extracted URL) → clash check → persistence.
 */
export async function analyzePoster(
  input: AnalyzePosterInput,
  deps?: {
    supabase?: SupabaseClient<Database>;
    nowIso?: string;
  },
): Promise<AnalyzePosterResult> {
  const supabase = deps?.supabase ?? getSupabaseAdminClient();
  const nowIso = deps?.nowIso ?? input.nowIso ?? new Date().toISOString();
  const source = input.source ?? "web";

  // 1. Deterministic QR decode (never throws).
  const decodedQrUrl = await decodeQrFromBuffer(input.imageBuffer);

  // 2. Gemini vision extraction.
  const extraction = await extractPosterFromImageOrText({
    imageBuffer: input.imageBuffer,
    mimeType: input.mimeType,
    caption: input.caption ?? null,
    nowIso,
  });

  // 3. Primary URL: decoded QR beats a URL scraped from caption/poster text.
  const primaryActionUrl = decodedQrUrl ?? extraction.extracted_url ?? null;

  // 4. Resolve the submitting user (if any) and load their weekly timetable.
  let user: Database["public"]["Tables"]["users"]["Row"] | null = null;
  let slots: TimetableSlot[] = [];
  if (input.dashboardToken) {
    const { data: foundUser, error: userError } = await supabase
      .schema("public")
      .from("users")
      .select("*")
      .eq("dashboard_token", input.dashboardToken)
      .maybeSingle();
    if (userError) throw new Error(`User lookup failed: ${userError.message}`);
    if (foundUser) {
      user = foundUser;
      const { data: foundSlots, error: slotsError } = await supabase
        .schema("public")
        .from("timetable_slots")
        .select("*")
        .eq("user_id", foundUser.id);
      if (slotsError) throw new Error(`Timetable lookup failed: ${slotsError.message}`);
      slots = (foundSlots ?? []) as TimetableSlot[];
    }
  }

  // 5. Clash check (unknown when the poster has no usable event time).
  const clash = checkClash(
    extraction.event_start_iso,
    extraction.event_end_iso,
    slots,
  );

  // 6. Upload image (best effort — analysis still persists if storage fails).
  let imageUrl: string | null = null;
  const uploadName = `${crypto.randomUUID()}.${extensionFor(input.mimeType)}`;
  const { error: uploadError } = await supabase.storage
    .from(POSTERS_BUCKET)
    .upload(uploadName, input.imageBuffer, {
      contentType: input.mimeType ?? "image/jpeg",
    });
  if (!uploadError) {
    const { data: publicUrl } = supabase.storage
      .from(POSTERS_BUCKET)
      .getPublicUrl(uploadName);
    imageUrl = publicUrl.publicUrl;
  }

  // 7. Persist the poster row.
  const { data: poster, error: insertError } = await supabase
    .schema("public")
    .from("posters")
    .insert({
      user_id: user?.id ?? null,
      source,
      image_url: imageUrl,
      raw_caption: input.caption ?? null,
      title: extraction.title,
      category: extraction.category,
      organizer: extraction.organizer,
      summary: extraction.summary,
      event_start: extraction.event_start_iso,
      event_end: extraction.event_end_iso,
      registration_deadline: extraction.registration_deadline_iso,
      venue: extraction.venue,
      fee_or_pay: extraction.fee_or_pay,
      eligibility_notes: extraction.eligibility_notes,
      decoded_qr_url: decodedQrUrl,
      extracted_url: extraction.extracted_url,
      primary_action_url: primaryActionUrl,
      clash_status: clash.status,
      clash_details: clash.conflicts,
    })
    .select()
    .single();
  if (insertError) throw new Error(`Poster insert failed: ${insertError.message}`);

  return { poster: poster as PosterRow, extraction, decodedQrUrl, clash };
}

function extensionFor(mimeType?: string): string {
  switch (mimeType) {
    case "image/png":
      return "png";
    case "image/webp":
      return "webp";
    default:
      return "jpg";
  }
}
