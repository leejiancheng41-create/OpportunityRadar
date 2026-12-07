import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const mockGenerateContent = vi.fn();

vi.mock("@google/genai", () => ({
  GoogleGenAI: class {
    models = { generateContent: mockGenerateContent };
    constructor(_opts: unknown) {}
  },
}));

import {
  extractPosterFromImageOrText,
  extractTimetableFromImage,
  PosterExtractionSchema,
  TimetableExtractionSchema,
} from "@/lib/ai";

function geminiJsonResponse(payload: unknown) {
  return { text: JSON.stringify(payload) };
}

const NOW = "2026-12-02T10:00:00+08:00";

beforeEach(() => {
  mockGenerateContent.mockReset();
  process.env.GEMINI_API_KEY = "test-key";
});

afterEach(() => {
  vi.restoreAllMocks();
  delete process.env.GEMINI_API_KEY;
});

describe("PosterExtractionSchema", () => {
  it("accepts a valid extraction with nulls", () => {
    const parsed = PosterExtractionSchema.parse({
      title: "UM Tech Jam",
      category: "hackathon",
      organizer: null,
      summary: "A 24h hackathon.",
      event_start_iso: null,
      event_end_iso: null,
      registration_deadline_iso: null,
      venue: null,
      fee_or_pay: null,
      eligibility_notes: null,
      extracted_url: null,
    });
    expect(parsed.title).toBe("UM Tech Jam");
  });

  it("coerces an unrecognized category to 'other' (live Gemini 500 regression)", () => {
    // Reproduced live 2026-12-06 on production: Gemini occasionally answered
    // "bootcamp"/"seminar" etc. and the strict enum failed the whole request.
    const parsed = PosterExtractionSchema.parse({
      title: "x",
      category: "bootcamp",
      summary: "",
    });
    expect(parsed.category).toBe("other");
  });

  it("maps an unrecognized category to 'other' instead of failing", () => {
    const parsed = PosterExtractionSchema.parse({
      title: "x",
      category: "seminar",
      summary: "",
    });
    expect(parsed.category).toBe("other");
  });

  it("maps an empty-string category to 'other'", () => {
    const parsed = PosterExtractionSchema.parse({
      title: "x",
      category: "",
      summary: "",
    });
    expect(parsed.category).toBe("other");
  });

  it("preserves a recognized category unchanged", () => {
    const parsed = PosterExtractionSchema.parse({
      title: "x",
      category: "GIG",
      summary: "",
    });
    expect(parsed.category).toBe("gig");
  });
});

describe("extractPosterFromImageOrText", () => {
  it("parses Gemini JSON and applies the +2h default end time", async () => {
    mockGenerateContent.mockResolvedValue(
      geminiJsonResponse({
        title: "Crew Gig",
        category: "gig",
        organizer: "EventX",
        summary: "Paid event crew.",
        event_start_iso: "2026-12-12T09:00:00+08:00",
        event_end_iso: null,
        registration_deadline_iso: "2026-12-08T23:59:00+08:00",
        venue: "UM",
        fee_or_pay: "RM100/day",
        eligibility_notes: "Not stated on poster",
        extracted_url: null,
      }),
    );

    const result = await extractPosterFromImageOrText({
      imageBuffer: Buffer.from("fake-image"),
      mimeType: "image/png",
      nowIso: NOW,
    });

    expect(result.event_end_iso).toBe("2026-12-12T03:00:00.000Z"); // 09:00+08:00 = 01:00Z, +2h
    expect(mockGenerateContent.mock.calls[0][0].contents).toHaveLength(1);
    expect(mockGenerateContent.mock.calls[0][0].contents[0].inlineData.mimeType).toBe(
      "image/png",
    );
    // System prompt embeds the current MY date for relative-date resolution
    expect(mockGenerateContent.mock.calls[0][0].config.systemInstruction).toContain(
      "2026",
    );
  });

  it("does not invent an end time when the start has no time component", async () => {
    mockGenerateContent.mockResolvedValue(
      geminiJsonResponse({
        title: "Talk",
        category: "workshop",
        organizer: null,
        summary: "s",
        event_start_iso: null,
        event_end_iso: null,
        registration_deadline_iso: null,
        venue: null,
        fee_or_pay: null,
        eligibility_notes: null,
        extracted_url: null,
      }),
    );

    const result = await extractPosterFromImageOrText({
      caption: "Scholarship talk this Friday",
      nowIso: NOW,
    });
    expect(result.event_end_iso).toBeNull();
    // Caption-only path sends text content, not image
    expect(mockGenerateContent.mock.calls[0][0].contents[0].text).toContain(
      "Scholarship talk",
    );
  });

  it("throws a clear error when Gemini returns non-JSON", async () => {
    mockGenerateContent.mockResolvedValue({ text: "not json at all" });
    await expect(
      extractPosterFromImageOrText({ caption: "x", nowIso: NOW }),
    ).rejects.toThrow(/invalid JSON/);
  });

  it("retries and succeeds when Gemini returns a transient 503 (live regression)", async () => {
    // Reproduced live 2026-12-07: gemini-3.5-flash-lite intermittently
    // answers 503 "high demand" and the webhook fell back to the failure
    // reply. Transient errors must be retried with backoff.
    const overloaded = new Error(
      JSON.stringify({ error: { code: 503, status: "UNAVAILABLE" } }),
    );
    mockGenerateContent
      .mockRejectedValueOnce(overloaded)
      .mockResolvedValueOnce(
        geminiJsonResponse({
          title: "Crew Gig",
          category: "gig",
          organizer: "EventX",
          summary: "Paid event crew.",
          event_start_iso: null,
          event_end_iso: null,
          registration_deadline_iso: null,
          venue: null,
          fee_or_pay: "RM100/day",
          eligibility_notes: null,
          extracted_url: null,
        }),
      );

    const result = await extractPosterFromImageOrText({
      caption: "crew gig",
      nowIso: NOW,
    });
    expect(result.title).toBe("Crew Gig");
    expect(mockGenerateContent).toHaveBeenCalledTimes(2);
  });

  it("gives up after max retries when Gemini stays overloaded", async () => {
    const overloaded = new Error(
      JSON.stringify({ error: { code: 503, status: "UNAVAILABLE" } }),
    );
    mockGenerateContent.mockRejectedValue(overloaded);

    await expect(
      extractPosterFromImageOrText({ caption: "x", nowIso: NOW }),
    ).rejects.toThrow(/Gemini (overloaded|error|503|UNAVAILABLE)/i);
  });

  it("throws when neither image nor caption is provided", async () => {
    await expect(
      extractPosterFromImageOrText({ nowIso: NOW }),
    ).rejects.toThrow(/image and\/or caption/);
  });

  it("surfaces a Zod validation error on schema-mismatched output", async () => {
    mockGenerateContent.mockResolvedValue(
      geminiJsonResponse({ title: "Missing required fields" }),
    );
    await expect(
      extractPosterFromImageOrText({ caption: "x", nowIso: NOW }),
    ).rejects.toThrow();
  });
});

