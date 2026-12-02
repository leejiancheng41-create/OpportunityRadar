"use client";

import { X } from "lucide-react";
import { useEffect, useState } from "react";

/**
 * Inline Edit Date / Deadline modal (spec M3): fixes chat follow-ups like
 * "deadline extended to Friday!". Bottom-sheet on mobile (thumb reach),
 * centered on larger screens. Escape closes; backdrop tap closes.
 */
export interface DateOverrides {
  event_start: string | null;
  event_end: string | null;
  registration_deadline: string | null;
}

function isoToLocalInput(iso: string | null): string {
  if (!iso) return "";
  const dt = new Date(iso);
  if (Number.isNaN(dt.getTime())) return "";
  const pad = (n: number) => String(n).padStart(2, "0");
  return `${dt.getFullYear()}-${pad(dt.getMonth() + 1)}-${pad(dt.getDate())}T${pad(dt.getHours())}:${pad(dt.getMinutes())}`;
}

function localInputToIso(value: string): string | null {
  if (!value) return null;
  const dt = new Date(value);
  if (Number.isNaN(dt.getTime())) return null;
  return dt.toISOString();
}

export function EditDateModal({
  initial,
  saving,
  onSave,
  onClose,
}: {
  initial: DateOverrides;
  saving: boolean;
  onSave: (overrides: DateOverrides) => void;
  onClose: () => void;
}) {
  const [eventStart, setEventStart] = useState(() => isoToLocalInput(initial.event_start));
  const [eventEnd, setEventEnd] = useState(() => isoToLocalInput(initial.event_end));
  const [deadline, setDeadline] = useState(() =>
    isoToLocalInput(initial.registration_deadline),
  );

  useEffect(() => {
    function onKey(e: KeyboardEvent) {
      if (e.key === "Escape") onClose();
    }
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [onClose]);

  return (
    <div
      className="fixed inset-0 z-50 flex items-end justify-center bg-black/50 p-0 sm:items-center sm:p-4"
      role="dialog"
      aria-modal="true"
      aria-label="Edit dates"
      onClick={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
    >
      <div className="max-h-[90dvh] w-full max-w-md animate-fade-in overflow-y-auto rounded-t-3xl bg-card p-5 sm:rounded-3xl">
        <div className="mx-auto mb-4 h-1 w-10 rounded-full bg-muted sm:hidden" aria-hidden />

        <div className="flex items-center justify-between">
          <h2 className="text-base font-bold text-foreground">Edit Date / Deadline</h2>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close"
            className="flex h-9 w-9 cursor-pointer items-center justify-center rounded-full text-muted-foreground transition-colors duration-fast hover:bg-muted active:bg-muted"
          >
            <X className="h-5 w-5" aria-hidden />
          </button>
        </div>
        <p className="mt-1 text-xs text-muted-foreground">
          Fixing a date recalculates the class clash check automatically.
        </p>

        <label className="mt-4 block text-sm font-semibold text-foreground">
          Registration deadline
        </label>
        <input
          type="datetime-local"
          value={deadline}
          onChange={(e) => setDeadline(e.target.value)}
          className="mt-1 w-full rounded-xl border border-border-token bg-card px-3 py-2.5 text-sm text-foreground"
        />

        <label className="mt-3 block text-sm font-semibold text-foreground">
          Event start
        </label>
        <input
          type="datetime-local"
          value={eventStart}
          onChange={(e) => setEventStart(e.target.value)}
          className="mt-1 w-full rounded-xl border border-border-token bg-card px-3 py-2.5 text-sm text-foreground"
        />

        <label className="mt-3 block text-sm font-semibold text-foreground">
          Event end
        </label>
        <input
          type="datetime-local"
          value={eventEnd}
          onChange={(e) => setEventEnd(e.target.value)}
          className="mt-1 w-full rounded-xl border border-border-token bg-card px-3 py-2.5 text-sm text-foreground"
        />

        <div className="mt-6 flex gap-2 pb-2">
          <button
            type="button"
            onClick={onClose}
            className="min-h-[44px] flex-1 cursor-pointer rounded-xl border border-border-token bg-card px-4 text-sm font-semibold text-foreground transition-colors duration-fast hover:bg-muted active:bg-muted"
          >
            Cancel
          </button>
          <button
            type="button"
            onClick={() =>
              onSave({
                event_start: localInputToIso(eventStart),
                event_end: localInputToIso(eventEnd),
                registration_deadline: localInputToIso(deadline),
              })
            }
            disabled={saving}
            className="min-h-[44px] flex-1 cursor-pointer rounded-xl bg-primary px-4 text-sm font-bold text-primary-foreground transition-colors duration-fast hover:bg-secondary active:bg-secondary disabled:cursor-not-allowed disabled:opacity-50"
          >
            {saving ? "Saving…" : "Save"}
          </button>
        </div>
      </div>
    </div>
  );
}
