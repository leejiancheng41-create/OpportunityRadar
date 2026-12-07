"use client";

import { Bell, CheckCheck, Radar } from "lucide-react";

/**
 * Static Telegram-style thread showing the real product flow (M8):
 * forwarded poster -> structured bot reply -> deadline alert -> dashboard.
 * Reply text mirrors src/lib/telegram.ts formatTelegramReply exactly.
 * Reminders are delivered via Google Calendar + email (free tier), shown
 * here as a push-style alert card — not faked as a chat message.
 */
export function ChatFlowMockup() {
  return (
    <div
      aria-label="Example chat with the OpportunityRadar bot"
      className="rounded-2xl border border-border-token bg-card"
    >
      {/* Chat window header */}
      <div className="flex items-center gap-3 border-b border-border-token px-4 py-3">
        <span className="flex h-10 w-10 items-center justify-center rounded-full bg-primary">
          <Radar className="h-5 w-5 text-primary-foreground" aria-hidden />
        </span>
        <div className="min-w-0">
          <p className="truncate text-sm font-bold text-foreground">
            OpportunityRadar bot
          </p>
          <p className="text-xs text-muted-foreground">
            bot · replies in ~5 seconds
          </p>
        </div>
      </div>

      {/* Thread */}
      <div className="space-y-3 bg-primary-soft/40 px-3 py-4">
        {/* 1. User forwards a poster from a group chat */}
        <figure className="ml-auto w-[85%] rounded-2xl rounded-br-md bg-primary p-2 text-primary-foreground">
          <figcaption className="mb-1.5 flex items-center gap-1.5 text-[10px] font-semibold opacity-90">
            <CheckCheck className="h-3.5 w-3.5" aria-hidden /> Forwarded from
            &ldquo;USM CS Society&rdquo;
          </figcaption>
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img
            src="/samples/poster-usm-vhack.jpg"
            alt="Messy forwarded event poster"
            className="h-36 w-full rounded-xl object-cover object-top"
          />
          <p className="mt-1.5 px-1 text-xs opacity-90">
            forwarded a poster
          </p>
        </figure>

        {/* 2. Structured bot reply (same shape as the real Telegram reply) */}
        <div className="w-[90%] rounded-2xl rounded-bl-md border border-border-token bg-card p-3.5">
          <p className="whitespace-pre-line text-[13px] leading-relaxed text-foreground">
            {`📌 Varsity Hackathon 2026
🗓️ Event: Sat 25 Apr, 9:00 AM
✅ Free — no class clash!
⏰ Closes: Thu 19 Mar, 10:00 PM (98 days left)
🔗 Register: https://vhackusm.com/register
📅 Set Alert: calendar.google.com/render…
─────────────────
🌐 Dashboard: /u/your-private-link`}
          </p>
        </div>

        <p className="text-center text-[10px] font-semibold uppercase tracking-wide text-muted-foreground">
          3 days later · 24 hours before the deadline
        </p>

        {/* 3. Deadline alert — calendar & email, not a chat message */}
        <div className="w-[90%] rounded-2xl border border-border-token bg-card p-3.5">
          <p className="flex items-center gap-1.5 text-[11px] font-bold uppercase tracking-wide text-muted-foreground">
            <Bell className="h-3.5 w-3.5" aria-hidden /> Deadline alert ·
            Google Calendar &amp; email
          </p>
          <p className="mt-1.5 text-[13px] leading-relaxed text-foreground">
            ⏰ Varsity Hackathon 2026 closes in 24 hours — register now:
            vhackusm.com/register
          </p>
        </div>
      </div>
    </div>
  );
}
