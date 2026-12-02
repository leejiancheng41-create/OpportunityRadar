"use client";

import { AlertTriangle, CheckCircle2, HelpCircle } from "lucide-react";

export interface ClashBadgeProps {
  status: "free" | "clash" | "unknown";
  conflicts?: { course_code: string; start_time: string; end_time: string }[];
}

/** ✅ Free / ⚠️ Clashes with ... / ℹ️ Unknown — per spec M3 radar cards. */
export function ClashBadge({ status, conflicts = [] }: ClashBadgeProps) {
  if (status === "free") {
    return (
      <span className="inline-flex items-center gap-1 rounded-full bg-emerald-100 px-2.5 py-1 text-xs font-semibold text-emerald-800">
        <CheckCircle2 className="h-3.5 w-3.5" aria-hidden />
        Free — no class clash
      </span>
    );
  }
  if (status === "clash") {
    const first = conflicts[0];
    const label = first
      ? `Clashes with ${first.course_code} (${first.start_time.slice(0, 5)}–${first.end_time.slice(0, 5)})`
      : "Clashes with your timetable";
    return (
      <span className="inline-flex items-center gap-1 rounded-full bg-amber-100 px-2.5 py-1 text-xs font-semibold text-amber-800">
        <AlertTriangle className="h-3.5 w-3.5" aria-hidden />
        {label}
      </span>
    );
  }
  return (
    <span className="inline-flex items-center gap-1 rounded-full bg-slate-100 px-2.5 py-1 text-xs font-semibold text-slate-600">
      <HelpCircle className="h-3.5 w-3.5" aria-hidden />
      Upload timetable to check clashes
    </span>
  );
}
