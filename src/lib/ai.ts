import { GoogleGenAI } from "@google/genai";
import { z } from "zod";

import { MY_TIMEZONE } from "@/lib/clash";

// ─── Zod output schemas (spec 4.2) ───────────────────────────────────────────

const KNOWN_CATEGORIES = [
  "hackathon",
  "gig",
  "scholarship",
  "workshop",
  "competition",
  "internship",
  "other",
] as const;

// `.nullish()` tolerates models omitting optional keys entirely instead of
// sending explicit nulls (gemini-3.5-flash-lite does this intermittently).
export const PosterExtractionSchema = z.object({
  title: z.string(),
  // Gemini occasionally answers outside the enum (e.g. "seminar", "event",
  // uppercase variants). Coerce instead of failing the whole analysis.
  category: z.preprocess(
    (raw) => {
      if (typeof raw !== "string") return raw;
      const normalized = raw.trim().toLowerCase();
      return KNOWN_CATEGORIES.includes(
        normalized as (typeof KNOWN_CATEGORIES)[number],
      )
        ? normalized
        : "other";
    },
    z.enum([
      "hackathon",
      "gig",
      "scholarship",
      "workshop",
      "competition",
      "internship",
      "other",
    ]),
  ),
  organizer: z.string().nullish().default(null),
  summary: z.string(),
  event_start_iso: z.string().nullish().default(null),
  event_end_iso: z.string().nullish().default(null),
  registration_deadline_iso: z.string().nullish().default(null),
  venue: z.string().nullish().default(null),
  fee_or_pay: z.string().nullish().default(null),
  eligibility_notes: z.string().nullish().default(null),
  extracted_url: z.string().nullish().default(null),
});

export type PosterExtraction = z.infer<typeof PosterExtractionSchema>;

export const TimetableExtractionSchema = z.preprocess(
  // Some model runs return a bare array of slots instead of the documented
  // { slots: [...] } wrapper — normalize both before validating.
  (raw) => (Array.isArray(raw) ? { slots: raw } : raw),
  z.object({
    slots: z.array(
      z.object({
        course_code: z.string(),
        course_name: z.string().nullish().default(null),
        day_of_week: z.number().int().min(1).max(7),
        start_time: z.string().regex(/^\d{2}:\d{2}$/),
        end_time: z.string().regex(/^\d{2}:\d{2}$/),
        venue: z.string().nullish().default(null),
      }),
    ),
  }),
);

export type TimetableExtraction = z.infer<typeof TimetableExtractionSchema>;

// ─── Client & helpers ────────────────────────────────────────────────────────

function getAi(): GoogleGenAI {
  const apiKey = process.env.GEMINI_API_KEY;
  if (!apiKey) {
    throw new Error("Missing GEMINI_API_KEY environment variable");
  }
  return new GoogleGenAI({ apiKey });
}

/**
 * gemini-3.5-flash-lite intermittently answers 503 "high demand" /
 * 429 rate-limit spikes (observed live in M7 and M8). Those are transient —
 * retry with backoff instead of failing the whole poster analysis.
 */
const TRANSIENT_STATUS = new Set([429, 500, 503]);

function isTransientError(error: unknown): boolean {
  if (!(error instanceof Error)) return false;
  const message = error.message;
  if (/"code"\s*:\s*(429|500|503)/.test(message)) return true;
  if (/\b(429|503)\b/.test(message) && /rate|demand|overload|unavailable/i.test(message)) {
    return true;
  }
  return /high demand|model overloaded|UNAVAILABLE/.test(message);
}

const MAX_GEMINI_ATTEMPTS = 3;
const RETRY_BASE_DELAY_MS = 1000;

async function generateContentWithRetry(
  ai: GoogleGenAI,
  params: Parameters<GoogleGenAI["models"]["generateContent"]>[0],
): Promise<Awaited<ReturnType<GoogleGenAI["models"]["generateContent"]>>> {
  let lastError: unknown;
  for (let attempt = 1; attempt <= MAX_GEMINI_ATTEMPTS; attempt++) {
    try {
      return await ai.models.generateContent(params);
    } catch (error) {
      lastError = error;
      if (attempt === MAX_GEMINI_ATTEMPTS || !isTransientError(error)) {
        if (isTransientError(error) && error instanceof Error) {
          throw new Error(
            `Gemini overloaded after ${MAX_GEMINI_ATTEMPTS} attempts: ${error.message.slice(0, 200)}`,
            { cause: error },
          );
        }
        throw error;
      }
      // 1s, 2s backoff before retrying transient failures.
      await new Promise((resolve) => setTimeout(resolve, RETRY_BASE_DELAY_MS * attempt));
    }
  }
  throw lastError;
}

/** If only a start time is known, default the end to start + 2h (spec 4.2). */
function applyDefaultEventEnd(extraction: PosterExtraction): PosterExtraction {
  if (
    extraction.event_start_iso &&
    !extraction.event_end_iso &&
    /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}/.test(extraction.event_start_iso)
  ) {
    const start = new Date(extraction.event_start_iso);
    if (!Number.isNaN(start.getTime())) {
      return {
        ...extraction,
        event_end_iso: new Date(start.getTime() + 2 * 60 * 60 * 1000).toISOString(),
      };
    }
  }
  return extraction;
}

/** Current MY date/time context so "15 Dis" or "This Saturday" resolve correctly. */
function nowContext(nowIso: string): string {
  const myNow = new Date(nowIso).toLocaleString("en-MY", { timeZone: MY_TIMEZONE });
  return `Current date & time in Malaysia (${MY_TIMEZONE}): ${myNow}`;
}

