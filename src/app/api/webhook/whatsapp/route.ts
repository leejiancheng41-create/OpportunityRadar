import { after } from "next/server";
import { NextRequest, NextResponse } from "next/server";

import { analyzePoster } from "@/lib/analyze-poster";
import { getSupabaseAdminClient } from "@/lib/supabase";
import type { Database } from "@/types/database";
import {
  downloadWhatsAppMedia,
  formatWhatsAppReply,
  sendWhatsAppText,
  verifyWebhookSignature,
} from "@/lib/whatsapp";

export const runtime = "nodejs";
export const maxDuration = 60;

type UserRow = Database["public"]["Tables"]["users"]["Row"];

interface WhatsAppMessagePayload {
  from: string;
  id: string;
  timestamp: string;
  text?: { body?: string };
  image?: { id?: string; mime_type?: string; caption?: string };
}

interface WhatsAppValuePayload {
  messages?: WhatsAppMessagePayload[];
  statuses?: unknown[];
}

/**
 * GET /api/webhook/whatsapp — Meta webhook verification challenge (spec 4.5).
 */
export async function GET(request: NextRequest) {
  const params = request.nextUrl.searchParams;
  const mode = params.get("hub.mode");
  const token = params.get("hub.verify_token");
  const challenge = params.get("hub.challenge");

  if (
    mode === "subscribe" &&
    token &&
    challenge &&
    token === process.env.WHATSAPP_VERIFY_TOKEN
  ) {
    return new NextResponse(challenge, {
      status: 200,
      headers: { "Content-Type": "text/plain" },
    });
  }
  return NextResponse.json({ error: "Forbidden" }, { status: 403 });
}

/**
 * POST /api/webhook/whatsapp — incoming message ingestion (spec 4.5):
 * signature verify → idempotency guard → auto-user → text commands or
 * poster ingestion → instant WhatsApp reply. Always returns 200 so Meta
 * does not retry endlessly on processing errors.
 */
export async function POST(request: NextRequest) {
  const rawBody = await request.text();
  const signature = request.headers.get("x-hub-signature-256");
  const appSecret = process.env.WHATSAPP_APP_SECRET;
  const accessToken = process.env.WHATSAPP_ACCESS_TOKEN;
  const phoneNumberId = process.env.WHATSAPP_PHONE_NUMBER_ID;

  if (!appSecret || !accessToken || !phoneNumberId) {
    console.error("[wa-webhook] missing WhatsApp env vars");
    return NextResponse.json({ error: "Not configured" }, { status: 500 });
  }
  if (!verifyWebhookSignature(rawBody, signature, appSecret)) {
    return NextResponse.json({ error: "Invalid signature" }, { status: 401 });
  }

  let payload: {
    entry?: Array<{ changes?: Array<{ value?: WhatsAppValuePayload }> }>;
  };
  try {
    payload = JSON.parse(rawBody);
  } catch {
    return NextResponse.json({ error: "Invalid JSON" }, { status: 400 });
  }

  const messages = payload.entry?.[0]?.changes?.[0]?.value?.messages;
  if (!messages?.length) {
    // Delivery receipts / status callbacks — nothing to ingest.
    return NextResponse.json({ ok: true });
  }

  // Meta drops webhook deliveries that respond slowly (sub-second expected);
  // media download + Gemini analysis takes 10s+. Acknowledge immediately and
  // run ingestion after the response has been flushed.
  for (const message of messages) {
    after(async () => {
      try {
        await handleMessages(message, { accessToken, phoneNumberId });
      } catch (error) {
        console.error(
          "[wa-webhook] message handling failed:",
          error instanceof Error ? error.message : error,
        );
        // The user must never be left in silence: with the route always
        // returning 200, Meta will not retry, so tell them to resend now.
        try {
          await sendWhatsAppText(
            message.from,
            "😔 Sorry, I couldn't process that message — please try again in a moment. If it keeps failing, type help.",
            accessToken,
            phoneNumberId,
          );
        } catch (sendError) {
          console.error(
            "[wa-webhook] fallback reply failed:",
            sendError instanceof Error ? sendError.message : sendError,
          );
        }
      }
    });
  }
  return NextResponse.json({ ok: true });
}

