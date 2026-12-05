import { NextRequest } from "next/server";

import { beforeEach, describe, expect, it, vi } from "vitest";

const SECRET_TOKEN = "test-telegram-secret";

// `after()` needs a Next.js request scope; in tests run it fire-and-forget,
// matching production semantics (response resolves, work continues).
vi.mock("next/server", async (importOriginal) => {
  const actual = await importOriginal<typeof import("next/server")>();
  return {
    ...actual,
    after: (callback: () => Promise<void>) => {
      void callback();
    },
  };
});

/** Let fire-and-forget after() work settle before asserting on side effects. */
async function settle(ms = 100): Promise<void> {
  await new Promise((resolve) => setTimeout(resolve, ms));
}

const NOW = "2026-12-02T10:00:00+08:00";

function basePoster(overrides?: Record<string, unknown>) {
  return {
    title: "UM Tech Jam",
    event_start: "2026-12-10T14:30:00+08:00",
    registration_deadline: "2026-12-08T23:59:00+08:00",
    primary_action_url: "https://forms.example.com/register",
    clash_status: "clash",
    clash_details: [
      {
        course_code: "WIA2007",
        course_name: "Mobile App Dev Lab",
        day_of_week: 4,
        start_time: "14:00:00",
        end_time: "16:00:00",
        venue: "Lab 3",
      },
    ],
    ...overrides,
  };
}

describe("verifyTelegramSecretToken", () => {
  it("accepts the matching secret token header", async () => {
    const { verifyTelegramSecretToken } = await import("@/lib/telegram");
    expect(verifyTelegramSecretToken(SECRET_TOKEN, SECRET_TOKEN)).toBe(true);
  });

  it("rejects a mismatched or missing header", async () => {
    const { verifyTelegramSecretToken } = await import("@/lib/telegram");
    expect(verifyTelegramSecretToken("wrong", SECRET_TOKEN)).toBe(false);
    expect(verifyTelegramSecretToken(null, SECRET_TOKEN)).toBe(false);
    expect(verifyTelegramSecretToken("", SECRET_TOKEN)).toBe(false);
  });
});

describe("escapeTelegramMarkdownV2", () => {
  it("escapes all MarkdownV2 special characters", async () => {
    const { escapeTelegramMarkdownV2 } = await import("@/lib/telegram");
    const escaped = escapeTelegramMarkdownV2("a_b*c[d](e)~f`g>h#+i-j=k|l.m!n\\o");
    expect(escaped).toBe(
      "a\\_b\\*c\\[d\\]\\(e\\)\\~f\\`g\\>h\\#\\+i\\-j\\=k\\|l\\.m\\!n\\\\o",
    );
  });

  it("leaves plain text unchanged", async () => {
    const { escapeTelegramMarkdownV2 } = await import("@/lib/telegram");
    expect(escapeTelegramMarkdownV2("plain text 123")).toBe("plain text 123");
  });
});

describe("formatTelegramReply", () => {
  it("renders the full template with clash, deadline countdown, QR and gcal link", async () => {
    const { formatTelegramReply } = await import("@/lib/telegram");
    const reply = formatTelegramReply(basePoster(), "https://app.example.com/u/tok", NOW);

    expect(reply).toContain("📌 *UM Tech Jam*");
    expect(reply).toContain("🗓️ Event: Thu 10 Dec, 2:30 PM");
    expect(reply).toContain("⚠️ Clashes with WIA2007 \\(14:00–16:00\\)");
    expect(reply).toContain("⏰ Closes: Tue 8 Dec, 11:59 PM \\(");
    expect(reply).toContain("left\\)");
    expect(reply).toContain("🔗 Register: https://forms.example.com/register");
    expect(reply).toContain("📅 Set Alert: https://calendar.google.com/calendar/render");
    expect(reply).toContain("🌐 Dashboard: https://app.example.com/u/tok");
  });

  it("escapes MarkdownV2 special characters in the title", async () => {
    const { formatTelegramReply } = await import("@/lib/telegram");
    const reply = formatTelegramReply(
      basePoster({ title: "C++ Workshop (2026)!" }),
      "https://app.example.com/u/tok",
      NOW,
    );
    expect(reply).toContain("📌 *C\\+\\+ Workshop \\(2026\\)\\!*");
  });

  it("shows the free line when no clash", async () => {
    const { formatTelegramReply } = await import("@/lib/telegram");
    const reply = formatTelegramReply(
      basePoster({ clash_status: "free", clash_details: [] }),
      "https://app.example.com/u/tok",
      NOW,
    );
    expect(reply).toContain("✅ Free — no class clash!");
    expect(reply).not.toContain("⚠️");
  });

  it("shows the unknown line and 'no QR/link found' when fields are missing", async () => {
    const { formatTelegramReply } = await import("@/lib/telegram");
    const reply = formatTelegramReply(
      basePoster({
        clash_status: "unknown",
        clash_details: [],
        primary_action_url: null,
        registration_deadline: null,
        event_start: null,
      }),
      "https://app.example.com/u/tok",
      NOW,
    );
    expect(reply).toContain("ℹ️ Upload your timetable to check clashes");
    expect(reply).toContain("🔗 Register: No QR/link found on poster");
    expect(reply).toContain("🗓️ Event: Not stated");
    expect(reply).toContain("⏰ Closes: Not stated");
    expect(reply).not.toContain("📅 Set Alert:");
  });
});

