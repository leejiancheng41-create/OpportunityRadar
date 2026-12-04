"use client";

import { useState } from "react";

import type { TimetableSlotRow } from "@/types/database";

const DAY_LABELS = ["Mon", "Tue", "Wed", "Thu", "Fri", "Sat", "Sun"];

/** Grid starts at 8:00 and ends at 20:00 by default, auto-extended to fit slots. */
const DAY_START_HOUR = 8;
const DAY_END_HOUR = 20;
const HOUR_ROW_HEIGHT = 56; // px per hour — enough for course code + venue at 10-11px

function parseTimeToMinutes(time: string): number {
  const match = /^(\d{1,2}):(\d{2})/.exec(time);
  if (!match) return 0;
  return Number(match[1]) * 60 + Number(match[2]);
}

/**
 * Weekly timetable grid (spec M3/M6): day columns with a time gutter,
 * classes positioned proportionally to their real duration. Mobile-first:
 * under sm the grid collapses into stacked day cards (no horizontal
 * scroll); on sm+ a full-week grid with sticky day headers.
 */
export function WeeklyTimetableGrid({ slots }: { slots: TimetableSlotRow[] }) {
  const [view, setView] = useState<"week" | "list">("week");
  const sorted = [...slots].sort(
    (a, b) => a.day_of_week - b.day_of_week || a.start_time.localeCompare(b.start_time),
  );

  if (sorted.length === 0) return null;

  const startMin = Math.min(
    DAY_START_HOUR * 60,
    ...sorted.map((s) => parseTimeToMinutes(s.start_time)),
  );
  const endMin = Math.max(
    DAY_END_HOUR * 60,
    ...sorted.map((s) => parseTimeToMinutes(s.end_time)),
  );
  const spanMin = endMin - startMin;
  const hourMarks: number[] = [];
  for (let m = Math.ceil(startMin / 60) * 60; m <= endMin; m += 60) hourMarks.push(m);

  const daysWithSlots = [1, 2, 3, 4, 5, 6, 7].filter((day) =>
    sorted.some((s) => s.day_of_week === day),
  );

  return (
    <section aria-label="Weekly timetable" className="space-y-3">
      <div className="flex items-center justify-between">
        <h3 className="text-sm font-bold text-foreground">Your week</h3>
        <div
          role="group"
          aria-label="Timetable view mode"
          className="flex rounded-full border border-border-token bg-card p-0.5"
        >
          {(["week", "list"] as const).map((mode) => (
            <button
              key={mode}
              type="button"
              onClick={() => setView(mode)}
              aria-pressed={view === mode}
              className={`cursor-pointer rounded-full px-3 py-1 text-xs font-bold capitalize transition-colors duration-fast ${
                view === mode
                  ? "bg-primary text-primary-foreground"
                  : "text-muted-foreground"
              }`}
            >
              {mode === "week" ? "Grid" : "Days"}
            </button>
          ))}
        </div>
      </div>

      {/* Mobile: stacked day cards — no horizontal scroll (UX: responsive). */}
      <div className="space-y-2 sm:hidden">
        {daysWithSlots.map((day) => (
          <DayCard key={day} day={day} slots={sorted.filter((s) => s.day_of_week === day)} />
        ))}
      </div>

      {/* sm+: full-week grid. Hidden on mobile to avoid horizontal scroll. */}
      {view === "week" && (
        <div
          className="relative hidden overflow-hidden rounded-2xl border border-border-token bg-card sm:block"
          role="table"
          aria-label="Weekly timetable grid"
        >
          {/* Hour gutter */}
          <div className="absolute inset-y-0 left-0 w-11 border-r border-border-token">
            {hourMarks.map((m) => (
              <div
                key={m}
                className="absolute right-1 -translate-y-1/2 text-[10px] font-semibold text-muted-foreground"
                style={{ top: `${((m - startMin) / spanMin) * 100}%` }}
              >
                {String(Math.floor(m / 60)).padStart(2, "0")}
              </div>
            ))}
          </div>

          {/* Day columns */}
          <div className="ml-11 grid" style={{ gridTemplateColumns: `repeat(7, 1fr)` }}>
            <div className="sticky top-0 grid grid-cols-7 border-b border-border-token bg-card">
              {DAY_LABELS.map((label) => (
                <div
                  key={label}
                  className="py-1.5 text-center text-[11px] font-bold text-foreground"
                >
                  {label}
                </div>
              ))}
            </div>

            <div className="relative grid grid-cols-7" style={{ height: `${(spanMin / 60) * HOUR_ROW_HEIGHT}px` }}>
              {/* Hour lines */}
              {hourMarks.map((m) => (
                <div
                  key={m}
                  aria-hidden
                  className="absolute inset-x-0 border-t border-border-token/60"
                  style={{ top: `${((m - startMin) / spanMin) * 100}%` }}
                />
              ))}

              {DAY_LABELS.map((label, index) => {
                const day = index + 1;
                const daySlots = sorted.filter((s) => s.day_of_week === day);
                return (
                  <div key={label} className="relative h-full px-1 py-1">
                    {daySlots.map((slot) => (
                      <div
                        key={slot.id}
                        role="cell"
                        aria-label={`${slot.course_code}, ${label} ${slot.start_time.slice(0, 5)} to ${slot.end_time.slice(0, 5)}`}
                        className="absolute inset-x-1 overflow-hidden rounded-lg bg-primary-soft px-1.5 py-1 text-[10px] leading-tight text-teal-900"
                        style={{
                          top: `${((parseTimeToMinutes(slot.start_time) - startMin) / spanMin) * 100}%`,
                          bottom: `${100 - ((parseTimeToMinutes(slot.end_time) - startMin) / spanMin) * 100}%`,
                        }}
                      >
                        <p className="truncate font-bold">{slot.course_code}</p>
                        <p className="truncate">{slot.start_time.slice(0, 5)}–{slot.end_time.slice(0, 5)}</p>
                        {slot.venue && <p className="truncate opacity-80">{slot.venue}</p>}
                      </div>
                    ))}
                  </div>
                );
              })}
            </div>
          </div>
        </div>
      )}

      {/* Tablet/mobile fallback when week view selected: same day cards */}
      {view === "week" && (
        <p className="hidden text-center text-xs text-muted-foreground sm:block">
          {sorted.length} class{sorted.length === 1 ? "" : "es"} ·{" "}
          {daysWithSlots.map((d) => DAY_LABELS[d - 1]).join(", ")}
        </p>
      )}
      {view === "list" && <div className="hidden sm:block" />}
      {view === "list" && (
        <div className="hidden space-y-2 sm:block">
          {daysWithSlots.map((day) => (
            <DayCard key={`list-${day}`} day={day} slots={sorted.filter((s) => s.day_of_week === day)} />
          ))}
        </div>
      )}
    </section>
  );
}

