"use client";

import { ChevronLeft, ChevronRight } from "lucide-react";
import { DateTime } from "luxon";
import { useEffect, useMemo, useState } from "react";

import type { PosterRow, TimetableSlotRow } from "@/types/database";

const WEEKDAY_HEADERS = ["Mon", "Tue", "Wed", "Thu", "Fri", "Sat", "Sun"];

interface CalendarDayItem {
  kind: "poster" | "class";
  title: string;
  time: string | null;
  posterId?: string;
}

/** One real Google Calendar occurrence, flattened by the /api/calendar/events route. */
interface GcalEventItem {
  title: string;
  date: string; // yyyy-MM-dd in MY time
  startTime: string; // HH:mm
  endTime: string | null;
}

/**
 * Month-view calendar (Google Calendar style): 7-column grid, month nav,
 * event chips for poster deadlines and class slots. Mobile-first: chips
 * collapse to density dots under sm, tapping a day lists its events below
 * the grid (no hover-only interactions, no horizontal scroll).
 */
export function MonthCalendar({
  token,
  connected = false,
  posters,
  slots,
}: {
  token?: string;
  connected?: boolean;
  posters: PosterRow[];
  slots: TimetableSlotRow[];
}) {
  const [cursor, setCursor] = useState(() => DateTime.now().startOf("month"));
  const [selectedDay, setSelectedDay] = useState<DateTime | null>(null);
  const [gcalEvents, setGcalEvents] = useState<GcalEventItem[] | null>(null);
  const [gcalError, setGcalError] = useState<string | null>(null);

  // Real Google Calendar occurrences for the visible month (spec 4.6): shows
  // actual dates — skipped weeks, make-up classes — instead of projecting
  // weekly slots onto every matching weekday.
  useEffect(() => {
    if (!connected || !token) {
      setGcalEvents(null);
      return;
    }
    let cancelled = false;
    setGcalError(null);
    const monthStart = cursor.startOf("month").setZone("Asia/Kuala_Lumpur");
    const monthEnd = cursor.endOf("month").setZone("Asia/Kuala_Lumpur");
    fetch("/api/calendar/events", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        token,
        start: monthStart.toISO(),
        end: monthEnd.toISO(),
      }),
    })
      .then(async (response) => {
        const data = (await response.json()) as {
          events?: GcalEventItem[];
          error?: string;
        };
        if (cancelled) return;
        if (!response.ok || data.events === undefined) {
          setGcalEvents(null);
          setGcalError(data.error ?? "Could not load calendar events.");
          return;
        }
        setGcalEvents(data.events);
      })
      .catch(() => {
        if (!cancelled) setGcalError("Could not load calendar events.");
      });
    return () => {
      cancelled = true;
    };
  }, [cursor, connected, token]);

  // Build the event map once per month view: poster deadlines + weekly classes
  // projected onto the visible month's weekdays.
  const { weeks, eventsByDay } = useMemo(() => {
    const events = new Map<string, CalendarDayItem[]>();
    for (const poster of posters) {
      const dates = [
        poster.event_start,
        poster.registration_deadline,
      ].filter((d): d is string => Boolean(d));
      for (const iso of dates) {
        const dt = DateTime.fromISO(iso, { setZone: true }).setZone("Asia/Kuala_Lumpur");
        if (!dt.isValid) continue;
        const key = dt.toFormat("yyyy-MM-dd");
        const list = events.get(key) ?? [];
        if (!list.some((i) => i.posterId === poster.id && i.kind === "poster")) {
          list.push({
            kind: "poster",
            title: poster.title,
            time: dt.toFormat("HH:mm"),
            posterId: poster.id,
          });
        }
        events.set(key, list);
      }
    }

    // Real Google Calendar occurrences (when connected) replace the uniform
    // weekly-slot projection — actual dates, including skips and make-ups.
    if (gcalEvents) {
      for (const item of gcalEvents) {
        const list = events.get(item.date) ?? [];
        list.push({
          kind: "class",
          title: item.title,
          time: item.startTime,
        });
        events.set(item.date, list);
      }
    } else {
      const gridStart = cursor.startOf("month").startOf("week"); // luxon: Monday-start
      const gridEnd = cursor.endOf("month").endOf("week");

      const weeks: DateTime[][] = [];
      for (let day = gridStart; day <= gridEnd; day = day.plus({ days: 1 })) {
        const weekIndex = Math.floor(weeks.length === 0 ? 0 : (weeks.flat().length) / 7);
        if (!weeks[weekIndex]) weeks[weekIndex] = [];
        weeks[weekIndex].push(day);

        // Fallback (not connected): project weekly class slots into the month.
        if (day.month === cursor.month) {
          const daySlots = slots.filter((s) => s.day_of_week === day.weekday);
          if (daySlots.length > 0) {
            const key = day.toFormat("yyyy-MM-dd");
            const list = events.get(key) ?? [];
            for (const slot of daySlots) {
              list.push({
                kind: "class",
                title: slot.course_code,
                time: slot.start_time.slice(0, 5),
              });
            }
            events.set(key, list);
          }
        }
      }
    }

    // Grid weeks are always the calendar shell (Mon-start rows).
    const gridStart = cursor.startOf("month").startOf("week");
    const gridEnd = cursor.endOf("month").endOf("week");
    const weeks: DateTime[][] = [];
    for (let day = gridStart; day <= gridEnd; day = day.plus({ days: 1 })) {
      const weekIndex = Math.floor(weeks.length === 0 ? 0 : (weeks.flat().length) / 7);
      if (!weeks[weekIndex]) weeks[weekIndex] = [];
      weeks[weekIndex].push(day);
    }
    return { weeks, eventsByDay: events };
  }, [cursor, posters, slots, gcalEvents]);

  const today = DateTime.now().startOf("day");
  const selectedKey = selectedDay?.toFormat("yyyy-MM-dd");
  const selectedItems = selectedKey ? eventsByDay.get(selectedKey) ?? [] : [];

  function shiftMonth(delta: number) {
    setCursor((c) => c.plus({ months: delta }));
    setSelectedDay(null);
  }

  return (
    <section aria-label="Month calendar" className="rounded-2xl border border-border-token bg-card p-3">
      {/* Month navigation: 44px targets, predictable prev/next */}
      <div className="mb-2 flex items-center justify-between">
        <button
          type="button"
          onClick={() => shiftMonth(-1)}
          aria-label="Previous month"
          className="flex h-11 w-11 cursor-pointer items-center justify-center rounded-xl text-muted-foreground transition-colors duration-fast hover:bg-primary-soft active:bg-primary-soft"
        >
          <ChevronLeft className="h-5 w-5" aria-hidden />
        </button>
        <h3 className="text-sm font-bold text-foreground">
          {cursor.toFormat("MMMM yyyy")}
        </h3>
        <button
          type="button"
          onClick={() => shiftMonth(1)}
          aria-label="Next month"
          className="flex h-11 w-11 cursor-pointer items-center justify-center rounded-xl text-muted-foreground transition-colors duration-fast hover:bg-primary-soft active:bg-primary-soft"
        >
          <ChevronRight className="h-5 w-5" aria-hidden />
        </button>
      </div>

      <div className="grid grid-cols-7" role="row" aria-label="Weekdays">
        {WEEKDAY_HEADERS.map((label) => (
          <div
            key={label}
            role="columnheader"
            className="py-1 text-center text-[10px] font-bold text-muted-foreground"
          >
            {label}
          </div>
        ))}
      </div>

      <div role="grid" aria-label={`${cursor.toFormat("MMMM yyyy")} calendar`}>
        {weeks.map((week, weekIndex) => (
          <div key={weekIndex} role="row" className="grid grid-cols-7">
            {week.map((day) => {
              const key = day.toFormat("yyyy-MM-dd");
              const items = (eventsByDay.get(key) ?? []).slice().sort((a, b) =>
                (a.time ?? "").localeCompare(b.time ?? ""),
              );
              const inMonth = day.month === cursor.month;
              const isToday = day.equals(today);
              const isSelected = key === selectedKey;
              const posterCount = items.filter((i) => i.kind === "poster").length;
              const classCount = items.filter((i) => i.kind === "class").length;

              return (
                <button
                  key={key}
                  type="button"
                  role="gridcell"
                  aria-selected={isSelected}
                  onClick={() => setSelectedDay(isSelected ? null : day)}
                  aria-label={`${day.toFormat("d MMMM yyyy")}, ${posterCount} deadline${posterCount === 1 ? "" : "s"}, ${classCount} class${classCount === 1 ? "" : "es"}`}
                  className={`relative flex h-11 cursor-pointer flex-col items-center justify-center rounded-lg text-xs transition-colors duration-fast ${
                    isSelected
                      ? "bg-primary text-primary-foreground"
                      : isToday
                        ? "bg-primary-soft font-bold text-teal-900"
                        : inMonth
                          ? "text-foreground hover:bg-primary-soft/60"
                          : "text-muted-foreground/50"
                  }`}
                >
                  <span className={isToday && !isSelected ? "underline decoration-2 underline-offset-2" : ""}>
                    {day.day}
                  </span>
                  {/* Event density dots: color + position, plus sr-only summary in aria-label */}
                  {posterCount > 0 && (
                    <span
                      aria-hidden
                      className={`absolute bottom-1 h-1.5 w-1.5 rounded-full ${isSelected ? "bg-accent-foreground" : "bg-accent"}`}
                    />
                  )}
                  {classCount > 0 && (
                    <span
                      aria-hidden
                      className={`absolute bottom-1 h-1.5 w-1.5 rounded-full ${posterCount > 0 ? "right-1/2 translate-x-[3px]" : ""} ${isSelected ? "bg-primary-foreground" : "bg-primary"}`}
                    />
                  )}
                </button>
              );
            })}
          </div>
        ))}
      </div>

      {/* Day detail: list under the grid, replaces tooltips (mobile-friendly) */}
      {selectedDay && (
        <div className="mt-3 rounded-xl bg-primary-soft/60 p-3">
          <p className="text-xs font-bold text-teal-900">
            {selectedDay.toFormat("cccc, d MMMM")}
          </p>
          {selectedItems.length === 0 ? (
            <p className="mt-1 text-xs text-muted-foreground">Nothing scheduled.</p>
          ) : (
            <ul className="mt-2 space-y-1.5">
              {selectedItems.map((item, index) => (
                <li
                  key={`${item.kind}-${item.posterId ?? index}-${item.title}-${item.time}`}
                  className="flex items-center gap-2"
                >
                  <span
                    aria-hidden
                    className={`h-2 w-2 shrink-0 rounded-full ${item.kind === "poster" ? "bg-accent" : "bg-primary"}`}
                  />
                  {item.kind === "poster" && item.posterId ? (
                    <a
                      href={`#${item.posterId}`}
                      className="min-w-0 flex-1 truncate text-xs font-semibold text-teal-900 underline underline-offset-2"
                    >
                      {item.time ? `${item.time} · ` : ""}
                      {item.title}
                    </a>
                  ) : (
                    <span className="min-w-0 flex-1 truncate text-xs text-teal-900">
                      {item.time ? `${item.time} · ` : ""}
                      {item.title}
                      {item.kind === "class" ? " (class)" : ""}
                    </span>
                  )}
                </li>
              ))}
            </ul>
          )}
        </div>
      )}

      {gcalError && (
        <p role="alert" className="mt-2 text-center text-[10px] text-destructive">
          {gcalError} Showing weekly timetable instead.
        </p>
      )}
      <p className="mt-2 text-center text-[10px] text-muted-foreground">
        <span aria-hidden className="mr-1 inline-block h-1.5 w-1.5 rounded-full bg-accent" />
        deadlines ·
        <span aria-hidden className="mx-1 inline-block h-1.5 w-1.5 rounded-full bg-primary" />
        {gcalEvents ? "Google Calendar events" : "classes"}
      </p>
    </section>
  );
}
