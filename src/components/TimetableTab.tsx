"use client";

import { UploadCloud } from "lucide-react";
import { useCallback, useEffect, useRef, useState } from "react";

import { GCalSyncPanel } from "@/components/GCalSyncPanel";
import { MonthCalendar } from "@/components/MonthCalendar";
import { WeeklyTimetableGrid } from "@/components/WeeklyTimetableGrid";
import type { PosterRow, TimetableSlotRow } from "@/types/database";

const DAY_NAMES = ["", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat", "Sun"];

const NEW_SLOT_TEMPLATE = {
  course_code: "",
  course_name: "",
  day_of_week: 1,
  start_time: "09:00",
  end_time: "11:00",
  venue: "",
};

interface NewSlot {
  course_code: string;
  course_name: string;
  day_of_week: number;
  start_time: string;
  end_time: string;
  venue: string;
}

/**
 * Tab 2 — Timetable (spec M3): upload a timetable screenshot → review
 * extracted blocks → manual add/delete slot tweaks → save (replaces all).
 * Flat cards, 44px targets, persistent inline errors.
 */
export function TimetableTab({
  token,
  connected = false,
  slots: initialSlots,
  posters,
  onSlotsSaved,
}: {
  token: string;
  connected?: boolean;
  slots: TimetableSlotRow[];
  posters: PosterRow[];
  onSlotsSaved: (slots: TimetableSlotRow[]) => void;
}) {
  const [slots, setSlots] = useState<TimetableSlotRow[]>(initialSlots);
  // Keep local state in sync when the server-side list changes (e.g. after a
  // dashboard-level refresh re-renders with fresh initialSlots).
  const initialSlotsKey = initialSlots.map((s) => s.id).join(",");
  const lastSlotsKey = useRef(initialSlotsKey);
  useEffect(() => {
    if (initialSlotsKey !== lastSlotsKey.current) {
      lastSlotsKey.current = initialSlotsKey;
      setSlots(initialSlots);
    }
  }, [initialSlots, initialSlotsKey]);
  const [newSlot, setNewSlot] = useState<NewSlot>({ ...NEW_SLOT_TEMPLATE });
  const [uploading, setUploading] = useState(false);
  const [saving, setSaving] = useState(false);
  const [message, setMessage] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const fileRef = useRef<HTMLInputElement>(null);

  const uploadScreenshot = useCallback(
    async (file: File) => {
      setUploading(true);
      setError(null);
      setMessage(null);
      try {
        const formData = new FormData();
        formData.append("file", file);
        const response = await fetch("/api/timetable/parse", {
          method: "POST",
          body: formData,
        });
        const data = (await response.json()) as {
          slots?: {
            course_code: string;
            course_name: string | null;
            day_of_week: number;
            start_time: string;
            end_time: string;
            venue: string | null;
          }[];
          error?: string;
        };
        if (!response.ok || !data.slots) {
          throw new Error(data.error ?? "Timetable parsing failed.");
        }
        setSlots(data.slots as TimetableSlotRow[]);
        onSlotsSaved(data.slots as TimetableSlotRow[]);
        setMessage(`Extracted ${data.slots.length} class slots from screenshot.`);
      } catch (err) {
        setError(err instanceof Error ? err.message : "Timetable parsing failed.");
      } finally {
        setUploading(false);
      }
    },
    [onSlotsSaved],
  );

  async function saveSlots(next: TimetableSlotRow[]) {
    setSaving(true);
    setError(null);
    try {
      const response = await fetch(`/api/timetable/${token}`, {
        method: "PUT",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          slots: next.map((slot) => ({
            course_code: slot.course_code,
            course_name: slot.course_name,
            day_of_week: slot.day_of_week,
            start_time: slot.start_time.slice(0, 5),
            end_time: slot.end_time.slice(0, 5),
            venue: slot.venue,
          })),
        }),
      });
      const data = (await response.json()) as {
        slots?: TimetableSlotRow[];
        error?: string;
      };
      if (!response.ok || !data.slots) {
        throw new Error(data.error ?? "Failed to save timetable.");
      }
      setSlots(data.slots);
      onSlotsSaved(data.slots);
      setMessage("Timetable saved.");
    } catch (err) {
      setError(err instanceof Error ? err.message : "Failed to save timetable.");
    } finally {
      setSaving(false);
    }
  }

  function addManualSlot() {
    if (!newSlot.course_code.trim()) {
      setError("Course code is required.");
      return;
    }
    const optimistic: TimetableSlotRow = {
      id: `temp-${Date.now()}`,
      user_id: "",
      course_code: newSlot.course_code.trim().toUpperCase(),
      course_name: newSlot.course_name.trim() || null,
      day_of_week: newSlot.day_of_week,
      start_time: `${newSlot.start_time}:00`,
      end_time: `${newSlot.end_time}:00`,
      venue: newSlot.venue.trim() || null,
      created_at: "",
    };
    void saveSlots([...slots, optimistic]);
    setNewSlot({ ...NEW_SLOT_TEMPLATE });
  }

  function deleteSlot(id: string) {
    void saveSlots(slots.filter((slot) => slot.id !== id));
  }

  const sorted = [...slots].sort(
    (a, b) => a.day_of_week - b.day_of_week || a.start_time.localeCompare(b.start_time),
  );

  return (
    <div className="space-y-4">
      <GCalSyncPanel
        token={token}
        connected={connected}
        onSlotsImported={(imported) => {
          setSlots(imported);
          onSlotsSaved(imported);
        }}
      />

      <button
        type="button"
        onClick={() => fileRef.current?.click()}
        disabled={uploading}
        className="flex min-h-[56px] w-full cursor-pointer items-center justify-center gap-2 rounded-2xl border-2 border-dashed border-border-token bg-card text-sm font-semibold text-foreground transition-colors duration-fast hover:bg-primary-soft active:bg-primary-soft disabled:cursor-not-allowed disabled:opacity-60"
      >
        <UploadCloud className="h-5 w-5 text-primary" aria-hidden />
        {uploading ? "Reading timetable screenshot…" : "Upload timetable screenshot"}
      </button>
      <input
        ref={fileRef}
        type="file"
        accept="image/*"
        className="hidden"
        onChange={(e) => {
          const file = e.target.files?.[0];
          if (file) void uploadScreenshot(file);
          e.target.value = "";
        }}
      />

      <MonthCalendar
        token={token}
        connected={connected}
        posters={posters}
        slots={slots}
      />

      <WeeklyTimetableGrid slots={slots} />

      <div className="rounded-2xl border border-border-token bg-card p-4">
        <h3 className="text-sm font-bold text-foreground">Add class manually</h3>
        <div className="mt-3 grid grid-cols-2 gap-2">
          <input
            value={newSlot.course_code}
            onChange={(e) => setNewSlot({ ...newSlot, course_code: e.target.value })}
            placeholder="Course code (e.g. WIA2007)"
            aria-label="Course code"
            className="col-span-2 min-h-[44px] rounded-xl border border-border-token bg-card px-3 text-sm text-foreground placeholder:text-muted-foreground/70"
          />
          <select
            value={newSlot.day_of_week}
            onChange={(e) =>
              setNewSlot({ ...newSlot, day_of_week: Number(e.target.value) })
            }
            aria-label="Day of week"
            className="min-h-[44px] rounded-xl border border-border-token bg-card px-3 text-sm text-foreground"
          >
            {DAY_NAMES.slice(1).map((name, index) => (
              <option key={name} value={index + 1}>
                {name}
              </option>
            ))}
          </select>
          <input
            value={newSlot.venue}
            onChange={(e) => setNewSlot({ ...newSlot, venue: e.target.value })}
            placeholder="Venue (optional)"
            aria-label="Venue"
            className="min-h-[44px] rounded-xl border border-border-token bg-card px-3 text-sm text-foreground placeholder:text-muted-foreground/70"
          />
          <input
            type="time"
            value={newSlot.start_time}
            onChange={(e) => setNewSlot({ ...newSlot, start_time: e.target.value })}
            aria-label="Start time"
            className="min-h-[44px] rounded-xl border border-border-token bg-card px-3 text-sm text-foreground"
          />
          <input
            type="time"
            value={newSlot.end_time}
            onChange={(e) => setNewSlot({ ...newSlot, end_time: e.target.value })}
            aria-label="End time"
            className="min-h-[44px] rounded-xl border border-border-token bg-card px-3 text-sm text-foreground"
          />
        </div>
        <button
          type="button"
          onClick={addManualSlot}
          disabled={saving}
          className="mt-3 min-h-[44px] w-full cursor-pointer rounded-xl bg-primary text-sm font-bold text-primary-foreground transition-colors duration-fast hover:bg-secondary active:bg-secondary disabled:cursor-not-allowed disabled:opacity-50"
        >
          {saving ? "Saving…" : "Add Slot"}
        </button>
      </div>

      {message && (
        <p className="rounded-xl bg-primary-soft p-3 text-sm text-teal-900">{message}</p>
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

      <div className="space-y-2">
        {sorted.length === 0 ? (
          <p className="rounded-2xl bg-card p-6 text-center text-sm text-muted-foreground">
            No classes yet — upload a screenshot or add slots manually.
          </p>
        ) : (
          sorted.map((slot) => (
            <div
              key={slot.id}
              className="flex items-center justify-between rounded-2xl border border-border-token bg-card p-3"
            >
              <div className="flex items-center gap-3">
                <span className="flex h-11 w-11 shrink-0 items-center justify-center rounded-xl bg-primary-soft text-xs font-bold text-teal-900">
                  {DAY_NAMES[slot.day_of_week]}
                </span>
                <div>
                  <p className="text-sm font-bold text-foreground">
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
              </div>
              <button
                type="button"
                onClick={() => deleteSlot(slot.id)}
                aria-label={`Delete ${slot.course_code}`}
                className="flex h-11 w-11 cursor-pointer items-center justify-center rounded-full text-lg leading-none text-muted-foreground transition-colors duration-fast hover:bg-red-50 hover:text-destructive active:bg-red-50"
              >
                <span aria-hidden>×</span>
              </button>
            </div>
          ))
        )}
      </div>
    </div>
  );
}
