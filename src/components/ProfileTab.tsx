"use client";

import { Save } from "lucide-react";
import { useState } from "react";

import type { UserRow } from "@/types/database";

type ProfileKey = "full_name" | "matric_no" | "email" | "faculty" | "phone_display" | "year_of_study";

const FIELDS: { key: ProfileKey; label: string; placeholder: string; type?: string }[] = [
  { key: "full_name", label: "Name", placeholder: "e.g. Aiman Hakim" },
  { key: "matric_no", label: "Matric No", placeholder: "e.g. 211345" },
  { key: "email", label: "Email", placeholder: "you@usi.my", type: "email" },
  { key: "faculty", label: "Faculty", placeholder: "e.g. School of CS" },
  { key: "phone_display", label: "Phone", placeholder: "e.g. 012-345 6789", type: "tel" },
  { key: "year_of_study", label: "Year of Study", placeholder: "e.g. Year 2" },
];

/**
 * Tab 3 — Quick-Copy Profile (spec M3): save once, then every poster card
 * renders 1-tap copy chips for fast Google Form filling on mobile.
 */
export function ProfileTab({
  user: initialUser,
  onUserSaved,
}: {
  user: UserRow;
  onUserSaved: (user: UserRow) => void;
}) {
  const [user, setUser] = useState<UserRow>(initialUser);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [savedOnce, setSavedOnce] = useState(false);

  async function save() {
    setSaving(true);
    setError(null);
    try {
      const response = await fetch(`/api/users/${initialUser.dashboard_token}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          full_name: user.full_name,
          matric_no: user.matric_no,
          email: user.email,
          faculty: user.faculty,
          phone_display: user.phone_display,
          year_of_study: user.year_of_study,
          email_reminders_enabled: user.email_reminders_enabled,
        }),
      });
      const data = (await response.json()) as { user?: UserRow; error?: string };
      if (!response.ok || !data.user) {
        throw new Error(data.error ?? "Failed to save profile");
      }
      setUser(data.user);
      onUserSaved(data.user);
      setSavedOnce(true);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Failed to save profile");
    } finally {
      setSaving(false);
    }
  }

  return (
    <div className="space-y-4">
      <div className="rounded-2xl border border-slate-200 bg-white p-4">
        <h3 className="text-sm font-bold text-slate-800">Quick-Copy Profile</h3>
        <p className="mt-1 text-xs text-slate-500">
          Saved fields become 1-tap copy chips on every poster card — fill
          Google Forms in seconds.
        </p>
        <div className="mt-4 space-y-3">
          {FIELDS.map((field) => (
            <label key={field.key} className="block">
              <span className="text-sm font-medium text-slate-700">{field.label}</span>
              <input
                type={field.type ?? "text"}
                value={user[field.key] ?? ""}
                placeholder={field.placeholder}
                onChange={(e) => setUser({ ...user, [field.key]: e.target.value || null })}
                className="mt-1 w-full rounded-xl border border-slate-300 px-3 py-2 text-sm focus:border-sky-500 focus:outline-none"
              />
            </label>
          ))}
          <label className="flex items-center gap-2 py-1">
            <input
              type="checkbox"
              checked={user.email_reminders_enabled}
              onChange={(e) =>
                setUser({ ...user, email_reminders_enabled: e.target.checked })
              }
              className="h-4 w-4 rounded border-slate-300"
            />
            <span className="text-sm text-slate-700">Email me before deadlines</span>
          </label>
        </div>
      </div>

      {error && (
        <p role="alert" className="rounded-xl bg-red-50 p-3 text-sm text-red-700">
          {error}
        </p>
      )}

      <button
        onClick={save}
        disabled={saving}
        className="inline-flex w-full items-center justify-center gap-2 rounded-xl bg-sky-600 px-4 py-3 text-sm font-bold text-white active:bg-sky-700 disabled:opacity-50"
      >
        <Save className="h-4 w-4" aria-hidden />
        {saving ? "Saving…" : savedOnce ? "Profile Saved ✓ — Save Again" : "Save Profile"}
      </button>
    </div>
  );
}
