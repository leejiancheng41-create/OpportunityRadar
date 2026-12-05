import { after } from "next/server";
import { NextRequest, NextResponse } from "next/server";

import { analyzePoster } from "@/lib/analyze-poster";
import { getSupabaseAdminClient } from "@/lib/supabase";
import {
  downloadTelegramFile,
  formatTelegramReply,
  sendTelegramText,
  verifyTelegramSecretToken,
} from "@/lib/telegram";
import type { Database } from "@/types/database";

export const runtime = "nodejs";
export const maxDuration = 60;

type UserRow = Database["public"]["Tables"]["users"]["Row"];

interface TelegramUpdate {
  update_id: number;
  message?: {
    message_id: number;
    chat: { id: number };
    from?: { id: number; first_name?: string };
    date: number;
    text?: string;
    caption?: string;
    photo?: Array<{ file_id: string; file_size?: number }>;
    document?: { file_id: string; mime_type?: string };
  };
}

/**
 * POST /api/webhook/telegram — incoming message ingestion (spec 4.5 adapted):
 * secret-token verify → fast 200 ack (Telegram retries slow webhooks) →
 * idempotency guard → auto-user → text commands or poster ingestion →
 * instant Telegram reply, all in `after()`.
 */
export async function POST(request: NextRequest) {
  const botToken = process.env.TELEGRAM_BOT_TOKEN;
  const secretToken = process.env.TELEGRAM_WEBHOOK_SECRET;
  if (!botToken || !secretToken) {
    console.error("[tg-webhook] missing Telegram env vars");
    return NextResponse.json({ error: "Not configured" }, { status: 500 });
  }
  if (!verifyTelegramSecretToken(request.headers.get("x-telegram-bot-api-secret-token"), secretToken)) {
    return NextResponse.json({ error: "Invalid secret token" }, { status: 401 });
  }

  const rawBody = await request.text();
  let update: TelegramUpdate;
  try {
    update = JSON.parse(rawBody) as TelegramUpdate;
  } catch {
    return NextResponse.json({ error: "Invalid JSON" }, { status: 400 });
  }

  const message = update.message;
  if (!message?.chat?.id || (!message.text && !message.photo && !message.document)) {
    // Edited messages, channel posts, callbacks — nothing to ingest.
    return NextResponse.json({ ok: true });
  }

  // Telegram drops webhook deliveries that respond slowly; media download +
  // Gemini analysis takes 10s+. Acknowledge immediately and run ingestion
  // after the response has been flushed.
  after(async () => {
    try {
      await handleMessage(message, botToken);
    } catch (error) {
      console.error(
        "[tg-webhook] message handling failed:",
        error instanceof Error ? error.message : error,
      );
      // The user must never be left in silence — tell them to resend.
      try {
        await sendTelegramText(
          message.chat.id,
          "😔 Sorry, I couldn't process that message — please try again in a moment. If it keeps failing, type help.",
          botToken,
        );
      } catch (sendError) {
        console.error(
          "[tg-webhook] fallback reply failed:",
          sendError instanceof Error ? sendError.message : sendError,
        );
      }
    }
  });
  return NextResponse.json({ ok: true });
}

