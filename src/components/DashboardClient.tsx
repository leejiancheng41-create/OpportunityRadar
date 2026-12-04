"use client";

import { Radar } from "lucide-react";
import { useState } from "react";

import { ProfileTab } from "@/components/ProfileTab";
import { RadarFeed } from "@/components/RadarFeed";
import { TimetableTab } from "@/components/TimetableTab";
import type { PosterRow, TimetableSlotRow, UserRow } from "@/types/database";

type Tab = "radar" | "timetable" | "profile";

const TABS: { key: Tab; label: string; icon: string }[] = [
  { key: "radar", label: "Radar", icon: "M19.9 12.6a8 8 0 1 0-15.8 0M12 12l4.5-3.7" },
  { key: "timetable", label: "Timetable", icon: "M8 2v4M16 2v4M3 8h18M5 4h14a2 2 0 0 1 2 2v14a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2V6a2 2 0 0 1 2-2z" },
  { key: "profile", label: "Profile", icon: "M19 21v-2a4 4 0 0 0-4-4H9a4 4 0 0 0-4 4v2M12 11a4 4 0 1 0 0-8 4 4 0 0 0 0 8z" },
];

/**
 * Client shell for /u/[token]: bottom-tab mobile navigation (≤5 tabs, fixed
 * nav with body padding compensation, 44px+ targets) across Radar Feed,
 * Timetable, and Quick-Copy Profile (spec M3).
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

  return (
    <div className="mx-auto flex min-h-dvh w-full max-w-md flex-col px-4 pb-24 pt-6">
      <header className="mb-5 flex items-center gap-3">
        <span className="flex h-11 w-11 items-center justify-center rounded-xl bg-primary">
          <Radar className="h-5 w-5 text-primary-foreground" aria-hidden />
        </span>
        <div>
          <h1 className="text-lg font-extrabold leading-tight text-foreground">
            {firstName ? `Hey, ${firstName}!` : "Your Radar"}
          </h1>
          <p className="text-xs text-muted-foreground">
            {posters.length} poster{posters.length === 1 ? "" : "s"} tracked
          </p>
        </div>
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

      {/* Bottom tab bar — SVG icons (no emoji), active tint + label */}
      <nav
        className="fixed inset-x-0 bottom-0 z-20 mx-auto flex w-full max-w-md border-t border-border-token bg-card"
        aria-label="Dashboard tabs"
      >
        {TABS.map(({ key, label, icon }) => (
          <button
            key={key}
            type="button"
            onClick={() => setTab(key)}
            aria-current={tab === key}
            className={`flex min-h-[56px] flex-1 cursor-pointer flex-col items-center justify-center gap-0.5 text-xs font-semibold transition-colors duration-fast ${
              tab === key ? "text-primary" : "text-muted-foreground"
            }`}
          >
            <svg
              viewBox="0 0 24 24"
              fill="none"
              stroke="currentColor"
              strokeWidth="2"
              strokeLinecap="round"
              strokeLinejoin="round"
              className="h-5 w-5"
              aria-hidden
            >
              <path d={icon} />
            </svg>
            {label}
          </button>
        ))}
      </nav>
    </div>
  );
}
