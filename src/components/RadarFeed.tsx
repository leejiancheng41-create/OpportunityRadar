"use client";

import { CalendarPlus, PencilLine, Radar, Send } from "lucide-react";
import { useState } from "react";

import { AddToGcalButton } from "@/components/AddToGcalButton";
import { CopyChips } from "@/components/CopyChips";
import { EditDateModal, type DateOverrides } from "@/components/EditDateModal";
import { PosterAnalysisCard } from "@/components/PosterAnalysisCard";
import { buildGoogleCalendarUrl } from "@/lib/calendar";
import type { PosterRow, TimetableSlotRow, TriageStatus, UserRow } from "@/types/database";

const TELEGRAM_BOT_URL = "https://t.me/OpportunityRadarTelegram_bot";

const EMPTY_STATE: Record<Filter, { title: string; body: string }> = {
  inbox: {
    title: "Nothing new right now",
    body: "Forward any campus poster to the Telegram bot and the structured card lands here — clash-checked with the registration link ready.",
  },
  saved: {
    title: "No saved opportunities yet",
    body: "Tap Save on a poster card to keep it here with a deadline countdown and reminder.",
  },
  registered: {
    title: "No registrations tracked yet",
    body: "Mark a poster as Registered once you sign up — your copy chips fill the form in seconds.",
  },
  passed: {
    title: "Nothing passed on",
    body: "Posters you pass on are archived here so the same ones never clutter your inbox again.",
  },
};

type Filter = Extract<TriageStatus, "inbox" | "saved" | "registered" | "passed">;

const FILTERS: { key: Filter; label: string }[] = [
  { key: "inbox", label: "Inbox" },
  { key: "saved", label: "Saved" },
  { key: "registered", label: "Registered" },
  { key: "passed", label: "Passed" },
];

/**
 * Tab 1 — Radar Feed (spec M3): deadline-sorted cards with triage pills.
 * Design system: sticky segmented filter, 44px triage buttons with 8px
 * gaps, aria-pressed state, accent action color reserved for primary CTAs.
 */
