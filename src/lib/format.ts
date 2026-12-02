import { DateTime } from "luxon";

const MY_TIMEZONE = "Asia/Kuala_Lumpur";

/** "Sat 12 Dec, 9:00 AM" in Asia/Kuala_Lumpur, or "Not stated". */
export function formatMyDateTime(iso: string | null | undefined): string {
  if (!iso) return "Not stated";
  const dt = DateTime.fromISO(iso, { setZone: true }).setZone(MY_TIMEZONE);
  if (!dt.isValid) return "Not stated";
  return dt.toFormat("ccc d LLL, h:mm a");
}

export interface CountdownResult {
  label: string;
  urgency: "none" | "soon" | "closed" | "unknown";
}

/** Countdown vs now; urgency drives the red/amber styling on cards. */
export function countdownTo(iso: string | null | undefined, now: DateTime): CountdownResult {
  if (!iso) return { label: "No deadline stated", urgency: "unknown" };
  const dt = DateTime.fromISO(iso, { setZone: true });
  if (!dt.isValid) return { label: "No deadline stated", urgency: "unknown" };

  const diffMs = dt.diff(now).milliseconds;
  if (diffMs <= 0) return { label: "Closed", urgency: "closed" };

  const days = Math.floor(diffMs / 86_400_000);
  const hours = Math.floor((diffMs % 86_400_000) / 3_600_000);
  const minutes = Math.floor((diffMs % 3_600_000) / 60_000);

  if (days >= 1) {
    return { label: `${days}d ${hours}h left`, urgency: days <= 2 ? "soon" : "none" };
  }
  if (hours >= 1) return { label: `${hours}h ${minutes}m left`, urgency: "soon" };
  return { label: `${minutes}m left`, urgency: "soon" };
}
