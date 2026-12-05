import { createHmac } from "node:crypto";

import { NextRequest } from "next/server";

import { beforeEach, describe, expect, it, vi } from "vitest";

const APP_SECRET = "test-app-secret";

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

function sign(body: string, secret = APP_SECRET): string {
  return `sha256=${createHmac("sha256", secret).update(body).digest("hex")}`;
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

describe("verifyWebhookSignature", () => {
  const body = JSON.stringify({ entry: [] });

  it("accepts a valid signature", async () => {
    const { verifyWebhookSignature } = await import("@/lib/whatsapp");
    expect(verifyWebhookSignature(body, sign(body), APP_SECRET)).toBe(true);
  });

  it("rejects a tampered body", async () => {
    const { verifyWebhookSignature } = await import("@/lib/whatsapp");
    const tampered = body.replace("entry", "entri");
    expect(verifyWebhookSignature(tampered, sign(body), APP_SECRET)).toBe(false);
  });

  it("rejects a signature computed with the wrong secret", async () => {
    const { verifyWebhookSignature } = await import("@/lib/whatsapp");
    expect(verifyWebhookSignature(body, sign(body, "evil"), APP_SECRET)).toBe(false);
  });

  it("rejects missing or malformed headers", async () => {
    const { verifyWebhookSignature } = await import("@/lib/whatsapp");
    expect(verifyWebhookSignature(body, null, APP_SECRET)).toBe(false);
    expect(verifyWebhookSignature(body, "notsha256", APP_SECRET)).toBe(false);
    expect(verifyWebhookSignature(body, "sha256=zzzz", APP_SECRET)).toBe(false);
  });
});

describe("formatWhatsAppReply", () => {
  it("renders the full template with clash, deadline countdown, QR and gcal link", async () => {
    const { formatWhatsAppReply } = await import("@/lib/whatsapp");
    const reply = formatWhatsAppReply(basePoster(), "https://app.example.com/u/tok", NOW);

    expect(reply).toContain("📌 *UM Tech Jam*");
    expect(reply).toContain("🗓️ Event: Thu 10 Dec, 2:30 PM");
    expect(reply).toContain("⚠️ Clashes with WIA2007 (14:00–16:00)");
    expect(reply).toContain("⏰ Closes: Tue 8 Dec, 11:59 PM (");
    expect(reply).toContain("left)");
    expect(reply).toContain("🔗 Register: https://forms.example.com/register");
    expect(reply).toContain("📅 Set Alert: https://calendar.google.com/calendar/render");
    expect(reply).toContain("🌐 Dashboard: https://app.example.com/u/tok");
  });

  it("shows the free line when no clash", async () => {
    const { formatWhatsAppReply } = await import("@/lib/whatsapp");
    const reply = formatWhatsAppReply(
      basePoster({ clash_status: "free", clash_details: [] }),
      "https://app.example.com/u/tok",
      NOW,
    );
    expect(reply).toContain("✅ Free — no class clash!");
    expect(reply).not.toContain("⚠️");
  });

  it("shows the unknown line and 'no QR/link found' when fields are missing", async () => {
    const { formatWhatsAppReply } = await import("@/lib/whatsapp");
    const reply = formatWhatsAppReply(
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

describe("webhook POST idempotency", () => {
  const { state } = vi.hoisted(() => ({
    state: {
      wamids: new Set<string>(),
      users: [] as Array<Record<string, unknown>>,
      sendCalls: [] as Array<{ to: string; body: string }>,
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
                  whatsapp_phone: row.whatsapp_phone,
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
            data: { publicUrl: "https://example.supabase.co/storage/v1/object/public/posters/x.jpg" },
          }),
        }),
      },
    }),
  }));

  vi.mock("@/lib/whatsapp", async (importOriginal) => {
    const actual = await importOriginal<typeof import("@/lib/whatsapp")>();
    return {
      ...actual,
      downloadWhatsAppMedia: vi
        .fn()
        .mockResolvedValue({ buffer: Buffer.from("img"), mimeType: "image/jpeg" }),
      sendWhatsAppText: vi
        .fn()
        .mockImplementation(async (to: string, body: string) => {
          state.sendCalls.push({ to, body });
        }),
    };
  });

  beforeEach(() => {
    state.wamids.clear();
    state.users.length = 0;
    state.sendCalls.length = 0;
    process.env.WHATSAPP_APP_SECRET = APP_SECRET;
    process.env.WHATSAPP_ACCESS_TOKEN = "token";
    process.env.WHATSAPP_PHONE_NUMBER_ID = "phone-id";
    process.env.NEXT_PUBLIC_APP_URL = "https://app.example.com";
  });

  function makePostRequest(body: string, signature?: string) {
    return new NextRequest("http://localhost:3000/api/webhook/whatsapp", {
      method: "POST",
      body,
      headers: {
        "content-type": "application/json",
        ...(signature ? { "x-hub-signature-256": signature } : {}),
      },
    });
  }

  function webhookPayload(wamid: string, withImage: boolean) {
    return JSON.stringify({
      entry: [
        {
          changes: [
            {
              value: {
                messages: [
                  {
                    from: "60123456789",
                    id: wamid,
                    timestamp: "1733107200",
                    ...(withImage
                      ? { image: { id: "media-1", mime_type: "image/jpeg" } }
                      : { text: { body: "dashboard" } }),
                  },
                ],
              },
            },
          ],
        },
      ],
    });
  }

  it("processes a message once and skips the duplicate wamid", async () => {
    const { POST } = await import("@/app/api/webhook/whatsapp/route");

    const body = webhookPayload("wamid-1", false);
    const res1 = await POST(makePostRequest(body, sign(body)));
    expect(res1.status).toBe(200);
    await settle();
    expect(state.sendCalls).toHaveLength(1);
    expect(state.sendCalls[0].body).toContain("https://app.example.com/u/dash-token-abc");

    // Meta retry with the same wamid: no second reply.
    const res2 = await POST(makePostRequest(body, sign(body)));
    expect(res2.status).toBe(200);
    await settle();
    expect(state.sendCalls).toHaveLength(1);
  });

  it("rejects unsigned or tampered requests with 401", async () => {
    const { POST } = await import("@/app/api/webhook/whatsapp/route");
    const body = webhookPayload("wamid-2", false);

    const resUnsigned = await POST(makePostRequest(body));
    expect(resUnsigned.status).toBe(401);

    const resTampered = await POST(
      makePostRequest(body.replace("dashboard", "dashbord"), sign(body)),
    );
    expect(resTampered.status).toBe(401);
    expect(state.sendCalls).toHaveLength(0);
  });

  it("ignores status callbacks without messages", async () => {
    const { POST } = await import("@/app/api/webhook/whatsapp/route");
    const body = JSON.stringify({
      entry: [{ changes: [{ value: { statuses: [{ status: "delivered" }] } }] }],
    });
    const res = await POST(makePostRequest(body, sign(body)));
    expect(res.status).toBe(200);
    expect(state.sendCalls).toHaveLength(0);
  });

  it("ingests an image poster and replies with the formatted card", async () => {
    const { POST } = await import("@/app/api/webhook/whatsapp/route");
    const body = webhookPayload("wamid-3", true);
    const res = await POST(makePostRequest(body, sign(body)));
    expect(res.status).toBe(200);
    await settle();
    expect(state.sendCalls).toHaveLength(1);
    expect(state.sendCalls[0].body).toContain("📌 *UM Tech Jam*");
    expect(state.users).toHaveLength(1); // auto-created user
  });

  it("replies with a fallback message when poster analysis fails", async () => {
    const { POST } = await import("@/app/api/webhook/whatsapp/route");
    const { analyzePoster } = await import("@/lib/analyze-poster");
    const { sendWhatsAppText } = await import("@/lib/whatsapp");

    vi.mocked(analyzePoster).mockRejectedValueOnce(
      new Error("Gemini 500: model overloaded"),
    );

    const body = webhookPayload("wamid-fail", true);
    const res = await POST(makePostRequest(body, sign(body)));
    expect(res.status).toBe(200); // still 200 so Meta does not retry
    await settle();
    expect(state.sendCalls).toHaveLength(1);
    expect(state.sendCalls[0].to).toBe("60123456789");
    expect(state.sendCalls[0].body).toMatch(/couldn'?t process/i);
    expect(state.sendCalls[0].body).toMatch(/try again/i);

    // The fallback send itself must not crash the route.
    vi.mocked(sendWhatsAppText).mockRejectedValueOnce(
      new Error("WhatsApp send failed: 500"),
    );
    const body2 = webhookPayload("wamid-fail2", true);
    const res2 = await POST(makePostRequest(body2, sign(body2)));
    expect(res2.status).toBe(200);
    await settle();
  });

  it("acknowledges the webhook before heavy processing completes", async () => {
    // Meta drops webhook deliveries that respond slowly; the route must
    // return 200 immediately and run ingestion in the background.
    const { POST } = await import("@/app/api/webhook/whatsapp/route");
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

    const body = webhookPayload("wamid-ack", false);
    // text message falls through to text ingestion path (analyzePoster)
    const payload = JSON.parse(body);
    payload.entry[0].changes[0].value.messages[0].text = { body: "some announcement text" };
    const heldBody = JSON.stringify(payload);
    const t0 = Date.now();
    const resPromise = POST(makePostRequest(heldBody, sign(heldBody)));
    const res = await resPromise;
    const elapsed = Date.now() - t0;
    expect(res.status).toBe(200);
    expect(elapsed).toBeLessThan(2000); // ack arrives while analysis is still pending
    expect(state.sendCalls).toHaveLength(0); // nothing sent yet

    release(); // let background processing finish
    await settle(200);
    expect(state.sendCalls).toHaveLength(1); // reply sent after ack
  });

  it("GET verification returns the challenge for the right token", async () => {
    const { GET } = await import("@/app/api/webhook/whatsapp/route");

    process.env.WHATSAPP_VERIFY_TOKEN = "verify-me";
    const ok = new NextRequest(
      "http://localhost:3000/api/webhook/whatsapp?hub.mode=subscribe&hub.verify_token=verify-me&hub.challenge=CHALLENGE123",
    );
    const okRes = await GET(ok);
    expect(okRes.status).toBe(200);
    expect(await okRes.text()).toBe("CHALLENGE123");

    const bad = new NextRequest(
      "http://localhost:3000/api/webhook/whatsapp?hub.mode=subscribe&hub.verify_token=wrong&hub.challenge=CHALLENGE123",
    );
    expect((await GET(bad)).status).toBe(403);
  });
});
