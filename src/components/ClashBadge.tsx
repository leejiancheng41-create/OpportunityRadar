"use client";

import { AlertTriangle, CheckCircle2, HelpCircle } from "lucide-react";

export interface ClashBadgeProps {
  status: "free" | "clash" | "unknown";
  conflicts?: { course_code: string; start_time: string; end_time: string }[];
}

/**
 * Clash status badge (spec M3). Flat design system: tinted surface + strong
 * foreground, never color alone — each state has an icon and text label.
 */
export function ClashBadge({ status, conflicts = [] }: ClashBadgeProps) {
  if (status === "free") {
    return (
      <span className="inline-flex items-center gap-1.5 rounded-full bg-primary-soft px-3 py-1 text-xs font-semibold text-teal-900">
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
      <span className="inline-flex items-center gap-1.5 rounded-full bg-orange-100 px-3 py-1 text-xs font-semibold text-orange-900">
        <AlertTriangle className="h-3.5 w-3.5" aria-hidden />
        {label}
      </span>
    );
  }
  return (
    <span className="inline-flex items-center gap-1.5 rounded-full bg-muted px-3 py-1 text-xs font-semibold text-muted-foreground">
      <HelpCircle className="h-3.5 w-3.5" aria-hidden />
      Upload timetable to check clashes
    </span>
  );
}
