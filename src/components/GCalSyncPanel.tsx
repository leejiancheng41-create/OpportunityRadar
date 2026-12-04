"use client";

import { CalendarCheck, Link2, RefreshCw } from "lucide-react";
import { useState } from "react";

import type { TimetableSlotRow } from "@/types/database";

interface SyncPreview {
  course_code: string;
  course_name: string | null;
  day_of_week: number;
  start_time: string;
  end_time: string;
  venue: string | null;
}

const DAY_NAMES = ["", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat", "Sun"];

/**
 * Google Calendar connection + timetable import block (spec 4.6, Tab 2).
 * Connect → consent redirect; connected → "Sync timetable from Google
 * Calendar" with a preview/confirm flow before replacing slots.
 */
export function GCalSyncPanel({
  token,
  connected,
  onSlotsImported,
}: {
  token: string;
  connected: boolean;
  onSlotsImported: (slots: TimetableSlotRow[]) => void;
}) {
  const [preview, setPreview] = useState<SyncPreview[] | null>(null);
  const [syncing, setSyncing] = useState(false);
  const [message, setMessage] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  async function importFromGcal() {
    setSyncing(true);
    setError(null);
    setMessage(null);
    try {
      const response = await fetch("/api/calendar/sync-timetable", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ token }),
      });
      const data = (await response.json()) as { slots?: SyncPreview[]; error?: string };
      if (!response.ok || !data.slots) {
        throw new Error(data.error ?? "Timetable sync failed.");
      }
      if (data.slots.length === 0) {
        setMessage(
          "No recurring class events found in your calendar. Make sure classes are weekly events with the course code in the title (e.g. WIA2007).",
        );
        setPreview(null);
        return;
      }
      setPreview(data.slots);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Timetable sync failed.");
    } finally {
      setSyncing(false);
    }
  }

  async function confirmImport() {
    if (!preview) return;
    setSyncing(true);
    setError(null);
    try {
      const response = await fetch(`/api/timetable/${token}`, {
        method: "PUT",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          slots: preview.map((slot) => ({
            course_code: slot.course_code,
            course_name: slot.course_name,
            day_of_week: slot.day_of_week,
            start_time: slot.start_time.slice(0, 5),
            end_time: slot.end_time.slice(0, 5),
            venue: slot.venue,
          })),
        }),
      });
      const data = (await response.json()) as { slots?: TimetableSlotRow[]; error?: string };
      if (!response.ok || !data.slots) {
        throw new Error(data.error ?? "Failed to save imported timetable.");
      }
      onSlotsImported(data.slots);
      setMessage(`Imported ${data.slots.length} class slot${data.slots.length === 1 ? "" : "s"} from Google Calendar.`);
      setPreview(null);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Failed to save imported timetable.");
    } finally {
      setSyncing(false);
    }
  }

  if (!connected) {
    return (
      <a
        href={`/api/auth/google/start?token=${encodeURIComponent(token)}`}
        className="flex min-h-[56px] w-full cursor-pointer items-center justify-center gap-2 rounded-2xl border border-border-token bg-card text-sm font-semibold text-foreground transition-colors duration-fast hover:bg-primary-soft active:bg-primary-soft"
      >
        <Link2 className="h-5 w-5 text-primary" aria-hidden />
        Connect Google Calendar
      </a>
    );
  }

  return (
    <div className="space-y-3">
      {!preview && (
        <button
          type="button"
          onClick={() => void importFromGcal()}
          disabled={syncing}
          className="flex min-h-[56px] w-full cursor-pointer items-center justify-center gap-2 rounded-2xl border border-border-token bg-card text-sm font-semibold text-foreground transition-colors duration-fast hover:bg-primary-soft active:bg-primary-soft disabled:cursor-not-allowed disabled:opacity-60"
        >
          <RefreshCw
            className={`h-5 w-5 text-primary ${syncing ? "animate-spin" : ""}`}
            aria-hidden
          />
          {syncing ? "Reading your calendar…" : "Sync timetable from Google Calendar"}
        </button>
      )}

      {preview && (
        <div className="rounded-2xl border border-border-token bg-card p-4">
          <h3 className="text-sm font-bold text-foreground">
            Replace your timetable with these {preview.length} class slot
            {preview.length === 1 ? "" : "s"}?
          </h3>
          <ul className="mt-3 space-y-2">
            {preview.map((slot, index) => (
              <li
                key={`${slot.course_code}-${slot.day_of_week}-${slot.start_time}-${index}`}
                className="flex items-center gap-3 rounded-xl bg-primary-soft/60 p-2"
              >
                <span className="flex h-9 w-11 shrink-0 items-center justify-center rounded-lg bg-primary-soft text-xs font-bold text-teal-900">
                  {DAY_NAMES[slot.day_of_week]}
                </span>
                <div className="min-w-0">
                  <p className="truncate text-sm font-bold text-foreground">
                    {slot.course_code}
                    {slot.course_name ? (
                      <span className="ml-1 font-normal text-muted-foreground">
                        {slot.course_name}
                      </span>
                    ) : null}
                  </p>
                  <p className="text-xs text-muted-foreground">
                    {slot.start_time.slice(0, 5)}–{slot.end_time.slice(0, 5)}
                    {slot.venue ? ` · ${slot.venue}` : ""}
                  </p>
                </div>
              </li>
            ))}
          </ul>
          <div className="mt-4 grid grid-cols-2 gap-2">
            <button
              type="button"
              onClick={() => setPreview(null)}
              className="min-h-[44px] cursor-pointer rounded-xl border border-border-token bg-card text-sm font-semibold text-muted-foreground transition-colors duration-fast hover:bg-muted"
            >
              Cancel
            </button>
            <button
              type="button"
              onClick={() => void confirmImport()}
              disabled={syncing}
              className="min-h-[44px] cursor-pointer rounded-xl bg-primary text-sm font-bold text-primary-foreground transition-colors duration-fast hover:bg-secondary disabled:cursor-not-allowed disabled:opacity-50"
            >
              {syncing ? "Saving…" : "Confirm Replace"}
            </button>
          </div>
        </div>
      )}

      <a
        href={`/api/auth/google/disconnect-confirm?token=${encodeURIComponent(token)}`}
        onClick={(e) => {
          e.preventDefault();
          void disconnect();
        }}
        className="block cursor-pointer text-center text-xs font-semibold text-muted-foreground underline underline-offset-2 hover:text-foreground"
      >
        Disconnect Google Calendar
      </a>

      {message && (
        <p
          role="status"
          className="flex items-start gap-2 rounded-xl bg-primary-soft p-3 text-sm text-teal-900"
        >
          <CalendarCheck className="mt-0.5 h-4 w-4 shrink-0" aria-hidden />
          {message}
        </p>
      )}
      {error && (
        <p
          role="alert"
          className="flex items-start justify-between gap-2 rounded-xl bg-red-50 p-3 text-sm text-destructive"
        >
          <span>{error}</span>
          <button
            type="button"
            onClick={() => setError(null)}
            aria-label="Dismiss error"
            className="shrink-0 cursor-pointer font-bold"
          >
            ×
          </button>
        </p>
      )}
    </div>
  );

  async function disconnect() {
    setError(null);
    try {
      const response = await fetch("/api/auth/google/disconnect", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ token }),
      });
      if (!response.ok) {
        const data = (await response.json()) as { error?: string };
        throw new Error(data.error ?? "Disconnect failed.");
      }
      window.location.reload();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Disconnect failed.");
    }
  }
}