async function handleMessage(
  message: NonNullable<TelegramUpdate["message"]>,
  botToken: string,
): Promise<void> {
  const supabase = getSupabaseAdminClient();
  const chatId = message.chat.id;

  // Idempotency guard: Telegram retries failed webhook deliveries — never
  // double-process an update.
  const { error: insertError } = await supabase
    .schema("public")
    .from("processed_whatsapp_messages")
    .insert({ wamid: `tg:${updateKey(message)}`, sender_phone: `tg:${chatId}` });
  if (insertError) {
    // 23505 unique violation means we already processed this message.
    return;
  }

  const user = await getOrCreateTelegramUser(supabase, chatId, message.from);
  const appUrl = process.env.NEXT_PUBLIC_APP_URL ?? "http://localhost:3000";
  const dashboardUrl = `${appUrl.replace(/\/$/, "")}/u/${user.dashboard_token}`;

  // Text commands: reply immediately, no poster analysis.
  const textBody = message.text?.trim().toLowerCase();
  if (message.text && textBody) {
    if (textBody === "/start" || textBody === "start") {
      await sendTelegramText(
        chatId,
        "👋 Send me a campus poster (image) or forward one with a caption, and I'll extract the details, check class clashes, and find the QR link.\n\nCommands:\n• /dashboard — your triage dashboard link\n• /timetable — set up your class timetable\n• /help — this guide",
        botToken,
      );
      return;
    }
    if (textBody === "/dashboard" || textBody === "dashboard") {
      await sendTelegramText(
        chatId,
        `🌐 Your dashboard: ${dashboardUrl}\n\nSave/Pass triage, edit deadlines, and 1-tap copy chips live there.`,
        botToken,
      );
      return;
    }
    if (textBody === "/timetable" || textBody === "timetable") {
      await sendTelegramText(
        chatId,
        `🗓️ Set up your class timetable here: ${dashboardUrl}\n\nUpload a timetable screenshot (Timetable tab) so I can check posters against your classes.`,
        botToken,
      );
      return;
    }
    if (textBody === "/help" || textBody === "help") {
      await sendTelegramText(
        chatId,
        "👋 Send me a campus poster (image) or forward one with a caption, and I'll extract the details, check class clashes, and find the QR link.\n\nCommands:\n• /dashboard — your triage dashboard link\n• /timetable — set up your class timetable\n• /help — this guide",
        botToken,
      );
      return;
    }
    // Other text: fall through to text-announcement ingestion below.
  }

  // Image ingestion: pick the largest photo size, download → analyzePoster → reply.
  if (message.photo?.length) {
    const largest = message.photo[message.photo.length - 1];
    const { buffer, mimeType } = await downloadFileSafely(largest.file_id, botToken);
    const result = await analyzePoster({
      imageBuffer: buffer,
      mimeType: mimeType ?? "image/jpeg",
      caption: message.caption ?? null,
      dashboardToken: user.dashboard_token,
      source: "telegram",
    });
    await sendTelegramText(
      chatId,
      formatTelegramReply(result.poster, dashboardUrl),
      botToken,
      { parseMode: "MarkdownV2" },
    );
    return;
  }

  // Forwarded image files arrive as documents — ingest image documents only.
  if (message.document?.mime_type?.startsWith("image/")) {
    const { buffer, mimeType } = await downloadFileSafely(message.document.file_id, botToken);
    const result = await analyzePoster({
      imageBuffer: buffer,
      mimeType: mimeType ?? message.document.mime_type,
      caption: message.caption ?? null,
      dashboardToken: user.dashboard_token,
      source: "telegram",
    });
    await sendTelegramText(
      chatId,
      formatTelegramReply(result.poster, dashboardUrl),
      botToken,
      { parseMode: "MarkdownV2" },
    );
    return;
  }

  // Text ingestion: forward a text announcement, run it through the pipeline.
  if (message.text) {
    const result = await analyzePoster({
      imageBuffer: emptyPng(),
      mimeType: "image/png",
      caption: message.text,
      dashboardToken: user.dashboard_token,
      source: "telegram",
    });
    await sendTelegramText(
      chatId,
      formatTelegramReply(result.poster, dashboardUrl),
      botToken,
      { parseMode: "MarkdownV2" },
    );
  }
}

/** Stable key for a Telegram update (update_id is absent on message itself). */
function updateKey(message: NonNullable<TelegramUpdate["message"]>): string {
  return `${message.chat.id}:${message.message_id}`;
}

/** Look up the sender by telegram chat id, auto-creating a zero-password user. */
async function getOrCreateTelegramUser(
  supabase: ReturnType<typeof getSupabaseAdminClient>,
  chatId: number,
  from: { id: number; first_name?: string } | undefined,
): Promise<UserRow> {
  const tag = `tg:${chatId}`;
  const { data: existing } = await supabase
    .schema("public")
    .from("users")
    .select("*")
    .eq("telegram_chat_id", tag)
    .maybeSingle();
  if (existing) return existing as UserRow;

  const { data: created, error } = await supabase
    .schema("public")
    .from("users")
    .insert({ telegram_chat_id: tag, full_name: from?.first_name ?? null })
    .select()
    .single();
  if (error || !created) throw new Error(`User auto-create failed: ${error?.message}`);
  return created as UserRow;
}

async function downloadFileSafely(fileId: string, botToken: string) {
  return downloadTelegramFile(fileId, botToken);
}

/** 1×1 transparent PNG so text-only ingestion skips QR decode cleanly. */
function emptyPng(): Buffer {
  return Buffer.from(
    "89504e470d0a1a0a0000000d49484452000000010000000108060000001f15c4890000000d49444154789c626001000000ffff03000006000557bfabd40000000049454e44ae426082",
    "hex",
  );
}
