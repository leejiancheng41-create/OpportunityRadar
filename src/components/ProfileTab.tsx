"use client";

import { Save } from "lucide-react";
import { useState } from "react";

import type { UserRow } from "@/types/database";

type ProfileKey =
  | "full_name"
  | "matric_no"
  | "email"
  | "faculty"
  | "phone_display"
  | "year_of_study";

const FIELDS: {
  key: ProfileKey;
  label: string;
  placeholder: string;
  type?: string;
  inputMode?: "text" | "email" | "tel" | "numeric";
}[] = [
  { key: "full_name", label: "Name", placeholder: "e.g. Aiman Hakim" },
  { key: "matric_no", label: "Matric No", placeholder: "e.g. 211345", inputMode: "numeric" },
  { key: "email", label: "Email", placeholder: "you@usi.my", type: "email", inputMode: "email" },
  { key: "faculty", label: "Faculty", placeholder: "e.g. School of CS" },
  { key: "phone_display", label: "Phone", placeholder: "e.g. 012-345 6789", type: "tel", inputMode: "tel" },
  { key: "year_of_study", label: "Year of Study", placeholder: "e.g. Year 2" },
];

/**
 * Tab 3 — Quick-Copy Profile (spec M3): save once, then every poster card
 * renders 1-tap copy chips. Visible labels (never placeholder-only),
 * appropriate keyboards via inputMode.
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
  const [saved, setSaved] = useState(false);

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
        throw new Error(data.error ?? "Failed to save profile.");
      }
      setUser(data.user);
      onUserSaved(data.user);
      setSaved(true);
    } catch (err) {
      setSaved(false);
      setError(err instanceof Error ? err.message : "Failed to save profile.");
    } finally {
      setSaving(false);
    }
  }

  return (
    <div className="space-y-4">
      <div className="rounded-2xl border border-border-token bg-card p-4">
        <h3 className="text-sm font-bold text-foreground">Quick-Copy Profile</h3>
        <p className="mt-1 text-xs leading-relaxed text-muted-foreground">
          Saved fields become 1-tap copy chips on every poster card — fill
          Google Forms in seconds.
        </p>
        <div className="mt-4 space-y-3">
          {FIELDS.map((field) => (
            <label key={field.key} className="block">
              <span className="text-sm font-semibold text-foreground">{field.label}</span>
              <input
                type={field.type ?? "text"}
                inputMode={field.inputMode}
                value={user[field.key] ?? ""}
                placeholder={field.placeholder}
                onChange={(e) =>
                  setUser({ ...user, [field.key]: e.target.value || null })
                }
                className="mt-1 min-h-[44px] w-full rounded-xl border border-border-token bg-card px-3 text-sm text-foreground placeholder:text-muted-foreground/70"
              />
            </label>
          ))}
          <label className="flex min-h-[44px] cursor-pointer items-center gap-3 py-1">
            <input
              type="checkbox"
              checked={user.email_reminders_enabled}
              onChange={(e) =>
                setUser({ ...user, email_reminders_enabled: e.target.checked })
              }
              className="h-5 w-5 cursor-pointer rounded border-border-token accent-primary"
            />
            <span className="text-sm text-foreground">Email me before deadlines</span>
          </label>
        </div>
      </div>

      {error && (
        <p
          role="alert"
          className="flex items-start justify-between gap-2 rounded-xl bg-red-50 p-3 text-sm text-destructive"
        >
          <span>{error}</span>
          <button
            type="button"
            onClick={() => setError(null)}
            aria-label="Dismiss error"
            className="shrink-0 cursor-pointer font-bold"
          >
            ×
          </button>
        </p>
      )}

      {saved && !error && (
        <p aria-live="polite" className="rounded-xl bg-primary-soft p-3 text-sm text-teal-900">
          Profile saved — your copy chips are live on every poster card.
        </p>
      )}

      <button
        type="button"
        onClick={save}
        disabled={saving}
        className="inline-flex min-h-[48px] w-full cursor-pointer items-center justify-center gap-2 rounded-xl bg-primary text-sm font-bold text-primary-foreground transition-colors duration-fast hover:bg-secondary active:bg-secondary disabled:cursor-not-allowed disabled:opacity-50"
      >
        <Save className="h-4 w-4" aria-hidden />
        {saving ? "Saving…" : "Save Profile"}
      </button>
    </div>
  );
}