// ─── Poster extraction ───────────────────────────────────────────────────────

// gemini-2.5-flash is no longer available to newly provisioned API keys;
// gemini-3.5-flash-lite is the current fast vision model (verified Dec 2026).
const GEMINI_MODEL = "gemini-3.5-flash-lite";

const POSTER_PROMPT = `You extract structured data from Malaysian university campus opportunity posters (hackathons, part-time event crew gigs, scholarships, workshops, competitions, internships).

You will receive a poster image and/or a WhatsApp caption text. The poster may be in Bahasa Melayu, English, or Manglish.

Rules:
- Support BM/EN/Manglish date terms: "Isnin"-"Ahad", "Jan"-"Dis", "pagi/petang/malam", "tarikh tutup", "This Saturday", "15 Dis 2026".
- Resolve relative dates against the current Malaysia date given in the context. Always output ISO 8601 with the +08:00 offset, e.g. "2026-12-12T09:00:00+08:00".
- NEVER invent a deadline, URL, fee, or organizer that is not visible in the image or caption. Return null for missing fields.
- eligibility_notes: if unclear, write "Not stated on poster".
- summary: max 2 concise sentences in English.
- fee_or_pay: e.g. "Free", "RM100/day", "RM15 deposit", or null if not stated.
- If the poster shows an event date with a known start time but no end time, set event_end_iso to start + 2 hours. If no start time is known, leave both null.
- extracted_url: any visible URL in the poster text or caption (including registration links), null if none.

${"{nowContext}"}`;

export interface ExtractPosterInput {
  imageBuffer?: Buffer | null;
  mimeType?: string;
  caption?: string | null;
  nowIso: string;
}

/**
 * Extract structured poster data from an image and/or caption using Gemini
 * 2.5 Flash with strict JSON output (spec 4.2A).
 */
export async function extractPosterFromImageOrText(
  input: ExtractPosterInput,
): Promise<PosterExtraction> {
  const ai = getAi();
  const prompt = POSTER_PROMPT.replace("{nowContext}", nowContext(input.nowIso));

  const contents: Array<
    { text: string } | { inlineData: { data: string; mimeType: string } }
  > = [];
  if (input.imageBuffer && input.imageBuffer.length > 0) {
    contents.push({
      inlineData: {
        data: input.imageBuffer.toString("base64"),
        mimeType: input.mimeType ?? "image/jpeg",
      },
    });
  }
  if (input.caption && input.caption.trim()) {
    contents.push({ text: `WhatsApp caption: ${input.caption}` });
  }
  if (contents.length === 0) {
    throw new Error("extractPosterFromImageOrText requires an image and/or caption");
  }

  const response = await generateContentWithRetry(ai, {
    model: GEMINI_MODEL,
    contents,
    config: {
      systemInstruction: prompt,
      responseMimeType: "application/json",
    },
  });

  const raw = response.text ?? "{}";
  let parsed: unknown;
  try {
    parsed = JSON.parse(raw);
  } catch {
    throw new Error(`Gemini returned invalid JSON: ${raw.slice(0, 200)}`);
  }
  const validated = PosterExtractionSchema.parse(parsed);
  return applyDefaultEventEnd(validated);
}

// ─── Timetable screenshot extraction ─────────────────────────────────────────

const TIMETABLE_PROMPT = `You extract weekly class timetables from Malaysian university timetable screenshots.

The screenshot may be from any university system, in BM or English. Days may appear as columns or rows, named "MON/TUE/...", "Isnin/Selasa/...", or "Monday, ..."

Rules:
- day_of_week: ISO number, 1=Monday ... 7=Sunday.
- start_time/end_time: 24-hour "HH:MM" local Malaysia time.
- course_code: e.g. "WIA2007". course_name: e.g. "Mobile App Dev Lab" or null.
- Include lecture, lab, and tutorial slots. Skip empty cells, breaks, and lunch rows.
- If times are ambiguous or missing, skip that slot rather than guessing.

Return exactly this JSON shape (an object with a "slots" array, never a bare array):
{"slots":[{"course_code":"WIA2007","course_name":"Mobile App Dev Lab","day_of_week":4,"start_time":"14:00","end_time":"16:00","venue":"Lab 3"}]}

${"{nowContext}"}`;

export interface ExtractTimetableInput {
  imageBuffer: Buffer;
  mimeType?: string;
  nowIso: string;
}

/** Extract weekly timetable slots from a screenshot using Gemini 2.5 Flash (spec 4.2B). */
export async function extractTimetableFromImage(
  input: ExtractTimetableInput,
): Promise<TimetableExtraction> {
  const ai = getAi();
  const prompt = TIMETABLE_PROMPT.replace("{nowContext}", nowContext(input.nowIso));

  const response = await generateContentWithRetry(ai, {
    model: GEMINI_MODEL,
    contents: [
      {
        inlineData: {
          data: input.imageBuffer.toString("base64"),
          mimeType: input.mimeType ?? "image/jpeg",
        },
      },
    ],
    config: {
      systemInstruction: prompt,
      responseMimeType: "application/json",
    },
  });

  const raw = response.text ?? "{}";
  let parsed: unknown;
  try {
    parsed = JSON.parse(raw);
  } catch {
    throw new Error(`Gemini returned invalid JSON: ${raw.slice(0, 200)}`);
  }
  return TimetableExtractionSchema.parse(parsed);
}
