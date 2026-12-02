import { describe, expect, it, vi } from "vitest";

import { GET, PUT } from "@/app/api/timetable/[token]/route";
import type { TimetableSlotRow } from "@/types/database";

const TOKEN = "tok-123";
const USER_ID = "11111111-1111-1111-1111-111111111111";

function chain(resolutions: { maybeSingle?: unknown; list?: unknown; insertResult?: unknown }) {
  const chainObj: Record<string, unknown> = {};
  chainObj.eq = () => chainObj;
  chainObj.order = () => chainObj;
  chainObj.delete = () => chainObj;
  chainObj.insert = () => chainObj;
  // Awaiting select() resolves to the insert result when set (route does
  // insert(...).select()), otherwise it's a no-op link.
  chainObj.select = () =>
    "insertResult" in resolutions ? resolutions.insertResult : chainObj;
  chainObj.maybeSingle = async () =>
    "maybeSingle" in resolutions ? resolutions.maybeSingle : { data: null, error: null };
  chainObj.then = undefined;
  // list resolution is returned when awaited directly (eq(...) awaited pattern)
  chainObj.list = resolutions.list;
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

function makeSlot(overrides: Partial<TimetableSlotRow> = {}): TimetableSlotRow {
  return {
    id: "slot-1",
    user_id: USER_ID,
    course_code: "WIA2007",
    course_name: "Mobile App Dev Lab",
    day_of_week: 4,
    start_time: "14:00:00",
    end_time: "16:00:00",
    venue: "Lab 3",
    created_at: "2026-12-01T00:00:00Z",
    ...overrides,
  };
}

async function put(body: unknown) {
  const response = await PUT(
    new Request("http://localhost/api/timetable/x", {
      method: "PUT",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(body),
    }) as never,
    { params: Promise.resolve({ token: TOKEN }) },
  );
  return { status: response.status, json: (await response.json()) as Record<string, unknown> };
}

describe("GET /api/timetable/[token]", () => {
  it("returns 404 for an invalid token", async () => {
    tables = {
      users: chain({ maybeSingle: { data: null, error: null } }),
      timetable_slots: chain({ list: { data: [], error: null } }),
    };
    const response = await GET(new Request("http://localhost/x") as never, {
      params: Promise.resolve({ token: "bad" }),
    });
    expect(response.status).toBe(404);
  });
});

describe("PUT /api/timetable/[token]", () => {
  it("rejects malformed slot payloads with 400", async () => {
    tables = {
      users: chain({ maybeSingle: { data: { id: USER_ID }, error: null } }),
      timetable_slots: chain({}),
    };
    const { status } = await put({
      slots: [{ course_code: "X", day_of_week: 8, start_time: "9am", end_time: "10am" }],
    });
    expect(status).toBe(400);
  });

  it("rejects an empty body with 400", async () => {
    const { status } = await put({ nonsense: true });
    expect(status).toBe(400);
  });

  it("returns 404 for an invalid token", async () => {
    tables = {
      users: chain({ maybeSingle: { data: null, error: null } }),
      timetable_slots: chain({}),
    };
    const { status } = await put({ slots: [] });
    expect(status).toBe(404);
  });

  it("replaces slots and returns the inserted rows", async () => {
    tables = {
      users: chain({ maybeSingle: { data: { id: USER_ID }, error: null } }),
      timetable_slots: chain({
        insertResult: { data: [makeSlot()], error: null },
      }),
    };
    const { status, json } = await put({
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
    });
    expect(status).toBe(200);
    expect((json.slots as TimetableSlotRow[]).length).toBe(1);
    expect((json.slots as TimetableSlotRow[])[0].course_code).toBe("WIA2007");
  });

  it("accepts an empty slot list (clears the timetable)", async () => {
    tables = {
      users: chain({ maybeSingle: { data: { id: USER_ID }, error: null } }),
      timetable_slots: chain({}),
    };
    const { status, json } = await put({ slots: [] });
    expect(status).toBe(200);
    expect(json.slots).toEqual([]);
  });
});