function DayCard({ day, slots }: { day: number; slots: TimetableSlotRow[] }) {
  const [expanded, setExpanded] = useState(false);
  return (
    <div className="rounded-2xl border border-border-token bg-card">
      <button
        type="button"
        onClick={() => setExpanded((e) => !e)}
        aria-expanded={expanded}
        className="flex min-h-[44px] w-full cursor-pointer items-center justify-between px-3 py-2"
      >
        <span className="text-sm font-bold text-foreground">
          {DAY_LABELS[day - 1]}
          <span className="ml-2 font-normal text-muted-foreground">
            {slots.length} class{slots.length === 1 ? "" : "es"}
          </span>
        </span>
        <span aria-hidden className="text-xs text-muted-foreground">
          {expanded ? "▲" : "▼"}
        </span>
      </button>
      {expanded && (
        <ul className="space-y-1.5 px-3 pb-3">
          {slots.map((slot) => (
            <li
              key={slot.id}
              className="flex items-center gap-3 rounded-xl bg-primary-soft/60 p-2"
            >
              <span className="flex h-9 w-14 shrink-0 items-center justify-center rounded-lg bg-primary-soft text-[11px] font-bold text-teal-900">
                {slot.start_time.slice(0, 5)}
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
                  {slot.end_time.slice(0, 5)}
                  {slot.venue ? ` · ${slot.venue}` : ""}
                </p>
              </div>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}