describe("extractTimetableFromImage", () => {
  it("parses slots from Gemini JSON", async () => {
    mockGenerateContent.mockResolvedValue(
      geminiJsonResponse({
        slots: [
          {
            course_code: "WIA2007",
            course_name: "Mobile App Dev Lab",
            day_of_week: 4,
            start_time: "14:00",
            end_time: "16:00",
            venue: "Lab 3",
          },
        ],
      }),
    );

    const result = await extractTimetableFromImage({
      imageBuffer: Buffer.from("tt"),
      nowIso: NOW,
    });
    expect(result.slots).toHaveLength(1);
    expect(result.slots[0].day_of_week).toBe(4);
  });

  it("accepts a bare array of slots when Gemini omits the wrapper object", async () => {
    // Reproduced live 2026-12-05: Gemini returned a top-level JSON array
    // for a timetable screenshot, not { slots: [...] }.
    mockGenerateContent.mockResolvedValue(
      geminiJsonResponse([
        {
          course_code: "CPT111",
          course_name: "Lecture",
          day_of_week: 1,
          start_time: "08:00",
          end_time: "10:00",
          venue: "K2 DK5",
        },
        {
          course_code: "WIA2007",
          course_name: "Lab",
          day_of_week: 2,
          start_time: "10:00",
          end_time: "12:00",
          venue: "Lab 3",
        },
      ]),
    );

    const result = await extractTimetableFromImage({
      imageBuffer: Buffer.from("tt"),
      nowIso: NOW,
    });
    expect(result.slots).toHaveLength(2);
    expect(result.slots[0].course_code).toBe("CPT111");
    expect(result.slots[1].start_time).toBe("10:00");
  });

  it("rejects out-of-range day_of_week", async () => {
    mockGenerateContent.mockResolvedValue(
      geminiJsonResponse({
        slots: [
          {
            course_code: "X",
            course_name: null,
            day_of_week: 9,
            start_time: "10:00",
            end_time: "12:00",
            venue: null,
          },
        ],
      }),
    );
    await expect(
      extractTimetableFromImage({ imageBuffer: Buffer.from("x"), nowIso: NOW }),
    ).rejects.toThrow();
  });
});

describe("TimetableExtractionSchema", () => {
  it("rejects malformed time strings", () => {
    expect(() =>
      TimetableExtractionSchema.parse({
        slots: [
          {
            course_code: "X",
            course_name: null,
            day_of_week: 1,
            start_time: "10am",
            end_time: "12:00",
            venue: null,
          },
        ],
      }),
    ).toThrow();
  });
});
