import { beforeEach, describe, expect, it, vi } from "vitest";

const { mockDecodeQr, mockExtractPoster } = vi.hoisted(() => ({
  mockDecodeQr: vi.fn(),
  mockExtractPoster: vi.fn(),
}));

vi.mock("@/lib/qr", () => ({ decodeQrFromBuffer: mockDecodeQr }));
vi.mock("@/lib/ai", () => ({ extractPosterFromImageOrText: mockExtractPoster }));

import { analyzePoster } from "@/lib/analyze-poster";
import type { PosterExtraction } from "@/lib/ai";

const NOW = "2026-12-02T10:00:00+08:00";
const USER_ID = "11111111-1111-1111-1111-111111111111";

function makeSupabaseMock(opts?: { userFound?: boolean }) {
  const slotsData = opts?.userFound
    ? [
        {
          id: "slot-1",
          user_id: USER_ID,
          course_code: "WIA2007",
          course_name: "Mobile App Dev Lab",
          day_of_week: 4,
          start_time: "14:00:00",
          end_time: "16:00:00",
          venue: "Lab 3",
          created_at: NOW,
        },
      ]
    : [];

  const chain = {
    select: () => chain,
    eq: () => chain,
    maybeSingle: async () => ({
      data: opts?.userFound
        ? {
            id: USER_ID,
            whatsapp_phone: "60123456789",
            dashboard_token: "tok",
            full_name: null,
            matric_no: null,
            email: null,
            faculty: null,
            phone_display: null,
            year_of_study: null,
            email_reminders_enabled: true,
            google_calendar_connected: false,
            google_refresh_token_encrypted: null,
            google_calendar_id: null,
            created_at: NOW,
            updated_at: NOW,
          }
        : null,
      error: null,
    }),
  };

  return {
    schema: () => ({
      from: (table: string) => {
        if (table === "users") return chain;
        if (table === "timetable_slots") {
          return {
            select: () => ({
              eq: async () => ({ data: slotsData, error: null }),
            }),
          };
        }
        if (table === "posters") {
          return {
            insert: (payload: Record<string, unknown>) => ({
              select: () => ({
                single: async () => ({
                  data: { id: "poster-1", title: "T", ...payload },
                  error: null,
                }),
              }),
            }),
          };
        }
        throw new Error(`unexpected table ${table}`);
      },
    }),
    storage: {
      from: () => ({
        upload: async () => ({ error: null }),
        getPublicUrl: () => ({
          data: { publicUrl: "https://example.supabase.co/storage/v1/object/public/posters/x.jpg" },
        }),
      }),
    },
  };
}

function baseExtraction(overrides?: Partial<PosterExtraction>): PosterExtraction {
  return {
    title: "UM Tech Jam",
    category: "hackathon",
    organizer: "UM",
    summary: "A hackathon.",
    event_start_iso: "2026-12-10T14:30:00+08:00", // Thursday 14:30 MY
    event_end_iso: "2026-12-10T17:00:00+08:00",
    registration_deadline_iso: null,
    venue: "UM",
    fee_or_pay: "Free",
    eligibility_notes: null,
    extracted_url: "https://poster-text-link.example.com",
    ...overrides,
  };
}

beforeEach(() => {
  mockDecodeQr.mockReset();
  mockExtractPoster.mockReset();
});

describe("analyzePoster", () => {
  it("prefers the decoded QR URL over the extracted text URL", async () => {
    const supabase = makeSupabaseMock({ userFound: false });
    mockDecodeQr.mockResolvedValue("https://qr-forms.example.com/register");
    mockExtractPoster.mockResolvedValue(baseExtraction());

    const result = await analyzePoster(
      { imageBuffer: Buffer.from("img"), dashboardToken: null, nowIso: NOW },
      { supabase: supabase as never, nowIso: NOW },
    );

    expect(result.decodedQrUrl).toBe("https://qr-forms.example.com/register");
    expect(result.poster.primary_action_url).toBe(
      "https://qr-forms.example.com/register",
    );
    expect(result.poster.extracted_url).toBe(
      "https://poster-text-link.example.com",
    );
  });

  it("falls back to the extracted URL when QR decode returns null", async () => {
    const supabase = makeSupabaseMock({ userFound: false });
    mockDecodeQr.mockResolvedValue(null);
    mockExtractPoster.mockResolvedValue(baseExtraction());

    const result = await analyzePoster(
      { imageBuffer: Buffer.from("img"), nowIso: NOW },
      { supabase: supabase as never, nowIso: NOW },
    );
    expect(result.poster.primary_action_url).toBe(
      "https://poster-text-link.example.com",
    );
  });

  it("attaches a clash when the event overlaps the user's Thursday class", async () => {
    const supabase = makeSupabaseMock({ userFound: true });
    mockDecodeQr.mockResolvedValue(null);
    mockExtractPoster.mockResolvedValue(baseExtraction());

    const result = await analyzePoster(
      { imageBuffer: Buffer.from("img"), dashboardToken: "tok", nowIso: NOW },
      { supabase: supabase as never, nowIso: NOW },
    );

    expect(result.clash.status).toBe("clash");
    expect(result.poster.clash_status).toBe("clash");
    expect(result.poster.clash_details).toEqual([
      expect.objectContaining({ course_code: "WIA2007" }),
    ]);
  });

  it("returns free when no user/timetable is resolved", async () => {
    const supabase = makeSupabaseMock({ userFound: false });
    mockDecodeQr.mockResolvedValue(null);
    mockExtractPoster.mockResolvedValue(baseExtraction());

    const result = await analyzePoster(
      { imageBuffer: Buffer.from("img"), dashboardToken: "unknown-tok", nowIso: NOW },
      { supabase: supabase as never, nowIso: NOW },
    );
    expect(result.clash.status).toBe("free");
    expect(result.poster.clash_status).toBe("free");
  });

  it("stores unknown clash status when Gemini returns null event times", async () => {
    const supabase = makeSupabaseMock({ userFound: true });
    mockDecodeQr.mockResolvedValue(null);
    mockExtractPoster.mockResolvedValue(
      baseExtraction({ event_start_iso: null, event_end_iso: null }),
    );

    const result = await analyzePoster(
      { imageBuffer: Buffer.from("img"), dashboardToken: "tok", nowIso: NOW },
      { supabase: supabase as never, nowIso: NOW },
    );
    expect(result.clash.status).toBe("unknown");
    expect(result.poster.clash_status).toBe("unknown");
  });

  it("uploads the image and stores the public URL", async () => {
    const supabase = makeSupabaseMock({ userFound: false });
    mockDecodeQr.mockResolvedValue(null);
    mockExtractPoster.mockResolvedValue(baseExtraction());

    const result = await analyzePoster(
      { imageBuffer: Buffer.from("img"), mimeType: "image/png", nowIso: NOW },
      { supabase: supabase as never, nowIso: NOW },
    );
    expect(result.poster.image_url).toContain("/storage/v1/object/public/posters/");
  });
});