export function RadarFeed({
  token,
  posters: initialPosters,
  user,
  slots,
  onPostersChanged,
}: {
  token: string;
  posters: PosterRow[];
  user: UserRow;
  slots: TimetableSlotRow[];
  onPostersChanged: (posters: PosterRow[]) => void;
}) {
  const [filter, setFilter] = useState<Filter>("inbox");
  const [editing, setEditing] = useState<PosterRow | null>(null);
  const [savingId, setSavingId] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [posters, setPosters] = useState<PosterRow[]>(initialPosters);

  const visible = posters.filter((poster) => poster.triage_status === filter);
  const counts = Object.fromEntries(
    FILTERS.map(({ key }) => [
      key,
      posters.filter((p) => p.triage_status === key).length,
    ]),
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
        throw new Error(data.error ?? "Update failed.");
      }
      const updated = data.poster;
      const next = posters.map((poster) => (poster.id === id ? updated : poster));
      setPosters(next);
      onPostersChanged(next);
      return updated;
    } catch (err) {
      setError(err instanceof Error ? err.message : "Update failed.");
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
      {/* Sticky filter pills (non-critical, dismissible via switching) */}
      <div className="sticky top-0 z-10 -mx-4 flex gap-2 overflow-x-auto bg-background/95 px-4 py-2 backdrop-blur">
        {FILTERS.map(({ key, label }) => (
          <button
            key={key}
            type="button"
            onClick={() => setFilter(key)}
            aria-pressed={filter === key}
            className={`shrink-0 cursor-pointer rounded-full px-3.5 py-2 text-sm font-semibold transition-colors duration-fast ${
              filter === key
                ? "bg-primary text-primary-foreground"
                : "border border-border-token bg-card text-muted-foreground hover:bg-primary-soft"
            }`}
          >
            {label} ({counts[key]})
          </button>
        ))}
      </div>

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

      {visible.length === 0 ? (
        <div className="rounded-2xl border border-border-token bg-card p-6 text-center">
          <span className="mx-auto flex h-12 w-12 items-center justify-center rounded-full bg-primary-soft">
            <Radar className="h-6 w-6 text-primary" aria-hidden />
          </span>
          <p className="mt-3 text-sm font-bold text-foreground">
            {EMPTY_STATE[filter].title}
          </p>
          <p className="mt-1.5 text-xs leading-relaxed text-muted-foreground">
            {EMPTY_STATE[filter].body}
          </p>
          {filter === "inbox" && (
            <a
              href={TELEGRAM_BOT_URL}
              target="_blank"
              rel="noopener noreferrer"
              className="mt-4 inline-flex min-h-[44px] items-center justify-center gap-2 rounded-xl bg-primary px-4 text-sm font-bold text-primary-foreground transition-colors duration-fast hover:opacity-90"
            >
              <Send className="h-4 w-4" aria-hidden /> Forward a poster to the bot
            </a>
          )}
        </div>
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
                  <div className="mt-4 grid grid-cols-3 gap-2">
                    <button
                      type="button"
                      onClick={() => patchPoster(poster.id, { triage_status: "saved" })}
                      disabled={isBusy}
                      aria-pressed={poster.triage_status === "saved"}
                      className={`min-h-[44px] cursor-pointer rounded-xl px-2 text-sm font-bold transition-colors duration-fast disabled:cursor-not-allowed disabled:opacity-50 ${
                        poster.triage_status === "saved"
                          ? "bg-primary text-primary-foreground"
                          : "border border-primary text-primary hover:bg-primary-soft"
                      }`}
                    >
                      Save
                    </button>
                    <button
                      type="button"
                      onClick={() =>
                        patchPoster(poster.id, { triage_status: "registered" })
                      }
                      disabled={isBusy}
                      aria-pressed={poster.triage_status === "registered"}
                      className={`min-h-[44px] cursor-pointer rounded-xl px-2 text-sm font-bold transition-colors duration-fast disabled:cursor-not-allowed disabled:opacity-50 ${
                        poster.triage_status === "registered"
                          ? "bg-accent text-accent-foreground"
                          : "border border-accent text-accent hover:bg-orange-50"
                      }`}
                    >
                      Registered
                    </button>
                    <button
                      type="button"
                      onClick={() => patchPoster(poster.id, { triage_status: "passed" })}
                      disabled={isBusy}
                      aria-pressed={poster.triage_status === "passed"}
                      className={`min-h-[44px] cursor-pointer rounded-xl px-2 text-sm font-bold transition-colors duration-fast disabled:cursor-not-allowed disabled:opacity-50 ${
                        poster.triage_status === "passed"
                          ? "bg-muted text-muted-foreground"
                          : "border border-border-token text-muted-foreground hover:bg-muted"
                      }`}
                    >
                      Pass
                    </button>
                  </div>

                  <div className="mt-2 flex gap-2">
                    {user.google_calendar_connected && (
                      <AddToGcalButton token={token} poster={poster} slots={slots} />
                    )}
                    <button
                      type="button"
                      onClick={() => setEditing(poster)}
                      className="inline-flex min-h-[44px] flex-1 cursor-pointer items-center justify-center gap-1.5 rounded-xl border border-border-token bg-card px-3 text-xs font-semibold text-foreground transition-colors duration-fast hover:bg-primary-soft active:bg-primary-soft"
                    >
                      <PencilLine className="h-3.5 w-3.5" aria-hidden /> Edit Date
                    </button>
                    {gcalUrl && (
                      <a
                        href={gcalUrl}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="inline-flex min-h-[44px] flex-1 cursor-pointer items-center justify-center gap-1.5 rounded-xl border border-border-token bg-card px-3 text-xs font-semibold text-foreground transition-colors duration-fast hover:bg-primary-soft active:bg-primary-soft"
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
