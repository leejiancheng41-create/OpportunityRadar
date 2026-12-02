"use client";

import {
  Building2,
  CalendarPlus,
  Clock,
  Download,
  ExternalLink,
  MapPin,
  QrCode,
  Wallet,
} from "lucide-react";
import { DateTime } from "luxon";

import { ClashBadge } from "@/components/ClashBadge";
import { buildGoogleCalendarUrl } from "@/lib/calendar";
import { countdownTo, formatMyDateTime } from "@/lib/format";
import type { PosterRow } from "@/types/database";

/**
 * Structured analysis card for a poster (spec M3): clash badge, 1-tap QR
 * link, deadline countdown, GCal + .ics buttons. Used by the judge demo
 * and the radar feed.
 */
export function PosterAnalysisCard({
  poster,
  now = DateTime.now(),
  footer,
}: {
  poster: PosterRow;
  now?: DateTime;
  footer?: React.ReactNode;
}) {
  const gcalUrl = buildGoogleCalendarUrl({
    title: poster.title,
    description: poster.summary,
    location: poster.venue,
    event_start: poster.event_start,
    event_end: poster.event_end,
    registration_deadline: poster.registration_deadline,
  });
  const countdown = countdownTo(poster.registration_deadline, now);
  const countdownClass =
    countdown.urgency === "closed"
      ? "text-slate-500"
      : countdown.urgency === "soon"
        ? "text-red-600 font-semibold"
        : "text-slate-700";

  return (
    <article className="w-full rounded-2xl border border-slate-200 bg-white p-4 shadow-sm">
      <div className="flex items-start justify-between gap-3">
        <h3 className="text-base font-bold leading-snug">{poster.title}</h3>
        <CategoryChip category={poster.category} />
      </div>

      {poster.organizer && (
        <p className="mt-1 flex items-center gap-1 text-xs text-slate-500">
          <Building2 className="h-3.5 w-3.5" aria-hidden /> {poster.organizer}
        </p>
      )}

      <p className="mt-2 text-sm text-slate-600">{poster.summary}</p>

      <div className="mt-3">
        <ClashBadge status={poster.clash_status} conflicts={poster.clash_details} />
      </div>

      <dl className="mt-3 space-y-1.5 text-sm">
        <div className="flex gap-2">
          <dt className="flex w-20 shrink-0 items-center gap-1 text-slate-500">
            <Clock className="h-3.5 w-3.5" aria-hidden /> Event
          </dt>
          <dd className="text-slate-800">{formatMyDateTime(poster.event_start)}</dd>
        </div>
        <div className="flex gap-2">
          <dt className="flex w-20 shrink-0 items-center gap-1 text-slate-500">
            <Clock className="h-3.5 w-3.5" aria-hidden /> Closes
          </dt>
          <dd className={countdownClass}>
            {formatMyDateTime(poster.registration_deadline)}
            {countdown.urgency !== "closed" && countdown.urgency !== "unknown" && (
              <span className="ml-1">({countdown.label})</span>
            )}
          </dd>
        </div>
        {poster.venue && (
          <div className="flex gap-2">
            <dt className="flex w-20 shrink-0 items-center gap-1 text-slate-500">
              <MapPin className="h-3.5 w-3.5" aria-hidden /> Venue
            </dt>
            <dd className="text-slate-800">{poster.venue}</dd>
          </div>
        )}
        {poster.fee_or_pay && (
          <div className="flex gap-2">
            <dt className="flex w-20 shrink-0 items-center gap-1 text-slate-500">
              <Wallet className="h-3.5 w-3.5" aria-hidden /> Fee
            </dt>
            <dd className="text-slate-800">{poster.fee_or_pay}</dd>
          </div>
        )}
      </dl>

      <div className="mt-3 grid grid-cols-1 gap-2 sm:grid-cols-2">
        {poster.primary_action_url ? (
          <a
            href={poster.primary_action_url}
            target="_blank"
            rel="noopener noreferrer"
            className="inline-flex items-center justify-center gap-1.5 rounded-xl bg-sky-600 px-3 py-2.5 text-sm font-semibold text-white active:bg-sky-700"
          >
            {poster.decoded_qr_url ? (
              <QrCode className="h-4 w-4" aria-hidden />
            ) : (
              <ExternalLink className="h-4 w-4" aria-hidden />
            )}
            {poster.decoded_qr_url ? "Open QR Link" : "Open Link"}
          </a>
        ) : (
          <span className="inline-flex items-center justify-center gap-1.5 rounded-xl bg-slate-100 px-3 py-2.5 text-sm text-slate-400">
            No QR / link found
          </span>
        )}

        {gcalUrl ? (
          <a
            href={gcalUrl}
            target="_blank"
            rel="noopener noreferrer"
            className="inline-flex items-center justify-center gap-1.5 rounded-xl border border-slate-300 px-3 py-2.5 text-sm font-semibold text-slate-700 active:bg-slate-100"
          >
            <CalendarPlus className="h-4 w-4" aria-hidden /> Add to Calendar
          </a>
        ) : (
          <span className="inline-flex items-center justify-center gap-1.5 rounded-xl bg-slate-100 px-3 py-2.5 text-sm text-slate-400">
            No date to remind
          </span>
        )}

        {poster.id && (
          <a
            href={`/api/posters/${poster.id}/ics`}
            className="inline-flex items-center justify-center gap-1.5 rounded-xl border border-slate-300 px-3 py-2.5 text-sm font-semibold text-slate-700 active:bg-slate-100 sm:col-span-2"
            download
          >
            <Download className="h-4 w-4" aria-hidden /> Download .ics
          </a>
        )}
      </div>

      {footer}
    </article>
  );
}

function CategoryChip({ category }: { category: PosterRow["category"] }) {
  if (category === "other") return null;
  const styles: Record<string, string> = {
    hackathon: "bg-violet-100 text-violet-800",
    gig: "bg-rose-100 text-rose-800",
    scholarship: "bg-emerald-100 text-emerald-800",
    workshop: "bg-sky-100 text-sky-800",
    competition: "bg-amber-100 text-amber-800",
    internship: "bg-indigo-100 text-indigo-800",
  };
  return (
    <span
      className={`shrink-0 rounded-full px-2 py-0.5 text-[10px] font-bold uppercase tracking-wide ${styles[category] ?? "bg-slate-100 text-slate-600"}`}
    >
      {category}
    </span>
  );
}