async function handleMessages(
  message: WhatsAppMessagePayload,
  creds: { accessToken: string; phoneNumberId: string },
): Promise<void> {
  const supabase = getSupabaseAdminClient();

  // Idempotency guard: Meta retries webhooks — never double-process a wamid.
  const { error: insertError } = await supabase
    .schema("public")
    .from("processed_whatsapp_messages")
    .insert({ wamid: message.id, sender_phone: message.from });
  if (insertError) {
    // 23505 unique violation means we already processed this message.
    return;
  }

  const user = await getOrCreateUserByPhone(supabase, message.from);
  const appUrl =
    process.env.NEXT_PUBLIC_APP_URL ?? "http://localhost:3000";
  const dashboardUrl = `${appUrl.replace(/\/$/, "")}/u/${user.dashboard_token}`;

  // Text commands: reply immediately, no poster analysis.
  const textBody = message.text?.body?.trim().toLowerCase();
  if (message.text && textBody) {
    if (textBody === "dashboard") {
      await sendWhatsAppText(
        message.from,
        `🌐 Your dashboard: ${dashboardUrl}\n\nSave/Pass triage, edit deadlines, and 1-tap copy chips live there.`,
        creds.accessToken,
        creds.phoneNumberId,
      );
      return;
    }
    if (textBody === "timetable") {
      await sendWhatsAppText(
        message.from,
        `🗓️ Set up your class timetable here: ${dashboardUrl}\n\nUpload a timetable screenshot (Timetable tab) so I can check posters against your classes.`,
        creds.accessToken,
        creds.phoneNumberId,
      );
      return;
    }
    if (textBody === "help") {
      await sendWhatsAppText(
        message.from,
        "👋 Send me a campus poster (image) or forward one with a caption, and I'll extract the details, check class clashes, and find the QR link.\n\nCommands:\n• dashboard — your triage dashboard link\n• timetable — set up your class timetable\n• help — this guide",
        creds.accessToken,
        creds.phoneNumberId,
      );
      return;
    }
    // Other text: try ingestion as a text announcement below.
  }

  // Image ingestion: download media → analyzePoster → reply.
  if (message.image?.id) {
    const { buffer, mimeType } = await downloadWhatsAppMedia(
      message.image.id,
      creds.accessToken,
    );
    const result = await analyzePoster({
      imageBuffer: buffer,
      mimeType: mimeType ?? message.image.mime_type ?? "image/jpeg",
      caption: message.image.caption ?? null,
      dashboardToken: user.dashboard_token,
      source: "whatsapp",
    });
    await sendWhatsAppText(
      message.from,
      formatWhatsAppReply(result.poster, dashboardUrl),
      creds.accessToken,
      creds.phoneNumberId,
    );
    return;
  }

  // Text ingestion: forward a text announcement, run it through the pipeline.
  if (message.text?.body) {
    const result = await analyzePoster({
      imageBuffer: emptyPng(),
      mimeType: "image/png",
      caption: message.text.body,
      dashboardToken: user.dashboard_token,
      source: "whatsapp",
    });
    await sendWhatsAppText(
      message.from,
      formatWhatsAppReply(result.poster, dashboardUrl),
      creds.accessToken,
      creds.phoneNumberId,
    );
  }
}

/** Look up the sender by E.164 phone, auto-creating a zero-password user. */
async function getOrCreateUserByPhone(
  supabase: ReturnType<typeof getSupabaseAdminClient>,
  phone: string,
): Promise<UserRow> {
  const { data: existing } = await supabase
    .schema("public")
    .from("users")
    .select("*")
    .eq("whatsapp_phone", phone)
    .maybeSingle();
  if (existing) return existing as UserRow;

  const { data: created, error } = await supabase
    .schema("public")
    .from("users")
    .insert({ whatsapp_phone: phone })
    .select()
    .single();
  if (error || !created) throw new Error(`User auto-create failed: ${error?.message}`);
  return created as UserRow;
}

/** 1×1 transparent PNG so text-only ingestion skips QR decode cleanly. */
function emptyPng(): Buffer {
  return Buffer.from(
    "89504e470d0a1a0a0000000d49484452000000010000000108060000001f15c4890000000d49444154789c626001000000ffff03000006000557bfabd40000000049454e44ae426082",
    "hex",
  );
}
