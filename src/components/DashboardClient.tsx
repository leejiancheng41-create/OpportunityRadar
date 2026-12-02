"use client";

import { Radar } from "lucide-react";
import { useState } from "react";

import { ProfileTab } from "@/components/ProfileTab";
import { RadarFeed } from "@/components/RadarFeed";
import { TimetableTab } from "@/components/TimetableTab";
import type { PosterRow, TimetableSlotRow, UserRow } from "@/types/database";

type Tab = "radar" | "timetable" | "profile";

const TABS: { key: Tab; label: string; emoji: string }[] = [
  { key: "radar", label: "Radar", emoji: "📡" },
  { key: "timetable", label: "Timetable", emoji: "🗓️" },
  { key: "profile", label: "Profile", emoji: "👤" },
];

/**
 * Client shell for /u/[token]: bottom-tab mobile navigation across
 * Radar Feed, Timetable, and Quick-Copy Profile (spec M3).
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
    <div className="mx-auto flex min-h-dvh w-full max-w-md flex-col px-4 pb-20 pt-6">
      <header className="mb-4 flex items-center gap-2">
        <Radar className="h-6 w-6 text-sky-600" aria-hidden />
        <div>
          <h1 className="text-lg font-bold leading-tight">
            {firstName ? `Hey, ${firstName}!` : "Your Radar"}
          </h1>
          <p className="text-xs text-slate-500">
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
            onPostersChanged={setPosters}
          />
        )}
        {tab === "timetable" && (
          <TimetableTab token={token} slots={slots} onSlotsSaved={setSlots} />
        )}
        {tab === "profile" && <ProfileTab user={user} onUserSaved={setUser} />}
      </main>

      {/* Bottom tab bar — thumb-reachable mobile nav */}
      <nav
        className="fixed inset-x-0 bottom-0 z-20 mx-auto flex w-full max-w-md border-t border-slate-200 bg-white"
        aria-label="Dashboard tabs"
      >
        {TABS.map(({ key, label, emoji }) => (
          <button
            key={key}
            onClick={() => setTab(key)}
            aria-current={tab === key}
            className={`flex flex-1 flex-col items-center gap-0.5 py-2.5 text-xs font-semibold ${
              tab === key ? "text-sky-600" : "text-slate-400"
            }`}
          >
            <span aria-hidden className="text-lg leading-none">
              {emoji}
            </span>
            {label}
          </button>
        ))}
      </nav>
    </div>
  );
}
