"use client";

import { useState } from "react";

import type { TimetableSlotRow } from "@/types/database";

const DAY_LABELS = ["Mon", "Tue", "Wed", "Thu", "Fri", "Sat", "Sun"];

/** Grid starts at 8:00 and ends at 20:00 by default, auto-extended to fit slots. */
const DAY_START_HOUR = 8;
const DAY_END_HOUR = 20;
const HOUR_ROW_HEIGHT = 56; // px per hour — fits course code + time + venue at 10-11px

function parseTimeToMinutes(time: string): number {
  const match = /^(\d{1,2}):(\d{2})/.exec(time);
  if (!match) return 0;
  return Number(match[1]) * 60 + Number(match[2]);
}

/**
 * Weekly timetable grid: day columns with an hour gutter, classes positioned
 * proportionally to their real duration. Mobile-first: below sm the grid is
 * replaced by stacked day cards (no horizontal scroll); sm+ shows the
 * full-week grid with a Days toggle for the card list.
 */
export function WeeklyTimetableGrid({ slots }: { slots: TimetableSlotRow[] }) {
  const [listView, setListView] = useState(false);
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
          <button
            type="button"
            onClick={() => setListView(false)}
            aria-pressed={!listView}
            className={`cursor-pointer rounded-full px-3 py-1 text-xs font-bold transition-colors duration-fast ${
              !listView ? "bg-primary text-primary-foreground" : "text-muted-foreground"
            }`}
          >
            Grid
          </button>
          <button
            type="button"
            onClick={() => setListView(true)}
            aria-pressed={listView}
            className={`cursor-pointer rounded-full px-3 py-1 text-xs font-bold transition-colors duration-fast ${
              listView ? "bg-primary text-primary-foreground" : "text-muted-foreground"
            }`}
          >
            Days
          </button>
        </div>
      </div>

      {/* Mobile: always stacked day cards — grid is sm+ only (no horizontal scroll). */}
      <div className="space-y-2 sm:hidden">
        {daysWithSlots.map((day) => (
          <DayCard key={day} day={day} slots={sorted.filter((s) => s.day_of_week === day)} />
        ))}
      </div>

      {/* sm+: full-week grid, or the day-card list when Days is selected. */}
      <div className="hidden sm:block">
        {listView ? (
          <div className="space-y-2">
            {daysWithSlots.map((day) => (
              <DayCard key={day} day={day} slots={sorted.filter((s) => s.day_of_week === day)} />
            ))}
          </div>
        ) : (
          <div
            className="overflow-hidden rounded-2xl border border-border-token bg-card"
            role="table"
            aria-label="Weekly timetable grid"
          >
            {/* Header row: gutter spacer + 7 day labels, same grid template. */}
            <div className="grid grid-cols-[2.75rem_repeat(7,1fr)] border-b border-border-token bg-card">
              <span aria-hidden />
              {DAY_LABELS.map((label) => (
                <div
                  key={label}
                  className="py-1.5 text-center text-[11px] font-bold text-foreground"
                >
                  {label}
                </div>
              ))}
            </div>

            {/* Body: absolute hour gutter + 7 relative day columns. */}
            <div className="relative grid grid-cols-[2.75rem_repeat(7,1fr)]">
              <div className="relative border-r border-border-token">
                {hourMarks.map((m) => (
                  <span
                    key={m}
                    className="absolute right-1 -translate-y-1/2 text-[10px] font-semibold text-muted-foreground"
                    style={{ top: `${((m - startMin) / spanMin) * 100}%` }}
                  >
                    {String(Math.floor(m / 60)).padStart(2, "0")}
                  </span>
                ))}
              </div>

              {DAY_LABELS.map((label, index) => {
                const day = index + 1;
                const daySlots = sorted.filter((s) => s.day_of_week === day);
                return (
                  <div
                    key={label}
                    className="relative h-full border-l border-border-token/60 first:border-l-0"
                    style={{ height: `${(spanMin / 60) * HOUR_ROW_HEIGHT}px` }}
                  >
                    {hourMarks.map((m) => (
                      <div
                        key={m}
                        aria-hidden
                        className="absolute inset-x-0 border-t border-border-token/60"
                        style={{ top: `${((m - startMin) / spanMin) * 100}%` }}
                      />
                    ))}
                    {daySlots.map((slot) => (
                      <div
                        key={slot.id}
                        role="cell"
                        aria-label={`${slot.course_code}, ${label} ${slot.start_time.slice(0, 5)} to ${slot.end_time.slice(0, 5)}`}
                        className="absolute inset-x-1 overflow-hidden rounded-lg bg-primary-soft px-1.5 py-1 text-[10px] leading-tight text-teal-900"
                        style={{
                          top: `${((parseTimeToMinutes(slot.start_time) - startMin) / spanMin) * 100}%`,
                          height: `${((parseTimeToMinutes(slot.end_time) - parseTimeToMinutes(slot.start_time)) / spanMin) * 100}%`,
                        }}
                      >
                        <p className="break-all font-bold">{slot.course_code}</p>
                        <p className="text-[9px]">
                          {slot.start_time.slice(0, 5)}–{slot.end_time.slice(0, 5)}
                        </p>
                        {slot.venue && <p className="truncate text-[9px] opacity-80">{slot.venue}</p>}
                      </div>
                    ))}
                  </div>
                );
              })}
            </div>
          </div>
        )}
      </div>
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
