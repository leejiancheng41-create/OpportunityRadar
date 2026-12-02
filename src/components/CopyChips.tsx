"use client";

import { Check, Copy } from "lucide-react";
import { useState } from "react";

import type { UserRow } from "@/types/database";

interface ChipField {
  label: string;
  value: string;
}

/** Fields for 1-tap copy chips (spec M3 Tab 3), skipping empty values. */
function chipFields(user: UserRow): ChipField[] {
  return [
    { label: "Name", value: user.full_name },
    { label: "Matric No", value: user.matric_no },
    { label: "Email", value: user.email },
    { label: "Faculty", value: user.faculty },
    { label: "Phone", value: user.phone_display },
  ]
    .filter((f): f is ChipField => Boolean(f.value && f.value.trim()))
    .map((f) => ({ label: f.label, value: f.value.trim() }));
}

/** Copy text via async clipboard API with a textarea fallback (old WebViews). */
async function copyText(text: string): Promise<void> {
  try {
    await navigator.clipboard.writeText(text);
  } catch {
    const textarea = document.createElement("textarea");
    textarea.value = text;
    textarea.style.position = "fixed";
    textarea.style.opacity = "0";
    document.body.appendChild(textarea);
    textarea.select();
    document.execCommand("copy");
    document.body.removeChild(textarea);
  }
}

/**
 * 1-Tap Copy Info Chips pinned to every poster card for fast Google Form
 * filling (spec M3). Per-chip "Copied" state acts as instant feedback;
 * non-critical so transient confirmation is appropriate here.
 */
export function CopyChips({ user }: { user: UserRow }) {
  const [copiedLabel, setCopiedLabel] = useState<string | null>(null);
  const fields = chipFields(user);
  if (fields.length === 0) return null;

  async function handleCopy(field: ChipField) {
    await copyText(field.value);
    setCopiedLabel(field.label);
    setTimeout(
      () => setCopiedLabel((current) => (current === field.label ? null : current)),
      1500,
    );
  }

  return (
    <div className="mt-3 flex flex-wrap gap-2 border-t border-border-token pt-3">
      {fields.map((field) => {
        const isCopied = copiedLabel === field.label;
        return (
          <button
            key={field.label}
            onClick={() => handleCopy(field)}
            aria-label={`Copy ${field.label}: ${field.value}`}
            className={`inline-flex min-h-[36px] cursor-pointer items-center gap-1.5 rounded-full border px-3 text-xs font-semibold transition-colors duration-fast ${
              isCopied
                ? "border-primary bg-primary text-primary-foreground"
                : "border-border-token bg-card text-foreground hover:bg-primary-soft active:bg-primary-soft"
            }`}
          >
            {isCopied ? (
              <Check className="h-3 w-3" aria-hidden />
            ) : (
              <Copy className="h-3 w-3 text-primary" aria-hidden />
            )}
            {isCopied ? "Copied" : `${field.label}: ${field.value}`}
          </button>
        );
      })}
    </div>
  );
}
