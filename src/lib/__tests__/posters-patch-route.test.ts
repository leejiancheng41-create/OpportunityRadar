import { beforeEach, describe, expect, it, vi } from "vitest";

const { mockCheckClash } = vi.hoisted(() => ({ mockCheckClash: vi.fn() }));

vi.mock("@/lib/clash", () => ({ checkClash: mockCheckClash }));

import { PATCH } from "@/app/api/posters/[id]/route";
import type { PosterRow } from "@/types/database";

const TOKEN = "dash-token-abc";
const USER_ID = "11111111-1111-1111-1111-111111111111";
const POSTER_ID = "22222222-2222-2222-2222-222222222222";

function makePoster(overrides: Partial<PosterRow> = {}): PosterRow {
  return {
    id: POSTER_ID,
    user_id: USER_ID,
    source: "web",
    image_url: null,
    raw_caption: null,
    title: "USM Varsity Hackathon",
    category: "hackathon",
    organizer: null,
    summary: "A hackathon.",
    event_start: "2026-12-12T09:00:00+08:00",
    event_end: "2026-12-12T17:00:00+08:00",
    registration_deadline: "2026-12-10T23:59:00+08:00",
    venue: null,
    fee_or_pay: null,
    eligibility_notes: null,
    decoded_qr_url: null,
    extracted_url: null,
    primary_action_url: null,
    clash_status: "free",
    clash_details: [],
    triage_status: "inbox",
    reminded_24h_at: null,
    reminded_6h_at: null,
    created_at: "2026-12-01T00:00:00+08:00",
    updated_at: "2026-12-01T00:00:00+08:00",
    ...overrides,
  };
}

/** Minimal fluent Supabase mock: table → resolution for each chain method. */
function chain(resolutions: {
  maybeSingle?: unknown;
  single?: unknown;
  eqList?: unknown;
}) {
  const chainObj: Record<string, unknown> = {};
  chainObj.select = () => chainObj;
  chainObj.eq = () => chainObj;
  chainObj.update = () => chainObj;
  chainObj.maybeSingle = async () =>
    "maybeSingle" in resolutions ? resolutions.maybeSingle : { data: null, error: null };
  chainObj.single = async () =>
    "single" in resolutions ? resolutions.single : { data: null, error: null };
  return chainObj;
}

let tables: Record<string, ReturnType<typeof chain>>;

vi.mock("@/lib/supabase", () => ({
  getSupabaseAdminClient: () => ({
    schema: () => ({
      from: (table: string) => tables[table],
    }),
  }),
}));

function makeRequest(body: unknown, token: string | null = TOKEN): Parameters<typeof PATCH>[0] {
  const headers: Record<string, string> = { "Content-Type": "application/json" };
  if (token) headers["x-dashboard-token"] = token;
  return new Request("http://localhost/api/posters/x", {
    method: "PATCH",
    headers,
    body: JSON.stringify(body),
  }) as unknown as Parameters<typeof PATCH>[0];
}

async function patch(body: unknown, token?: string | null) {
  const response = await PATCH(makeRequest(body, token), {
    params: Promise.resolve({ id: POSTER_ID }),
  });
  return { status: response.status, json: (await response.json()) as Record<string, unknown> };
}

describe("PATCH /api/posters/[id]", () => {
  beforeEach(() => {
    mockCheckClash.mockReset();
    tables = {
      users: chain({ maybeSingle: { data: { id: USER_ID }, error: null } }),
      timetable_slots: chain({ eqList: { data: [], error: null } }),
      posters: chain({
        maybeSingle: { data: makePoster(), error: null },
        single: { data: makePoster({ triage_status: "saved" }), error: null },
      }),
    };
  });

  it("updates triage status without recalculating clash", async () => {
    const { status, json } = await patch({ triage_status: "saved" });
    expect(status).toBe(200);
    expect((json.poster as PosterRow).triage_status).toBe("saved");
    expect(mockCheckClash).not.toHaveBeenCalled();
  });

  it("rejects a missing dashboard token with 401", async () => {
    const { status } = await patch({ triage_status: "saved" }, null);
    expect(status).toBe(401);
  });

  it("rejects invalid triage status values with 400", async () => {
    const { status } = await patch({ triage_status: "hacked" });
    expect(status).toBe(400);
  });

  it("rejects an empty patch body with 400", async () => {
    const { status } = await patch({});
    expect(status).toBe(400);
  });

  it("returns 404 for an unknown poster id", async () => {
    tables.posters = chain({ maybeSingle: { data: null, error: null } });
    const { status } = await patch({ triage_status: "saved" });
    expect(status).toBe(404);
  });

  it("returns 403 when the poster belongs to another user", async () => {
    tables.posters = chain({
      maybeSingle: {
        data: makePoster({ user_id: "99999999-9999-9999-9999-999999999999" }),
        error: null,
      },
    });
    const { status } = await patch({ triage_status: "saved" });
    expect(status).toBe(403);
  });

  it("recalculates the clash snapshot when the deadline is overridden", async () => {
    mockCheckClash.mockReturnValue({
      status: "clash",
      conflicts: [
        {
          course_code: "WIA2007",
          course_name: "Lab",
          day_of_week: 6,
          start_time: "10:00",
          end_time: "12:00",
          venue: null,
        },
      ],
    });
    tables.timetable_slots = chain({
      eqList: {
        data: [
          {
            course_code: "WIA2007",
            day_of_week: 6,
            start_time: "10:00",
            end_time: "12:00",
          },
        ],
        error: null,
      },
    });
    tables.posters = chain({
      maybeSingle: { data: makePoster(), error: null },
      single: {
        data: makePoster({
          registration_deadline: "2026-12-12T10:00:00+08:00",
          clash_status: "clash",
        }),
        error: null,
      },
    });

    const { status, json } = await patch({
      registration_deadline: "2026-12-12T10:00:00+08:00",
    });
    expect(status).toBe(200);
    expect(mockCheckClash).toHaveBeenCalledOnce();
    const poster = json.poster as PosterRow;
    expect(poster.clash_status).toBe("clash");
    expect(poster.registration_deadline).toBe("2026-12-12T10:00:00+08:00");
  });

  it("keeps the existing event date when only the deadline is patched", async () => {
    mockCheckClash.mockReturnValue({ status: "free", conflicts: [] });
    await patch({ registration_deadline: "2026-12-09T10:00:00+08:00" });
    const [startArg, endArg] = mockCheckClash.mock.calls[0];
    expect(startArg).toBe("2026-12-12T09:00:00+08:00");
    expect(endArg).toBe("2026-12-12T17:00:00+08:00");
  });
});
