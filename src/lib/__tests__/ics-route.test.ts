import { NextRequest } from "next/server";
import { beforeEach, describe, expect, it, vi } from "vitest";

const { mockFrom } = vi.hoisted(() => ({ mockFrom: vi.fn() }));

vi.mock("@/lib/supabase", () => ({
  getSupabaseAdminClient: () => ({
    schema: () => ({ from: mockFrom }),
  }),
}));

import { GET } from "@/app/api/posters/[id]/ics/route";

function posterRow(overrides?: Record<string, unknown>) {
  return {
    title: "UM Tech Jam 2026",
    summary: "A 24h hackathon.",
    venue: "Universiti Malaya",
    event_start: "2026-12-12T01:00:00.000Z",
    event_end: "2026-12-13T09:00:00.000Z",
    registration_deadline: "2026-12-08T15:59:00.000Z",
    ...overrides,
  };
}

beforeEach(() => {
  mockFrom.mockReset();
});

function makeSupabaseResult(data: Record<string, unknown> | null) {
  const chain = {
    select: () => chain,
    eq: () => chain,
    maybeSingle: async () => ({ data, error: null }),
  };
  return chain;
}

describe("GET /api/posters/[id]/ics", () => {
  it("returns a text/calendar attachment with VALARMs", async () => {
    mockFrom.mockReturnValue(makeSupabaseResult(posterRow()));

    const response = await GET(new NextRequest("http://localhost/api/x"), {
      params: Promise.resolve({ id: "p1" }),
    });

    expect(response.status).toBe(200);
    expect(response.headers.get("Content-Type")).toBe("text/calendar; charset=utf-8");
    expect(response.headers.get("Content-Disposition")).toContain("attachment");

    const body = await response.text();
    expect(body).toContain("BEGIN:VCALENDAR");
    expect(body).toContain("SUMMARY:UM Tech Jam 2026");
    expect(body).toContain("TRIGGER:-PT24H");
    expect(body).toContain("TRIGGER:-PT6H");
    // deadline-based reminder: T-24h before 2026-12-08T15:59Z = 2026-12-07T15:59Z
    expect(body).toContain("DTSTART:20261207T155900Z");
  });

  it("returns 404 when the poster does not exist", async () => {
    mockFrom.mockReturnValue(makeSupabaseResult(null));

    const response = await GET(new NextRequest("http://localhost/api/x"), {
      params: Promise.resolve({ id: "missing" }),
    });
    expect(response.status).toBe(404);
  });

  it("returns 422 when the poster has no usable times", async () => {
    mockFrom.mockReturnValue(makeSupabaseResult(posterRow({
      event_start: null,
      event_end: null,
      registration_deadline: null,
    })));

    const response = await GET(new NextRequest("http://localhost/api/x"), {
      params: Promise.resolve({ id: "p2" }),
    });
    expect(response.status).toBe(422);
  });
});
