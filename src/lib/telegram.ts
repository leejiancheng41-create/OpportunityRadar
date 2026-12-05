import { DateTime } from "luxon";

import { buildGoogleCalendarUrl } from "@/lib/calendar";
import { countdownTo, formatMyDateTime } from "@/lib/format";

const TELEGRAM_API = "https://api.telegram.org";

/**
 * Telegram sends a constant `X-Telegram-Bot-Api-Secret-Token` header on every
 * webhook update once configured — a single comparison against our env value.
 */
export function verifyTelegramSecretToken(
  provided: string | null,
  expected: string,
): boolean {
  return Boolean(provided) && provided === expected;
}

/** Download a Telegram file (photo/document) via getFile + the file path. */
export async function downloadTelegramFile(
  fileId: string,
  botToken: string,
): Promise<{ buffer: Buffer; mimeType: string | null }> {
  const metaRes = await fetch(
    `${TELEGRAM_API}/bot${botToken}/getFile?file_id=${encodeURIComponent(fileId)}`,
  );
  if (!metaRes.ok) {
    throw new Error(
      `Telegram getFile failed: ${metaRes.status} ${await metaRes.text()}`,
    );
  }
  const meta = (await metaRes.json()) as {
    ok?: boolean;
    result?: { file_path?: string };
  };
  const filePath = meta.result?.file_path;
  if (!filePath) throw new Error("Telegram getFile response missing file_path");

  const binaryRes = await fetch(`${TELEGRAM_API}/file/bot${botToken}/${filePath}`);
  if (!binaryRes.ok) {
    throw new Error(`Telegram file fetch failed: ${binaryRes.status}`);
  }
  const buffer = Buffer.from(await binaryRes.arrayBuffer());
  // Telegram serves file bytes as a generic stream (`application/octet-stream`)
  // with no usable extension — Gemini rejects that. Sniff the actual format
  // from magic bytes instead of trusting the header.
  const mimeType = sniffImageMimeType(buffer) ?? binaryRes.headers.get("content-type");
  return { buffer, mimeType };
}

/** Detect common image formats from magic bytes; null when unrecognized. */
export function sniffImageMimeType(buffer: Buffer): string | null {
  if (buffer.length >= 8) {
    // PNG: 89 50 4E 47 0D 0A 1A 0A
    if (
      buffer[0] === 0x89 && buffer[1] === 0x50 && buffer[2] === 0x4e &&
      buffer[3] === 0x47 && buffer[4] === 0x0d && buffer[5] === 0x0a &&
      buffer[6] === 0x1a && buffer[7] === 0x0a
    ) return "image/png";
    // GIF87a / GIF89a
    if (buffer.subarray(0, 3).toString("ascii") === "GIF") return "image/gif";
    // JPEG: FF D8 FF
    if (buffer[0] === 0xff && buffer[1] === 0xd8 && buffer[2] === 0xff) return "image/jpeg";
  }
  if (buffer.length >= 12) {
    // WebP: "RIFF" ... "WEBP"
    if (
      buffer.subarray(0, 4).toString("ascii") === "RIFF" &&
      buffer.subarray(8, 12).toString("ascii") === "WEBP"
    ) return "image/webp";
  }
  return null;
}

/**
 * Send a text message via sendMessage. `parseMode: "MarkdownV2"` requires the
 * text to be escaped with escapeTelegramMarkdownV2 (the poster card does);
 * command replies and fallbacks use plain text.
 */
export async function sendTelegramText(
  chatId: number,
  text: string,
  botToken: string,
  options?: { parseMode?: "MarkdownV2" | "HTML" | "plain" },
): Promise<void> {
  const body: Record<string, unknown> = {
    chat_id: chatId,
    text,
    disable_web_page_preview: true,
  };
  const parseMode = options?.parseMode ?? "plain";
  if (parseMode !== "plain") body.parse_mode = parseMode;
  const res = await fetch(`${TELEGRAM_API}/bot${botToken}/sendMessage`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(body),
  });
  if (!res.ok) {
    throw new Error(`Telegram send failed: ${res.status} ${await res.text()}`);
  }
}

const DASH = "─────────────────";

/** Escape characters with special meaning in Telegram MarkdownV2. */
export function escapeTelegramMarkdownV2(text: string): string {
  return text.replace(/[_*[\]()~`>#+\-=|{}.!\\]/g, "\\$&");
}

/**
 * Crisp, scannable Telegram reply (spec 4.5 template adapted). Never throws —
 * missing fields degrade to "Not stated" lines.
 */
export function formatTelegramReply(
  poster: {
    title: string;
    event_start?: string | null;
    registration_deadline?: string | null;
    primary_action_url?: string | null;
    clash_status?: string | null;
    clash_details?: Array<{ course_code: string; start_time: string; end_time: string }> | null;
  },
  dashboardUrl: string,
  nowIso?: string,
): string {
  const esc = escapeTelegramMarkdownV2;
  const lines: string[] = [];
  lines.push(`📌 *${esc(poster.title)}*`);
  lines.push(`🗓️ Event: ${esc(formatMyDateTime(poster.event_start))}`);
  lines.push(clashLine(poster));
  lines.push(`⏰ Closes: ${deadlineLine(poster.registration_deadline, nowIso)}`);
  const url = poster.primary_action_url ?? "No QR/link found on poster";
  lines.push(`🔗 Register: ${/https?:\/\//.test(url) ? url : esc(url)}`);
  const gcalUrl = buildGoogleCalendarUrl(
    poster as unknown as Parameters<typeof buildGoogleCalendarUrl>[0],
  );
  if (gcalUrl) lines.push(`📅 Set Alert: ${gcalUrl}`);
  lines.push(DASH);
  lines.push(`🌐 Dashboard: ${dashboardUrl}`);
  return lines.join("\n");
}

function clashLine(poster: {
  clash_status?: string | null;
  clash_details?: Array<{ course_code: string; start_time: string; end_time: string }> | null;
}): string {
  if (poster.clash_status === "clash" && poster.clash_details?.length) {
    const first = poster.clash_details[0];
    return `⚠️ Clashes with ${escapeTelegramMarkdownV2(
      `${first.course_code} (${first.start_time.slice(0, 5)}–${first.end_time.slice(0, 5)})`,
    )}`;
  }
  if (poster.clash_status === "free") return "✅ Free — no class clash!";
  return "ℹ️ Upload your timetable to check clashes";
}

function deadlineLine(
  deadlineIso: string | null | undefined,
  nowIso?: string,
): string {
  if (!deadlineIso) return "Not stated";
  const formatted = formatMyDateTime(deadlineIso);
  if (formatted === "Not stated") return "Not stated";
  const now = nowIso
    ? DateTime.fromISO(nowIso, { setZone: true })
    : DateTime.now();
  const countdown = countdownTo(deadlineIso, now);
  if (countdown.label === "No deadline stated") return "Not stated";
  return escapeTelegramMarkdownV2(`${formatted} (${countdown.label})`);
}