describe("sniffImageMimeType", () => {
  it("detects PNG, JPEG, GIF, and WebP from magic bytes", async () => {
    const { sniffImageMimeType } = await import("@/lib/telegram");
    expect(sniffImageMimeType(Buffer.from("89504e470d0a1a0a0000000d49484452", "hex"))).toBe("image/png");
    expect(sniffImageMimeType(Buffer.from("ffd8ffe000104a464946", "hex"))).toBe("image/jpeg");
    expect(sniffImageMimeType(Buffer.from("4749463839610100", "hex"))).toBe("image/gif");
    expect(sniffImageMimeType(Buffer.from("524946461000000057454250", "hex"))).toBe("image/webp");
  });

  it("returns null for unrecognized bytes", async () => {
    const { sniffImageMimeType } = await import("@/lib/telegram");
    expect(sniffImageMimeType(Buffer.from("hello world!"))).toBeNull();
    expect(sniffImageMimeType(Buffer.alloc(4))).toBeNull();
  });
});

describe("telegram webhook POST", () => {
  const { state } = vi.hoisted(() => ({
    state: {
      wamids: new Set<string>(),
      users: [] as Array<Record<string, unknown>>,
      sendCalls: [] as Array<{ to: number; body: string; parseMode?: string }>,
    },
  }));

  vi.mock("@/lib/analyze-poster", () => ({
    analyzePoster: vi.fn().mockResolvedValue({
      poster: basePoster(),
      extraction: {},
      decodedQrUrl: null,
      clash: { status: "clash", conflicts: [] },
    }),
  }));

  vi.mock("@/lib/supabase", () => ({
    getSupabaseAdminClient: () => ({
      schema: () => ({
        from: (table: string) => {
          if (table === "processed_whatsapp_messages") {
            return {
              insert: (row: { wamid: string }) => {
                if (state.wamids.has(row.wamid)) {
                  return { error: { code: "23505", message: "duplicate key" } };
                }
                state.wamids.add(row.wamid);
                return { error: null };
              },
            };
          }
          if (table === "users") {
            return {
              select: () => ({
                eq: () => ({
                  maybeSingle: async () => {
                    if (state.users.length > 0) {
                      return { data: state.users[0], error: null };
                    }
                    return { data: null, error: null };
                  },
                }),
              }),
              insert: (row: Record<string, unknown>) => {
                const user = {
                  id: "user-1",
                  telegram_chat_id: row.telegram_chat_id,
                  full_name: row.full_name,
                  dashboard_token: "dash-token-abc",
                };
                state.users.push(user);
                return {
                  select: () => ({
                    single: async () => ({ data: user, error: null }),
                  }),
                };
              },
            };
          }
          throw new Error(`unexpected table ${table}`);
        },
      }),
      storage: {
        from: () => ({
          upload: async () => ({ error: null }),
          getPublicUrl: () => ({
            data: {
              publicUrl:
                "https://example.supabase.co/storage/v1/object/public/posters/x.jpg",
            },
          }),
        }),
      },
    }),
  }));

  vi.mock("@/lib/telegram", async (importOriginal) => {
    const actual = await importOriginal<typeof import("@/lib/telegram")>();
    return {
      ...actual,
      downloadTelegramFile: vi
        .fn()
        .mockResolvedValue({ buffer: Buffer.from("img"), mimeType: "image/jpeg" }),
      sendTelegramText: vi
        .fn()
        .mockImplementation(
          async (
            to: number,
            body: string,
            _token: string,
            options?: { parseMode?: string },
          ) => {
            state.sendCalls.push({ to, body, parseMode: options?.parseMode ?? "plain" } as { to: number; body: string; parseMode: string });
          },
        ),
    };
  });

  beforeEach(() => {
    state.wamids.clear();
    state.users.length = 0;
    state.sendCalls.length = 0;
    process.env.TELEGRAM_BOT_TOKEN = "bot-token";
    process.env.TELEGRAM_WEBHOOK_SECRET = SECRET_TOKEN;
    process.env.NEXT_PUBLIC_APP_URL = "https://app.example.com";
  });

  function makePostRequest(body: string, secretToken?: string) {
    return new NextRequest("http://localhost:3000/api/webhook/telegram", {
      method: "POST",
      body,
      headers: {
        "content-type": "application/json",
        ...(secretToken
          ? { "x-telegram-bot-api-secret-token": secretToken }
          : {}),
      },
    });
  }

  function updatePayload(
    overrides: Record<string, unknown> = {},
  ): string {
    return JSON.stringify({
      update_id: 1000 + state.wamids.size,
      message: {
        message_id: 500 + state.wamids.size,
        chat: { id: 123456 },
        from: { id: 123456, first_name: "Test User" },
        date: Math.floor(Date.now() / 1000),
        ...overrides,
      },
    });
  }

  it("rejects requests without the secret token header", async () => {
    const { POST } = await import("@/app/api/webhook/telegram/route");
    const body = updatePayload({ text: "/start" });
    const res = await POST(makePostRequest(body));
    expect(res.status).toBe(401);
    expect(state.sendCalls).toHaveLength(0);
  });

  it("rejects a wrong secret token", async () => {
    const { POST } = await import("@/app/api/webhook/telegram/route");
    const body = updatePayload({ text: "/start" });
    const res = await POST(makePostRequest(body, "evil-token"));
    expect(res.status).toBe(401);
  });

  it("answers /start with the welcome guide", async () => {
    const { POST } = await import("@/app/api/webhook/telegram/route");
    const body = updatePayload({ text: "/start" });
    const res = await POST(makePostRequest(body, SECRET_TOKEN));
    expect(res.status).toBe(200);
    await settle();
    expect(state.sendCalls).toHaveLength(1);
    expect(state.sendCalls[0].to).toBe(123456);
    expect(state.sendCalls[0].body).toContain("/dashboard");
    expect(state.sendCalls[0].body).toContain("/timetable");
    // Regression (2026-12-05 live): command replies must be plain text —
    // MarkdownV2 rejects unescaped '(' in "(image)" and the send 400s.
    expect(state.sendCalls[0].parseMode).toBe("plain");
  });

  it("answers /dashboard with the user's magic link and auto-creates the user", async () => {
    const { POST } = await import("@/app/api/webhook/telegram/route");
    const body = updatePayload({ text: "/dashboard" });
    const res = await POST(makePostRequest(body, SECRET_TOKEN));
    expect(res.status).toBe(200);
    await settle();
    expect(state.sendCalls).toHaveLength(1);
    expect(state.sendCalls[0].body).toContain("https://app.example.com/u/dash-token-abc");
    expect(state.users).toHaveLength(1);
    expect(state.users[0].telegram_chat_id).toBe("tg:123456");
    expect(state.users[0].full_name).toBe("Test User");
  });

  it("ingests a photo poster and replies with the formatted card", async () => {
    const { POST } = await import("@/app/api/webhook/telegram/route");
    const { downloadTelegramFile } = await import("@/lib/telegram");
    const body = updatePayload({
      photo: [{ file_id: "photo-small", file_size: 1000 }, { file_id: "photo-large", file_size: 50000 }],
      caption: "forwarded poster",
    });
    const res = await POST(makePostRequest(body, SECRET_TOKEN));
    expect(res.status).toBe(200);
    await settle();
    expect(state.sendCalls).toHaveLength(1);
    expect(state.sendCalls[0].body).toContain("📌 *UM Tech Jam*");
    // The poster card IS MarkdownV2 (escaped by formatTelegramReply).
    expect(state.sendCalls[0].parseMode).toBe("MarkdownV2");
    // Downloads the LARGEST photo size for OCR.
    expect(vi.mocked(downloadTelegramFile)).toHaveBeenCalledWith("photo-large", "bot-token");
  });

  it("ingests a forwarded image document as a poster", async () => {
    const { POST } = await import("@/app/api/webhook/telegram/route");
    const body = updatePayload({
      document: { file_id: "doc-1", mime_type: "image/png" },
      caption: null,
    });
    const res = await POST(makePostRequest(body, SECRET_TOKEN));
    expect(res.status).toBe(200);
    await settle();
    expect(state.sendCalls).toHaveLength(1);
    expect(state.sendCalls[0].body).toContain("📌 *UM Tech Jam*");
  });

  it("runs plain text through the announcement pipeline", async () => {
    const { POST } = await import("@/app/api/webhook/telegram/route");
    const { analyzePoster } = await import("@/lib/analyze-poster");
    const body = updatePayload({ text: "Hackathon this Sat, register at example.com" });
    const res = await POST(makePostRequest(body, SECRET_TOKEN));
    expect(res.status).toBe(200);
    await settle();
    expect(state.sendCalls).toHaveLength(1);
    expect(state.sendCalls[0].body).toContain("📌 *UM Tech Jam*");
    expect(vi.mocked(analyzePoster)).toHaveBeenCalledWith(
      expect.objectContaining({ caption: "Hackathon this Sat, register at example.com", source: "telegram" }),
    );
  });

  it("ignores non-image documents without analyzing", async () => {
    const { POST } = await import("@/app/api/webhook/telegram/route");
    const body = updatePayload({
      document: { file_id: "doc-pdf", mime_type: "application/pdf" },
    });
    const res = await POST(makePostRequest(body, SECRET_TOKEN));
    expect(res.status).toBe(200);
    await settle();
    expect(state.sendCalls).toHaveLength(0);
  });

  it("processes an update once and skips the duplicate (Telegram retry)", async () => {
    const { POST } = await import("@/app/api/webhook/telegram/route");
    const body = updatePayload({ text: "announcement text" });
    const res1 = await POST(makePostRequest(body, SECRET_TOKEN));
    expect(res1.status).toBe(200);
    await settle();
    expect(state.sendCalls).toHaveLength(1);

    // Retry with the identical body (same chat_id + message_id key).
    const res2 = await POST(makePostRequest(body, SECRET_TOKEN));
    expect(res2.status).toBe(200);
    await settle();
    expect(state.sendCalls).toHaveLength(1);
  });

  it("replies with a fallback message when poster analysis fails", async () => {
    const { POST } = await import("@/app/api/webhook/telegram/route");
    const { analyzePoster } = await import("@/lib/analyze-poster");
    const { sendTelegramText } = await import("@/lib/telegram");

    vi.mocked(analyzePoster).mockRejectedValueOnce(
      new Error("Gemini 500: model overloaded"),
    );

    const body = updatePayload({
      photo: [{ file_id: "photo-x", file_size: 50000 }],
    });
    const res = await POST(makePostRequest(body, SECRET_TOKEN));
    expect(res.status).toBe(200);
    await settle();
    expect(state.sendCalls).toHaveLength(1);
    expect(state.sendCalls[0].to).toBe(123456);
    expect(state.sendCalls[0].body).toMatch(/couldn'?t process/i);
    expect(state.sendCalls[0].body).toMatch(/try again/i);

    // The fallback send itself must not crash the route.
    vi.mocked(sendTelegramText).mockRejectedValueOnce(
      new Error("Telegram send failed: 500"),
    );
    const body2 = updatePayload({
      photo: [{ file_id: "photo-y", file_size: 50000 }],
    });
    const res2 = await POST(makePostRequest(body2, SECRET_TOKEN));
    expect(res2.status).toBe(200);
    await settle();
  });

  it("acknowledges the webhook before heavy processing completes", async () => {
    const { POST } = await import("@/app/api/webhook/telegram/route");
    const { analyzePoster } = await import("@/lib/analyze-poster");

    let release: () => void = () => {};
    const gate = new Promise<void>((resolve) => {
      release = resolve;
    });
    vi.mocked(analyzePoster).mockImplementationOnce(async () => {
      await gate; // hold processing open until we release it
      return {
        poster: basePoster(),
        extraction: {},
        decodedQrUrl: null,
        clash: { status: "free", conflicts: [] },
      } as unknown as Awaited<ReturnType<typeof analyzePoster>>;
    });

    const body = updatePayload({ text: "some announcement text" });
    const t0 = Date.now();
    const res = await POST(makePostRequest(body, SECRET_TOKEN));
    const elapsed = Date.now() - t0;
    expect(res.status).toBe(200);
    expect(elapsed).toBeLessThan(2000); // ack arrives while analysis is still pending
    expect(state.sendCalls).toHaveLength(0); // nothing sent yet

    release(); // let background processing finish
    await settle(200);
    expect(state.sendCalls).toHaveLength(1); // reply sent after ack
  });

  it("returns 500 when env vars are missing", async () => {
    const { POST } = await import("@/app/api/webhook/telegram/route");
    delete process.env.TELEGRAM_BOT_TOKEN;
    const body = updatePayload({ text: "/start" });
    const res = await POST(makePostRequest(body, SECRET_TOKEN));
    expect(res.status).toBe(500);
  });
});
