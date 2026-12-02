"use client";

import { CalendarPlus, PencilLine } from "lucide-react";
import { useState } from "react";

import { CopyChips } from "@/components/CopyChips";
import { EditDateModal, type DateOverrides } from "@/components/EditDateModal";
import { PosterAnalysisCard } from "@/components/PosterAnalysisCard";
import { buildGoogleCalendarUrl } from "@/lib/calendar";
import type { PosterRow, TriageStatus, UserRow } from "@/types/database";

type Filter = Extract<TriageStatus, "inbox" | "saved" | "registered" | "passed">;

const FILTERS: { key: Filter; label: string }[] = [
  { key: "inbox", label: "Inbox" },
  { key: "saved", label: "Saved" },
  { key: "registered", label: "Registered" },
  { key: "passed", label: "Passed" },
];

/**
 * Tab 1 — Radar Feed (spec M3): deadline-sorted cards with triage pills,
 * binary triage buttons, edit-date modal, and copy chips per card.
 */
export function RadarFeed({
  token,
  posters: initialPosters,
  user,
  onPostersChanged,
}: {
  token: string;
  posters: PosterRow[];
  user: UserRow;
  onPostersChanged: (posters: PosterRow[]) => void;
}) {
  const [filter, setFilter] = useState<Filter>("inbox");
  const [editing, setEditing] = useState<PosterRow | null>(null);
  const [savingId, setSavingId] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [posters, setPosters] = useState<PosterRow[]>(initialPosters);

  const visible = posters.filter((poster) => poster.triage_status === filter);
  const counts = Object.fromEntries(
    FILTERS.map(({ key }) => [key, posters.filter((p) => p.triage_status === key).length]),
  ) as Record<Filter, number>;

  async function patchPoster(id: string, body: Record<string, unknown>) {
    setSavingId(id);
    setError(null);
    try {
      const response = await fetch(`/api/posters/${id}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json", "x-dashboard-token": token },
        body: JSON.stringify(body),
      });
      const data = (await response.json()) as { poster?: PosterRow; error?: string };
      if (!response.ok || !data.poster) {
        throw new Error(data.error ?? "Update failed");
      }
      const updated = data.poster;
      const next = posters.map((poster) => (poster.id === id ? updated : poster));
      setPosters(next);
      onPostersChanged(next);
      return updated;
    } catch (err) {
      setError(err instanceof Error ? err.message : "Update failed");
      return null;
    } finally {
      setSavingId(null);
    }
  }

  async function saveDates(overrides: DateOverrides) {
    if (!editing) return;
    const updated = await patchPoster(editing.id, { ...overrides });
    if (updated) setEditing(null);
  }

  return (
    <div className="space-y-4">
      {/* Filter pills */}
      <div className="sticky top-0 z-10 -mx-4 flex gap-2 overflow-x-auto bg-slate-50 px-4 py-2">
        {FILTERS.map(({ key, label }) => (
          <button
            key={key}
            onClick={() => setFilter(key)}
            aria-pressed={filter === key}
            className={`shrink-0 rounded-full px-3.5 py-1.5 text-sm font-semibold transition-colors ${
              filter === key
                ? "bg-sky-600 text-white"
                : "border border-slate-300 bg-white text-slate-600"
            }`}
          >
            {label} ({counts[key]})
          </button>
        ))}
      </div>

      {error && (
        <p role="alert" className="rounded-xl bg-red-50 p-3 text-sm text-red-700">
          {error}
        </p>
      )}

      {visible.length === 0 ? (
        <p className="rounded-2xl bg-white p-6 text-center text-sm text-slate-500">
          Nothing in {filter}. Forward a poster on WhatsApp or upload one on the
          demo page to populate your radar.
        </p>
      ) : (
        visible.map((poster) => {
          const gcalUrl = buildGoogleCalendarUrl({
            title: poster.title,
            description: poster.summary,
            location: poster.venue,
            event_start: poster.event_start,
            event_end: poster.event_end,
            registration_deadline: poster.registration_deadline,
          });
          const isBusy = savingId === poster.id;
          return (
            <PosterAnalysisCard
              key={poster.id}
              poster={poster}
              footer={
                <div>
                  {/* Triage buttons */}
                  <div className="mt-3 grid grid-cols-3 gap-2">
                    <button
                      onClick={() => patchPoster(poster.id, { triage_status: "saved" })}
                      disabled={isBusy}
                      aria-pressed={poster.triage_status === "saved"}
                      className={`rounded-xl px-2 py-2 text-sm font-bold active:opacity-80 disabled:opacity-50 ${
                        poster.triage_status === "saved"
                          ? "bg-emerald-600 text-white"
                          : "border border-emerald-300 text-emerald-700"
                      }`}
                    >
                      Save
                    </button>
                    <button
                      onClick={() =>
                        patchPoster(poster.id, { triage_status: "registered" })
                      }
                      disabled={isBusy}
                      aria-pressed={poster.triage_status === "registered"}
                      className={`rounded-xl px-2 py-2 text-sm font-bold active:opacity-80 disabled:opacity-50 ${
                        poster.triage_status === "registered"
                          ? "bg-violet-600 text-white"
                          : "border border-violet-300 text-violet-700"
                      }`}
                    >
                      Registered
                    </button>
                    <button
                      onClick={() => patchPoster(poster.id, { triage_status: "passed" })}
                      disabled={isBusy}
                      aria-pressed={poster.triage_status === "passed"}
                      className={`rounded-xl px-2 py-2 text-sm font-bold active:opacity-80 disabled:opacity-50 ${
                        poster.triage_status === "passed"
                          ? "bg-slate-500 text-white"
                          : "border border-slate-300 text-slate-600"
                      }`}
                    >
                      Pass
                    </button>
                  </div>

                  {/* Secondary actions */}
                  <div className="mt-2 flex gap-2">
                    <button
                      onClick={() => setEditing(poster)}
                      className="inline-flex flex-1 items-center justify-center gap-1.5 rounded-xl border border-slate-300 px-3 py-2 text-xs font-semibold text-slate-700 active:bg-slate-100"
                    >
                      <PencilLine className="h-3.5 w-3.5" aria-hidden /> Edit Date
                    </button>
                    {gcalUrl && (
                      <a
                        href={gcalUrl}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="inline-flex flex-1 items-center justify-center gap-1.5 rounded-xl border border-slate-300 px-3 py-2 text-xs font-semibold text-slate-700 active:bg-slate-100"
                      >
                        <CalendarPlus className="h-3.5 w-3.5" aria-hidden /> Set Alert
                      </a>
                    )}
                  </div>

                  <CopyChips user={user} />
                </div>
              }
            />
          );
        })
      )}

      {editing && (
        <EditDateModal
          initial={{
            event_start: editing.event_start,
            event_end: editing.event_end,
            registration_deadline: editing.registration_deadline,
          }}
          saving={savingId === editing.id}
          onSave={saveDates}
          onClose={() => setEditing(null)}
        />
      )}
    </div>
  );
}
