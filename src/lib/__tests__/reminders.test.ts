import { DateTime } from "luxon";
import { NextRequest } from "next/server";

import { beforeEach, describe, expect, it, vi } from "vitest";

import type { ReminderEmail } from "@/lib/reminders";
import type { PosterRow, UserRow } from "@/types/database";

const NOW = DateTime.fromISO("2026-12-03T10:00:00", { zone: "Asia/Kuala_Lumpur" });

function makePoster(overrides: Partial<PosterRow> = {}): PosterRow {
  return {
    id: "22222222-2222-2222-2222-222222222222",
    user_id: "11111111-1111-1111-1111-111111111111",
    source: "web",
    image_url: null,
    raw_caption: null,
    title: "UM Tech Jam",
    category: "hackathon",
    organizer: null,
    summary: "A hackathon.",
    event_start: "2026-12-10T14:30:00+08:00",
    event_end: null,
    registration_deadline: "2026-12-04T09:00:00+08:00", // 23h after NOW
    venue: "DK1",
    fee_or_pay: null,
    eligibility_notes: null,
    decoded_qr_url: null,
    extracted_url: null,
    primary_action_url: "https://forms.example.com/register",
    clash_status: "free",
    clash_details: [],
    triage_status: "saved",
    reminded_24h_at: null,
    reminded_6h_at: null,
    created_at: "2026-12-01T00:00:00+08:00",
    updated_at: "2026-12-01T00:00:00+08:00",
    ...overrides,
  };
}

function makeUser(overrides: Partial<UserRow> = {}): UserRow {
  return {
    id: "11111111-1111-1111-1111-111111111111",
    whatsapp_phone: null,
    telegram_chat_id: null,
    dashboard_token: "demojudge2026",
    full_name: "Aisyah Lim",
    matric_no: null,
    email: "aisyah@example.com",
    faculty: null,
    phone_display: null,
    year_of_study: null,
    email_reminders_enabled: true,
    google_calendar_connected: false,
    google_refresh_token_encrypted: null,
    google_calendar_id: null,
    created_at: "2026-12-01T00:00:00+08:00",
    updated_at: "2026-12-01T00:00:00+08:00",
    ...overrides,
  };
}

interface MockState {
  posters: PosterRow[];
  users: UserRow[];
  marked: Array<{ id: string; patch: Record<string, unknown> }>;
}

const mockState: MockState = { posters: [], users: [], marked: [] };

/** Fluent Supabase mock: select returns posters/users; update records marks. */
vi.mock("@/lib/supabase", () => ({
  getSupabaseAdminClient: () => {
    const client: Record<string, unknown> = {
      // Code paths use both supabase.from(...) and supabase.schema(...).from(...);
      // chain everything off the same object so both work.
      schema: () => client,
      from(table: string) {
        const chainObj: Record<string, unknown> = {};
        const pendingEq: Record<string, string> = {};
        let patch: Record<string, unknown> | null = null;
        chainObj.select = () => chainObj;
        chainObj.eq = (col: string, val: string) => {
          pendingEq[col] = val;
          return chainObj;
        };
        chainObj.gt = () => chainObj;
        chainObj.lte = () => chainObj;
        chainObj.not = () => chainObj;
        chainObj.or = () => chainObj;
        chainObj.update = (p: Record<string, unknown>) => {
          patch = p;
          return chainObj;
        };
        chainObj.maybeSingle = async () => {
          if (table === "users") {
            const user = mockState.users.find((u) => u.id === pendingEq.id) ?? null;
            return { data: user, error: null };
          }
          return { data: null, error: null };
        };
        chainObj.then = (resolve: (r: unknown) => unknown) => {
          if (table === "posters" && patch) {
            mockState.marked.push({ id: pendingEq.id, patch });
            return resolve({ data: null, error: null });
          }
          if (table === "posters") return resolve({ data: mockState.posters, error: null });
          return resolve({ data: [], error: null });
        };
        return chainObj;
      },
    };
    return client;
  },
}));

import { GET } from "@/app/api/cron/reminders/route";
import { isDue24h, isDue6h, runReminderSweep } from "@/lib/reminders";

describe("isDue24h / isDue6h window selection", () => {
  it("flags a saved poster whose deadline is within 24h", () => {
    expect(isDue24h(makePoster(), NOW)).toBe(true);
  });

  it("does not flag 24h when deadline is beyond 24h", () => {
    const poster = makePoster({
      registration_deadline: "2026-12-04T11:00:00+08:00", // 25h away
    });
    expect(isDue24h(poster, NOW)).toBe(false);
  });

  it("flags 6h only when deadline is within 6h", () => {
    expect(isDue6h(makePoster({ registration_deadline: "2026-12-03T15:00:00+08:00" }), NOW)).toBe(true);
    expect(isDue6h(makePoster({ registration_deadline: "2026-12-03T17:00:00+08:00" }), NOW)).toBe(false);
  });

  it("ignores inbox/registered/passed posters and already-reminded ones", () => {
    expect(isDue24h(makePoster({ triage_status: "inbox" }), NOW)).toBe(false);
    expect(isDue6h(makePoster({ triage_status: "registered" }), NOW)).toBe(false);
    expect(
      isDue24h(makePoster({ reminded_24h_at: "2026-12-03T08:00:00+08:00" }), NOW),
    ).toBe(false);
    expect(
      isDue6h(makePoster({ reminded_6h_at: "2026-12-03T08:00:00+08:00" }), NOW),
    ).toBe(false);
  });

  it("ignores missing, invalid, or already-closed deadlines", () => {
    expect(isDue24h(makePoster({ registration_deadline: null }), NOW)).toBe(false);
    expect(isDue24h(makePoster({ registration_deadline: "not-a-date" }), NOW)).toBe(false);
    expect(isDue6h(makePoster({ registration_deadline: "2026-12-03T08:00:00+08:00" }), NOW)).toBe(false);
  });
});

