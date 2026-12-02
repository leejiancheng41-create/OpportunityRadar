"use client";

import { X } from "lucide-react";
import { useEffect, useState } from "react";

/**
 * Inline Edit Date / Deadline modal (spec M3): fixes chat follow-ups like
 * "deadline extended to Friday!". Saves ISO strings with MY (+08:00) offset
 * via datetime-local inputs interpreted in Asia/Kuala_Lumpur.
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
  // Render in the user's local browser time for the datetime-local input.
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

  // Close on Escape for one-hand mobile/back-button-like behavior.
  useEffect(() => {
    function onKey(e: KeyboardEvent) {
      if (e.key === "Escape") onClose();
    }
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [onClose]);

  return (
    <div
      className="fixed inset-0 z-50 flex items-end justify-center bg-black/50 p-4 sm:items-center"
      role="dialog"
      aria-modal="true"
      aria-label="Edit dates"
      onClick={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
    >
      <div className="w-full max-w-md rounded-2xl bg-white p-5 shadow-xl">
        <div className="flex items-center justify-between">
          <h2 className="text-base font-bold">Edit Date / Deadline</h2>
          <button
            onClick={onClose}
            aria-label="Close"
            className="rounded-full p-1 text-slate-500 hover:bg-slate-100"
          >
            <X className="h-5 w-5" aria-hidden />
          </button>
        </div>
        <p className="mt-1 text-xs text-slate-500">
          Fixing a date recalculates the class clash check automatically.
        </p>

        <label className="mt-4 block text-sm font-medium text-slate-700">
          Registration deadline
        </label>
        <input
          type="datetime-local"
          value={deadline}
          onChange={(e) => setDeadline(e.target.value)}
          className="mt-1 w-full rounded-xl border border-slate-300 px-3 py-2 text-sm"
        />

        <label className="mt-3 block text-sm font-medium text-slate-700">
          Event start
        </label>
        <input
          type="datetime-local"
          value={eventStart}
          onChange={(e) => setEventStart(e.target.value)}
          className="mt-1 w-full rounded-xl border border-slate-300 px-3 py-2 text-sm"
        />

        <label className="mt-3 block text-sm font-medium text-slate-700">
          Event end
        </label>
        <input
          type="datetime-local"
          value={eventEnd}
          onChange={(e) => setEventEnd(e.target.value)}
          className="mt-1 w-full rounded-xl border border-slate-300 px-3 py-2 text-sm"
        />

        <div className="mt-5 flex gap-2">
          <button
            onClick={onClose}
            className="flex-1 rounded-xl border border-slate-300 px-4 py-2.5 text-sm font-semibold text-slate-700 active:bg-slate-100"
          >
            Cancel
          </button>
          <button
            onClick={() =>
              onSave({
                event_start: localInputToIso(eventStart),
                event_end: localInputToIso(eventEnd),
                registration_deadline: localInputToIso(deadline),
              })
            }
            disabled={saving}
            className="flex-1 rounded-xl bg-sky-600 px-4 py-2.5 text-sm font-bold text-white active:bg-sky-700 disabled:opacity-50"
          >
            {saving ? "Saving…" : "Save"}
          </button>
        </div>
      </div>
    </div>
  );
}
