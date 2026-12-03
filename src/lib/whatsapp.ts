import { createHmac, timingSafeEqual } from "node:crypto";

import { DateTime } from "luxon";

import { buildGoogleCalendarUrl } from "@/lib/calendar";
import { countdownTo, formatMyDateTime } from "@/lib/format";
import type { PosterRow } from "@/types/database";

const GRAPH_API_VERSION = "v21.0";

/**
 * Verify Meta's `X-Hub-Signature-256` header against the raw request body
 * (spec 4.5). HMAC-SHA256 with a timing-safe compare; returns false on any
 * malformed header.
 */
export function verifyWebhookSignature(
  rawBody: string,
  signatureHeader: string | null,
  appSecret: string,
): boolean {
  if (!signatureHeader?.startsWith("sha256=")) return false;
  const expected = createHmac("sha256", appSecret).update(rawBody).digest("hex");
  const provided = signatureHeader.slice("sha256=".length);
  if (provided.length !== expected.length) return false;
  try {
    return timingSafeEqual(Buffer.from(provided, "hex"), Buffer.from(expected, "hex"));
  } catch {
    return false;
  }
}

/**
 * 2-step Meta Graph API media fetch (spec 4.5): resolve the temporary
 * download URL for a media id, then fetch its binary with the bearer token.
 */
export async function downloadWhatsAppMedia(
  mediaId: string,
  accessToken: string,
): Promise<{ buffer: Buffer; mimeType: string | null }> {
  const metaRes = await fetch(
    `https://graph.facebook.com/${GRAPH_API_VERSION}/${mediaId}`,
    { headers: { Authorization: `Bearer ${accessToken}` } },
  );
  if (!metaRes.ok) {
    throw new Error(`Media metadata fetch failed: ${metaRes.status} ${await metaRes.text()}`);
  }
  const meta = (await metaRes.json()) as { url?: string; mime_type?: string };
  if (!meta.url) throw new Error("Media metadata response missing url");

  const binaryRes = await fetch(meta.url, {
    headers: { Authorization: `Bearer ${accessToken}` },
  });
  if (!binaryRes.ok) {
    throw new Error(`Media binary fetch failed: ${binaryRes.status}`);
  }
  const buffer = Buffer.from(await binaryRes.arrayBuffer());
  return { buffer, mimeType: meta.mime_type ?? null };
}

/**
 * Send a plain text WhatsApp message via the Cloud API
 * (`POST /{phoneNumberId}/messages`).
 */
export async function sendWhatsAppText(
  toPhone: string,
  bodyText: string,
  accessToken: string,
  phoneNumberId: string,
): Promise<void> {
  const res = await fetch(
    `https://graph.facebook.com/${GRAPH_API_VERSION}/${phoneNumberId}/messages`,
    {
      method: "POST",
      headers: {
        Authorization: `Bearer ${accessToken}`,
        "Content-Type": "application/json",
      },
      body: JSON.stringify({
        messaging_product: "whatsapp",
        to: toPhone,
        type: "text",
        text: { body: bodyText },
      }),
    },
  );
  if (!res.ok) {
    throw new Error(`WhatsApp send failed: ${res.status} ${await res.text()}`);
  }
}

const DASH = "─────────────────";

/**
 * Crisp, scannable mobile WhatsApp reply (spec 4.5 template). Never throws —
 * missing fields degrade to "Not stated" lines.
 */
export function formatWhatsAppReply(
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
  const lines: string[] = [];
  lines.push(`📌 *${poster.title}*`);
  lines.push(`🗓️ Event: ${formatMyDateTime(poster.event_start)}`);
  lines.push(clashLine(poster));
  lines.push(`⏰ Closes: ${deadlineLine(poster.registration_deadline, nowIso)}`);
  lines.push(
    `🔗 Register: ${poster.primary_action_url ?? "No QR/link found on poster"}`,
  );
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
    return `⚠️ Clashes with ${first.course_code} (${first.start_time.slice(0, 5)}–${first.end_time.slice(0, 5)})`;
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
  return `${formatted} (${countdown.label})`;
}
