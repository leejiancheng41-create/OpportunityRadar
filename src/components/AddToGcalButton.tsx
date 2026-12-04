"use client";

import { CalendarPlus } from "lucide-react";
import { useState } from "react";

import { checkClashAgainstBusy, type ExtendedConflict } from "@/lib/clash";
import type { PosterRow, TimetableSlotRow } from "@/types/database";

/**
 * Per-card "Add to Calendar" (spec 4.6): when the user's GCal is connected,
 * check the event against weekly slots + live busy intervals. No clash →
 * insert directly; clash → "⚠️ Clashes — Continue anyway?" popup first.
 * Without a GCal connection this renders nothing (the plain gcal-template
 * link in the card already covers logged-out users).
 */
export function AddToGcalButton({
  token,
  poster,
  slots,
}: {
  token: string;
  poster: PosterRow;
  slots: TimetableSlotRow[];
}) {
  const [conflicts, setConflicts] = useState<ExtendedConflict[] | null>(null);
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  const targetDate = poster.event_start ?? poster.registration_deadline;
  if (!targetDate) return null;

  async function addEvent(force: boolean) {
    setBusy(true);
    setError(null);
    setConflicts(null);
    try {
      if (!force) {
        // Live busy/free check merged with weekly slots (spec 4.6).
        const busyResponse = await fetch("/api/calendar/busy", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            token,
            start: poster.event_start ?? poster.registration_deadline,
            end: poster.event_end,
          }),
        });
        const busyData = (await busyResponse.json()) as {
          busy?: { start: string; end: string; title: string }[];
          error?: string;
        };
        if (!busyResponse.ok) {
          throw new Error(busyData.error ?? "Calendar check failed.");
        }
        const result = checkClashAgainstBusy(
          poster.event_start ?? poster.registration_deadline,
          poster.event_end,
          slots,
          busyData.busy ?? [],
        );
        if (result.status === "clash") {
          setConflicts(result.conflicts);
          return;
        }
      }

      const response = await fetch("/api/calendar/add-event", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          token,
          title: poster.title,
          start: poster.event_start ?? poster.registration_deadline,
          end: poster.event_end,
          description: poster.summary,
          location: poster.venue,
        }),
      });
      const data = (await response.json()) as { error?: string };
      if (!response.ok) {
        throw new Error(data.error ?? "Could not add to Google Calendar.");
      }
      setMessage("Added to Google Calendar ✓");
    } catch (err) {
      setError(err instanceof Error ? err.message : "Could not add to Google Calendar.");
    } finally {
      setBusy(false);
    }
  }

  return (
    <>
      <button
        type="button"
        onClick={() => void addEvent(false)}
        disabled={busy}
        className="inline-flex min-h-[44px] flex-1 cursor-pointer items-center justify-center gap-1.5 rounded-xl bg-primary px-3 text-xs font-semibold text-primary-foreground transition-colors duration-fast hover:bg-secondary active:bg-secondary disabled:cursor-not-allowed disabled:opacity-50"
      >
        <CalendarPlus className="h-3.5 w-3.5" aria-hidden />
        {busy ? "Adding…" : "Add to Calendar"}
      </button>

      {conflicts && (
        <div
          role="alertdialog"
          aria-label="Confirm calendar clash"
          className="fixed inset-0 z-50 flex items-end justify-center bg-black/40 p-4 sm:items-center"
        >
          <div className="w-full max-w-md rounded-2xl bg-card p-4 shadow-lg">
            <p className="text-sm font-bold text-foreground">
              ⚠️ Clashes with{" "}
              {conflicts
                .map((c) =>
                  c.type === "slot"
                    ? `${c.course_code} (${DAY_LABEL[c.day_of_week]} ${c.start_time.slice(0, 5)})`
                    : c.title,
                )
                .join(", ")}{" "}
              — Continue anyway?
            </p>
            <div className="mt-4 grid grid-cols-2 gap-2">
              <button
                type="button"
                onClick={() => setConflicts(null)}
                className="min-h-[44px] cursor-pointer rounded-xl border border-border-token bg-card text-sm font-semibold text-muted-foreground transition-colors duration-fast hover:bg-muted"
              >
                Cancel
              </button>
              <button
                type="button"
                onClick={() => void addEvent(true)}
                disabled={busy}
                className="min-h-[44px] cursor-pointer rounded-xl bg-accent text-sm font-bold text-accent-foreground transition-colors duration-fast hover:bg-orange-600 disabled:cursor-not-allowed disabled:opacity-50"
              >
                {busy ? "Adding…" : "Continue"}
              </button>
            </div>
          </div>
        </div>
      )}

      {message && (
        <p role="status" className="w-full text-xs font-semibold text-teal-900">
          {message}
        </p>
      )}
      {error && (
        <p role="alert" className="w-full text-xs font-semibold text-destructive">
          {error}
        </p>
      )}
    </>
  );
}

const DAY_LABEL = ["", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat", "Sun"];