describe("runReminderSweep", () => {
  let sendEmail: ReturnType<typeof vi.fn>;

  beforeEach(() => {
    sendEmail = vi.fn(async (_email: ReminderEmail) => undefined);
    mockState.posters = [];
    mockState.users = [];
    mockState.marked = [];
  });

  async function sweep(posters: PosterRow[], users: UserRow[]) {
    mockState.posters = posters;
    mockState.users = users;
    const summary = await runReminderSweep(NOW, {
      sendEmail,
      appUrl: "https://app.example.com",
      resendApiKey: "re_test",
      reminderFromEmail: "reminders@example.com",
    });
    return { summary, marked: mockState.marked };
  }

  it("sends a 24h email and marks reminded_24h_at", async () => {
    const poster = makePoster();
    const { summary, marked } = await sweep([poster], [makeUser()]);

    expect(summary.sent).toBe(1);
    expect(summary.due24h).toBe(1);
    expect(sendEmail).toHaveBeenCalledTimes(1);
    const email = sendEmail.mock.calls[0][0] as ReminderEmail;
    expect(email.to).toBe("aisyah@example.com");
    expect(email.subject).toContain("UM Tech Jam");
    expect(email.html).toContain("https://forms.example.com/register");
    expect(email.html).toContain("https://app.example.com/u/demojudge2026");
    expect(marked).toEqual([
      {
        id: poster.id,
        patch: { reminded_24h_at: NOW.toISO(), reminded_6h_at: null },
      },
    ]);
  });

  it("sends a 6h email and marks reminded_6h_at when inside 6 hours", async () => {
    const poster = makePoster({ registration_deadline: "2026-12-03T15:00:00+08:00" });
    const { summary, marked } = await sweep([poster], [makeUser()]);

    expect(summary.due6h).toBe(1);
    expect(summary.sent).toBe(1);
    const email = sendEmail.mock.calls[0][0] as ReminderEmail;
    expect(email.subject).toContain("Closes in");
    expect(marked).toEqual([
      {
        id: poster.id,
        patch: { reminded_24h_at: NOW.toISO(), reminded_6h_at: NOW.toISO() },
      },
    ]);
  });

  it("never double-fires: no send once the matching flag is set", async () => {
    const poster = makePoster({ reminded_24h_at: "2026-12-02T10:00:00+08:00" });
    const { summary, marked } = await sweep([poster], [makeUser()]);

    expect(summary.sent).toBe(0);
    expect(sendEmail).not.toHaveBeenCalled();
    expect(marked).toEqual([]);
  });

  it("does not mark the flag when the email send fails", async () => {
    sendEmail.mockRejectedValueOnce(new Error("Resend down"));
    const poster = makePoster();
    const { summary, marked } = await sweep([poster], [makeUser()]);

    expect(summary.failed).toBe(1);
    expect(summary.sent).toBe(0);
    expect(marked).toEqual([]);
  });

  it("skips users without an email or with reminders disabled, without marking", async () => {
    const noEmail = makePoster();
    const disabled = makePoster({
      id: "33333333-3333-3333-3333-333333333333",
      user_id: "44444444-4444-4444-4444-444444444444",
      registration_deadline: "2026-12-03T15:00:00+08:00",
    });
    const { summary, marked } = await sweep(
      [noEmail, disabled],
      [makeUser({ email: null }), makeUser({ id: disabled.user_id!, email_reminders_enabled: false })],
    );

    expect(summary.skipped).toBe(2);
    expect(summary.sent).toBe(0);
    expect(sendEmail).not.toHaveBeenCalled();
    expect(marked).toEqual([]);
  });
});

describe("GET /api/cron/reminders auth", () => {
  function makeRequest(secret: string | null): Parameters<typeof GET>[0] {
    const headers: Record<string, string> = {};
    if (secret) headers.Authorization = `Bearer ${secret}`;
    return new NextRequest("http://localhost:3001/api/cron/reminders", { headers });
  }

  it("rejects requests without the Bearer secret", async () => {
    vi.stubEnv("CRON_SECRET", "s3cr3t");
    const res = await GET(makeRequest(null));
    expect(res.status).toBe(403);
  });

  it("rejects a wrong secret", async () => {
    vi.stubEnv("CRON_SECRET", "s3cr3t");
    const res = await GET(makeRequest("wrong"));
    expect(res.status).toBe(403);
  });

  it("accepts the correct secret and returns the sweep summary", async () => {
    vi.stubEnv("CRON_SECRET", "s3cr3t");
    mockState.posters = [];
    mockState.users = [];
    mockState.marked = [];
    const res = await GET(makeRequest("s3cr3t"));
    expect(res.status).toBe(200);
    const body = (await res.json()) as { ok: boolean; sent: number };
    expect(body.ok).toBe(true);
    expect(body.sent).toBe(0);
  });

  it("refuses to run at all when CRON_SECRET is unset", async () => {
    vi.stubEnv("CRON_SECRET", "");
    const res = await GET(makeRequest(""));
    expect(res.status).toBe(403);
  });
});
