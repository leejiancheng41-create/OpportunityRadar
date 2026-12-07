"use client";

import { CalendarClock, Radar, User } from "lucide-react";
import { useState } from "react";
import { DateTime } from "luxon";

import { ProfileTab } from "@/components/ProfileTab";
import { RadarFeed } from "@/components/RadarFeed";
import { TimetableTab } from "@/components/TimetableTab";
import { countdownTo } from "@/lib/format";
import type { PosterRow, TimetableSlotRow, UserRow } from "@/types/database";

type Tab = "radar" | "timetable" | "profile";

const TABS: { key: Tab; label: string; Icon: typeof Radar }[] = [
  { key: "radar", label: "Radar", Icon: Radar },
  { key: "timetable", label: "Timetable", Icon: CalendarClock },
  { key: "profile", label: "Profile", Icon: User },
];

/**
 * Client shell for /u/[token]: bottom-tab mobile navigation (≤5 tabs, fixed
 * nav with body padding compensation, 44px+ targets) across Radar Feed,
 * Timetable, and Quick-Copy Profile (spec M3, M8 polish).
 */
export function DashboardClient({
  token,
  user: initialUser,
  initialPosters,
  initialSlots,
}: {
  token: string;
  user: UserRow;
  initialPosters: PosterRow[];
  initialSlots: TimetableSlotRow[];
}) {
  const [tab, setTab] = useState<Tab>("radar");
  const [user, setUser] = useState<UserRow>(initialUser);
  const [slots, setSlots] = useState<TimetableSlotRow[]>(initialSlots);
  const [posters, setPosters] = useState<PosterRow[]>(initialPosters);

  const firstName = user.full_name?.split(" ")[0];

  // Live stat chips: what the dashboard is actually for — opportunities
  // tracked, saved, and the nearest actionable deadline.
  const saved = posters.filter((p) => p.triage_status === "saved");
  const nextDeadline = saved
    .filter((p) => p.registration_deadline)
    .map((p) => p.registration_deadline as string)
    .sort()[0];
  const now = DateTime.now();
  const countdown = nextDeadline ? countdownTo(nextDeadline, now) : null;
  const deadlineUrgent =
    countdown?.urgency === "soon" || countdown?.urgency === "closed";

  return (
    <div className="mx-auto flex min-h-dvh w-full max-w-md flex-col px-4 pb-24 pt-4">
      {/* Header — brand + greeting + live status chips */}
      <header className="mb-4">
        <div className="flex items-center gap-3">
          <span className="flex h-11 w-11 items-center justify-center rounded-xl bg-primary">
            <Radar className="h-5 w-5 text-primary-foreground" aria-hidden />
          </span>
          <div>
            <h1 className="text-lg font-extrabold leading-tight text-foreground">
              {firstName ? `Hey, ${firstName}!` : "Your Radar"}
            </h1>
            <p className="text-xs text-muted-foreground">
              {posters.length} poster{posters.length === 1 ? "" : "s"} tracked
              {slots.length > 0 &&
                ` · ${slots.length} class slot${slots.length === 1 ? "" : "s"}`}
            </p>
          </div>
        </div>

        {/* Status strip — next deadline at a glance */}
        {posters.length > 0 && (
          <div className="mt-3 grid grid-cols-2 gap-2">
            <div className="rounded-xl border border-border-token bg-card px-3 py-2.5">
              <p className="text-[10px] font-bold uppercase tracking-wide text-muted-foreground">
                Saved
              </p>
              <p className="mt-0.5 text-sm font-bold text-foreground">
                {saved.length} opportunit{saved.length === 1 ? "y" : "ies"}
              </p>
            </div>
            <div className="rounded-xl border border-border-token bg-card px-3 py-2.5">
              <p className="text-[10px] font-bold uppercase tracking-wide text-muted-foreground">
                Next deadline
              </p>
              <p
                className={`mt-0.5 text-sm font-bold ${
                  deadlineUrgent ? "text-destructive" : "text-foreground"
                }`}
              >
                {countdown && countdown.urgency !== "unknown"
                  ? countdown.label
                  : "No open deadline"}
              </p>
            </div>
          </div>
        )}
      </header>

      <main className="flex-1">
        {tab === "radar" && (
          <RadarFeed
            token={token}
            posters={posters}
            user={user}
            slots={slots}
            onPostersChanged={setPosters}
          />
        )}
        {tab === "timetable" && (
          <TimetableTab
            token={token}
            connected={user.google_calendar_connected}
            slots={slots}
            posters={posters}
            onSlotsSaved={setSlots}
          />
        )}
        {tab === "profile" && <ProfileTab user={user} onUserSaved={setUser} />}
      </main>

      {/* Bottom tab bar — lucide icons, active tint + label */}
      <nav
        className="fixed inset-x-0 bottom-0 z-20 mx-auto flex w-full max-w-md border-t border-border-token bg-card pb-[env(safe-area-inset-bottom)]"
        aria-label="Dashboard tabs"
      >
        {TABS.map(({ key, label, Icon }) => (
          <button
            key={key}
            type="button"
            onClick={() => setTab(key)}
            aria-current={tab === key}
            className={`flex min-h-[56px] flex-1 cursor-pointer flex-col items-center justify-center gap-0.5 text-xs font-semibold transition-colors duration-fast ${
              tab === key ? "text-primary" : "text-muted-foreground"
            }`}
          >
            {tab === key && (
              <span
                aria-hidden
                className="absolute top-0 h-0.5 w-10 rounded-full bg-primary"
              />
            )}
            <Icon className="h-5 w-5" aria-hidden />
            {label}
          </button>
        ))}
      </nav>
    </div>
  );
}
