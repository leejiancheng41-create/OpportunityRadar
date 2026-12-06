# OpportunityRadar — Technical Specification & AI Agent Build Guide

> **Handoff Document for ILMUCode (AI Coding Agent)**
> Read this entire specification before writing code. Implement **strictly one milestone at a time (M0 → M8)**. At the end of every milestone, run lint, typecheck, and unit tests, verify all acceptance criteria, and wait for human confirmation before starting the next milestone.

---

## 1. Project Overview & Hackathon North Star

### Problem Statement
Malaysian university students get flooded daily in WhatsApp and Telegram batch/club group chats with messy Canva posters for hackathons, paid part-time event crew gigs, scholarships, and merit workshops. Students screenshot or star them, cannot immediately tell if the event clashes with their class timetable, struggle to scan embedded QR codes on the same phone, and miss registration deadlines.

### Solution (OpportunityRadar)
A **WhatsApp-first + Mobile PWA Web App** that turns any forwarded campus poster or text announcement into:
1. **Deterministic 1-Tap Clickable QR Link** (decoded directly from the poster image — no Google Lens dance).
2. **Instant Class-Timetable Clash Check** (e.g., `✅ Free Sat 2–6pm` or `⚠️ Clashes with Thu 2–4pm Lab` in `Asia/Kuala_Lumpur` UTC+8).
3. **Structured Closing Deadline + 1-Tap Google Calendar / `.ics` Reminder** (plus optional free T-24h / T-6h Email nudges).
4. **Clean Mobile Triage Dashboard** (`Save` vs `Pass`, manual `Edit Date` override, and **1-Tap Copyable Student Info Chips** for `Name`, `Matric No`, `Email`, `Faculty`, `Phone` to fill Google Forms fast on mobile).
5. **Optional Google Calendar Sync** (opt-in OAuth — login is NEVER compulsory): import the class timetable from GCal, cross-check events against live busy/free periods, and 1-tap "Add to Calendar" with a conflict confirmation popup ("⚠️ Clashes — continue anyway?").

### Strict Non-Goals (Do NOT Build These)
- ❌ No scraping behind university SSO / Google Forms / Linktree / LinkedIn login walls.
- ❌ No AI essay / "Why do you want to join?" paragraph generator.
- ❌ No unofficial WhatsApp QR libraries (`whatsapp-web.js`, `baileys`) — official Meta Cloud API only.
- ❌ No paid WhatsApp proactive Utility Templates (>24h reminders are handled via 1-tap Google Calendar / `.ics` + free Email cron).
- ❌ No heavy username/password authentication wall (use magic token URLs `/u/[dashboardToken]` from WhatsApp + open `/demo` sandbox for hackathon judges). Google OAuth is an OPTIONAL enhancement, never a gate — all core features must work without any login.

---

## 2. System Architecture & RM 0.00 Tech Stack

### High-Level Flow
```text
[WhatsApp Group Poster]
        │ (2-tap Forward inside WhatsApp)
        ▼
[Meta WhatsApp Cloud API] ──POST Webhook──▶ [Next.js API: /api/webhook/whatsapp]
                                                      │
                                      ┌───────────────┴───────────────┐
                                      ▼                               ▼
                         [Meta Media Download]            [Idempotency Check (DB)]
                                      │
                                      ▼
                     ┌────────────────────────────────┐
                     │   Poster Analysis Pipeline     │
                     │ 1. Multi-pass QR Decode (sharp │
                     │    + jsQR)                     │
                     │ 2. Gemini 2.5 Flash Vision     │
                     │    (Structured JSON, MY/EN)    │
                     │ 3. Timetable Clash Engine      │
                     │    (UTC+8 Asia/Kuala_Lumpur)   │
                     └────────────────┬───────────────┘
                                      │
                   ┌──────────────────┼──────────────────┐
                   ▼                  ▼                  ▼
           [Supabase DB &      [Instant WhatsApp   [Mobile PWA Web App]
            Storage Bucket]     Reply (<24h Free)]  - / (Judge Demo)
                                - Clash Badge       - /u/[token] (User)
                                - Clickable QR URL  - Timetable Upload
                                - GCal 1-Tap Link   - Save/Pass Triage
                                - Dashboard Link    - 1-Tap Copy Chips
                                      ▲
                                      │
                   [GitHub Actions Hourly Cron (Free)]
                    ──▶ /api/cron/reminders ──▶ Resend Email (T-24h / T-6h)
```

### Exact Tech Stack (100% RM 0.00 Free Tier)

| Layer | Technology | Why Chosen |
| :--- | :--- | :--- |
| **Full-Stack Framework** | **Next.js 15 (App Router)** + **TypeScript** | Single repo & single Vercel deploy for UI + WhatsApp webhook + APIs. |
| **Styling & UI** | **Tailwind CSS** + **lucide-react** | Fast mobile-first PWA styling with crisp triage cards. |
| **Database & Storage** | **Supabase** (PostgreSQL + Storage) | Generous free tier; stores users, timetable blocks, posters, and uploaded poster images. |
| **AI Vision & Extraction** | **Google Gemini 2.5 Flash** (`@google/genai`) | Free AI Studio tier, fast (<3s), strict JSON schema output, strong bilingual BM/EN Canva OCR. |
| **QR Code Decoding** | **sharp** + **jsqr** | Pure Node.js serverless compatible (no C++/zbar binary failures on Vercel); supports multi-pass corner cropping. |
| **WhatsApp Bot** | **Meta WhatsApp Cloud API** (Graph v21.0+) | Official & free developer test number (up to 5 whitelisted real users, 1,000 free service replies/month). |
| **Email Reminders (Optional)** | **Resend** + **GitHub Actions Cron** | 3,000 free emails/month; GitHub Actions hits `/api/cron/reminders` hourly for free. |
| **Timezone & Dates** | **date-fns** + **date-fns-tz** (or **luxon**) | Accurate `Asia/Kuala_Lumpur` (UTC+8) clash checks & countdowns. |
| **Validation** | **zod** | Runtime schema validation for API inputs, AI outputs, and env vars. |
| **Testing** | **Vitest** + **@testing-library/react** | Fast unit & API route testing in GitHub Actions CI. |
| **Hosting & CI/CD** | **Vercel (Hobby)** + **GitHub Actions** | Automatic preview deploys per PR + automated test checks. |

### Core Package Dependencies
```bash
# Runtime dependencies
pnpm add next react react-dom @supabase/supabase-js @google/genai sharp jsqr zod lucide-react luxon resend

# Dev & Testing dependencies
pnpm add -D typescript @types/node @types/react @types/react-dom @types/luxon tailwindcss postcss autoprefixer eslint eslint-config-next vitest @vitejs/plugin-react vite-tsconfig-paths
```

---

## 3. Database Schema (Supabase PostgreSQL)

Save this as `supabase/schema.sql` and run in the Supabase SQL Editor during setup.

```sql
-- Enable UUID extension
create extension if not exists "pgcrypto";

-- 1. Users table (lightweight, zero-password onboarding via dashboard_token)
create table if not exists public.users (
  id uuid primary key default gen_random_uuid(),
  whatsapp_phone text unique, -- E.164 digits only, e.g. '60123456789'
  dashboard_token text unique not null default encode(gen_random_bytes(16), 'hex'),
  full_name text,
  matric_no text,
  email text,
  faculty text,
  phone_display text,
  year_of_study text,
  email_reminders_enabled boolean not null default true,

  -- Optional Google Calendar sync (Milestone 6). Null/never-connected by default.
  google_calendar_connected boolean not null default false,
  google_refresh_token_encrypted text,  -- AES-256-GCM encrypted refresh token (key: GOOGLE_TOKEN_ENCRYPTION_KEY)
  google_calendar_id text,              -- usually 'primary'; stored after successful connect

  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

-- 2. Recurring weekly class timetable slots (parsed once from timetable screenshot)
create table if not exists public.timetable_slots (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references public.users(id) on delete cascade,
  course_code text not null,          -- e.g. 'WIA2007'
  course_name text,                   -- e.g. 'Mobile App Dev Lab'
  day_of_week smallint not null check (day_of_week between 1 and 7), -- ISO: 1=Mon ... 7=Sun
  start_time time not null,           -- Local MY time e.g. '14:00:00'
  end_time time not null,             -- Local MY time e.g. '16:00:00'
  venue text,
  created_at timestamptz not null default now()
);

create index if not exists idx_timetable_user_day
  on public.timetable_slots(user_id, day_of_week);

-- 3. Captured campus opportunity posters
create table if not exists public.posters (
  id uuid primary key default gen_random_uuid(),
  user_id uuid references public.users(id) on delete cascade, -- nullable for /demo anonymous tests
  source text not null check (source in ('whatsapp', 'web', 'demo')),
  image_url text,
  raw_caption text,

  -- Extracted structured fields
  title text not null,
  category text not null check (category in ('hackathon', 'gig', 'scholarship', 'workshop', 'competition', 'internship', 'other')),
  organizer text,
  summary text,
  event_start timestamptz,            -- Stored as UTC, interpreted in Asia/Kuala_Lumpur
  event_end timestamptz,
  registration_deadline timestamptz,
  venue text,
  fee_or_pay text,                    -- e.g. 'Free', 'RM100/day', 'RM15 deposit'
  eligibility_notes text,

  -- QR & Links
  decoded_qr_url text,                -- Deterministic jsQR result
  extracted_url text,                 -- Fallback URL parsed from caption/poster text
  primary_action_url text,            -- Prefer decoded_qr_url, else extracted_url

  -- Clash detection snapshot
  clash_status text not null default 'unknown' check (clash_status in ('free', 'clash', 'unknown')),
  clash_details jsonb not null default '[]'::jsonb, -- Array of conflicting timetable slot objects

  -- Triage & Reminder state
  triage_status text not null default 'inbox' check (triage_status in ('inbox', 'saved', 'registered', 'passed')),
  reminded_24h_at timestamptz,
  reminded_6h_at timestamptz,

  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create index if not exists idx_posters_user_status
  on public.posters(user_id, triage_status, registration_deadline);

-- 4. WhatsApp Webhook Idempotency Guard (prevents duplicate replies on Meta retries)
create table if not exists public.processed_whatsapp_messages (
  wamid text primary key,
  sender_phone text not null,
  processed_at timestamptz not null default now()
);
```

### Supabase Storage Bucket
- Create a bucket named **`posters`** (Public read, or signed URLs; for hackathon demo simplicity, public read on random UUID filenames is fine, with a 5MB image limit).

---

## 4. Core Technical Modules & Edge-Case Specifications

### 4.1 Multi-Pass QR Decoder (`src/lib/qr.ts`)
Malaysian Canva posters often put tiny QR codes in the bottom-right or bottom-left corner over colored backgrounds. A single full-image scan often fails.
- **Pass 1:** Resize image to max 1600px wide (keep aspect ratio), convert to raw RGBA via `sharp`, run `jsQR`.
- **Pass 2 (if Pass 1 returns null):** Normalize contrast + grayscale (`sharp().grayscale().normalize()`), then run `jsQR` on **5 crops**:
  - Bottom-right quadrant (50%×50%)
  - Bottom-left quadrant (50%×50%)
  - Bottom half strip (100%×45%)
  - Top-right quadrant (50%×50%)
  - Center crop (60%×60%)
- Return the first valid decoded string (preferring `http://` or `https://`). Never throw on decode failure; return `null`.

### 4.2 Gemini 2.5 Flash Structured Extraction (`src/lib/ai.ts`)
Always pass the **current Malaysia date & time** (`Asia/Kuala_Lumpur`, e.g., `2026-12-02`) in the system prompt so posters missing a year (e.g., `"15 Dis"` or `"This Saturday"`) resolve accurately!

#### A. Poster Extraction JSON Schema (validate with Zod)
```ts
export const PosterExtractionSchema = z.object({
  title: z.string(),
  category: z.enum(['hackathon', 'gig', 'scholarship', 'workshop', 'competition', 'internship', 'other']),
  organizer: z.string().nullable(),
  summary: z.string(), // Max 2 concise sentences
  event_start_iso: z.string().nullable(),          // ISO 8601 with +08:00 offset, e.g. "2026-12-12T09:00:00+08:00"
  event_end_iso: z.string().nullable(),            // ISO 8601 with +08:00 offset
  registration_deadline_iso: z.string().nullable(), // ISO 8601 with +08:00 offset
  venue: z.string().nullable(),
  fee_or_pay: z.string().nullable(),
  eligibility_notes: z.string().nullable(),        // Explicitly note "Not stated on poster" if unclear
  extracted_url: z.string().nullable(),            // Any visible URL in poster text or WhatsApp caption
});
```
**Prompt Rules:**
- Support Bahasa Melayu, English, and Manglish date terms (`Isnin–Ahad`, `Jan–Dis`, `pagi/petang/malam`, `tarikh tutup`).
- Never invent a deadline or URL if not visible in the image or caption — return `null`.
- If only an event date is shown without an end time, default `event_end_iso` to `event_start_iso + 2 hours` (only if start time is known).

#### B. Timetable Screenshot Extraction JSON Schema
```ts
export const TimetableExtractionSchema = z.object({
  slots: z.array(z.object({
    course_code: z.string(),
    course_name: z.string().nullable(),
    day_of_week: z.number().int().min(1).max(7), // 1=Monday, 7=Sunday
    start_time: z.string().regex(/^\d{2}:\d{2}$/), // "14:00"
    end_time: z.string().regex(/^\d{2}:\d{2}$/),   // "16:00"
    venue: z.string().nullable(),
  }))
});
```

### 4.3 Timetable Clash Engine (`src/lib/clash.ts`)
- Convert `event_start` and `event_end` into `Asia/Kuala_Lumpur` (`UTC+8`).
- If `event_start` is `null` → return `{ status: 'unknown', conflicts: [] }`.
- If `event_start` has a date but no specific time (midnight placeholder or all-day) → handle gracefully or check all slots on that day as potential conflicts.
- For each day spanned by `[event_start, event_end]`:
  - Find `user_timetable_slots` matching `day_of_week` (ISO 1–7).
  - Two intervals `[A_start, A_end)` and `[B_start, B_end)` clash iff `A_start < B_end && B_start < A_end`.
- Return `{ status: conflicts.length > 0 ? 'clash' : 'free', conflicts }`.

### 4.4 Calendar Link & `.ics` Generator (`src/lib/calendar.ts`)
- **1-Tap Google Calendar URL:** Builds `https://calendar.google.com/calendar/render?action=TEMPLATE&text=...&dates=YYYYMMDDTHHMMSSZ/YYYYMMDDTHHMMSSZ&details=...&location=...`
  - If `registration_deadline` exists, create a 30-min reminder event at **T-24h before deadline** (or for the event itself if no deadline).
- **`.ics` Endpoint (`GET /api/posters/[id]/ics`):** Returns valid `text/calendar; charset=utf-8` with `VALARM` triggers at `-PT24H` and `-PT6H`.

### 4.5 WhatsApp Webhook & Reply Formatter (`src/lib/whatsapp.ts` & `src/app/api/webhook/whatsapp/route.ts`)
- **`GET /api/webhook/whatsapp`:** Verifies `hub.mode === 'subscribe'` and `hub.verify_token === process.env.WHATSAPP_VERIFY_TOKEN`, returns `hub.challenge` as plain text `200`.
- **`POST /api/webhook/whatsapp`:**
  1. Verify `X-Hub-Signature-256` using `WHATSAPP_APP_SECRET` (skip only in local unit test mocks when explicitly disabled).
  2. Parse incoming message (`image` with optional `caption`, or `text`). Ignore status delivery receipts (`statuses` array).
  3. Check & insert `wamid` into `processed_whatsapp_messages`; if already exists, immediately return `200 OK` (prevents Meta retry spam!).
  4. Look up or auto-create user by `whatsapp_phone`.
  5. If user sends text `"timetable"` or `"dashboard"`, reply immediately with their personal magic dashboard link `https://<APP_URL>/u/<dashboard_token>`.
  6. If user sends an image (or text containing an announcement):
     - Download media binary from Meta Graph API (`GET https://graph.facebook.com/v21.0/{media_id}` → fetch returned `url` with `Authorization: Bearer <TOKEN>`).
     - Upload image to Supabase Storage `posters` bucket.
     - Run `analyzePoster()` (QR decode + Gemini Vision + Clash check) → insert into `posters` table.
     - Send crisp WhatsApp reply:
       ```text
       📌 *<Title>*
       🗓️ Event: <Formatted MY Date/Time or "Not stated">
       <✅ Free — no class clash! | ⚠️ Clashes with <Course> (<Time>) | ℹ️ Upload timetable to check clashes>
       ⏰ Closes: <Formatted Deadline + Countdown or "Not stated">
       🔗 Register: <primary_action_url or "No QR/link found">
       📅 Set Alert: <google_calendar_url>
       🌐 Dashboard: <APP_URL>/u/<dashboard_token>
       ```

### 4.6 Google Calendar Integration (`src/lib/google-calendar.ts`) — Milestone 6
Optional, opt-in only. Users without a Google connection never see any of this; all core flows (WhatsApp forward, `/demo`, `/u/[token]` magic link) stay login-free.
- **OAuth 2.0 (installed-app style web flow):**
  - `GET /api/auth/google/start` (requires `?token=<dashboard_token>`): redirects to Google's consent screen with `scope=https://www.googleapis.com/auth/calendar.events https://www.googleapis.com/auth/calendar.readonly`, `access_type=offline`, `prompt=consent` (so a refresh token is always issued), and `state` bound to the dashboard token + a random nonce.
  - `GET /api/auth/google/callback`: validates `state`, exchanges the code at `https://oauth2.googleapis.com/token` with `GOOGLE_OAUTH_CLIENT_ID` / `GOOGLE_OAUTH_CLIENT_SECRET` / `GOOGLE_OAUTH_REDIRECT_URI`, AES-256-GCM encrypts the refresh token with `GOOGLE_TOKEN_ENCRYPTION_KEY`, and saves `google_calendar_connected = true` + `google_calendar_id` on the user row. Redirect back to `/u/[token]?gcal=connected`.
  - `POST /api/auth/google/disconnect`: deletes stored tokens and flips the flag.
- **Access token management:** lazily exchange the refresh token for a short-lived access token (cache in-memory per server instance); on `401 invalid_grant` auto-disconnect the user and surface "reconnect" UI.
- **Timetable import (`POST /api/calendar/sync-timetable`):** fetch events from the user's primary calendar over the current semester window, keep only recurring events (those with `recurrence` RRULEs) and events whose title matches common course patterns, convert to `timetable_slots` (day_of_week from the RRULE `BYDAY`, start/end times in MY time), and return a preview list the user confirms before replacing their slots (same confirm flow as screenshot parsing).
- **Live busy/free clash check (`getBusyIntervals`):** `GET https://www.googleapis.com/calendar/v3/calendars/{id}/events?timeMin&timeMax&singleEvents=true` for the event window; merge results with the weekly `timetable_slots` check. Conflict payload distinguishes `{ type: 'slot' }` (weekly class) vs `{ type: 'calendar_event' }` (one-off commitment like a meeting or make-up class).
- **Conflict popup + 1-tap write (`POST /api/calendar/add-event`):** when a clash is detected, the dashboard card shows `"⚠️ Clashes with <X> — Continue anyway?"`. Confirming calls the API to insert the event (or T-24h deadline reminder) into the user's GCal via `POST .../events` with `sendUpdates=none`. If no conflict, "Add to Calendar" inserts directly with no popup.
- **Free tier:** Google Calendar API is free; quota (1M queries/day default) is far beyond hackathon needs. Requires `GOOGLE_OAUTH_CLIENT_ID`, `GOOGLE_OAUTH_CLIENT_SECRET`, `GOOGLE_OAUTH_REDIRECT_URI`, `GOOGLE_TOKEN_ENCRYPTION_KEY` env vars (see Section 5).

---

## 5. Environment Variables (`.env.example`)

Create `.env.example` (committed to Git) and `.env.local` (NEVER committed):

```env
# App
NEXT_PUBLIC_APP_URL=http://localhost:3000

# Supabase
NEXT_PUBLIC_SUPABASE_URL=https://your-project.supabase.co
NEXT_PUBLIC_SUPABASE_ANON_KEY=your-anon-key
SUPABASE_SERVICE_ROLE_KEY=your-service-role-key

# Google Gemini (AI Studio Free Tier)
GEMINI_API_KEY=your-gemini-api-key

# Meta WhatsApp Cloud API (Free Developer Test Number)
# ⚠️ M7: Meta restricted the business account (automation flag, review pending) —
# sends fail 131031 "Business Account locked". Route kept intact for salvage.
WHATSAPP_ACCESS_TOKEN=your-permanent-system-user-token
WHATSAPP_PHONE_NUMBER_ID=your-test-phone-number-id
WHATSAPP_VERIFY_TOKEN=choose-any-random-secret-string
WHATSAPP_APP_SECRET=your-meta-app-secret

# Telegram Bot (M7 live chat channel — no business verification required)
# Create via @BotFather /newbot; webhook auto-set with the secret token.
TELEGRAM_BOT_TOKEN=123456789:AA-your-bot-token
TELEGRAM_WEBHOOK_SECRET=choose-any-random-secret-string

# Optional Free Email Reminders (Resend + GitHub Actions Cron)
RESEND_API_KEY=re_xxxxxxxxx
REMINDER_FROM_EMAIL=OpportunityRadar <onboarding@resend.dev>
CRON_SECRET=choose-any-random-cron-secret

# Optional Google Calendar Sync (Milestone 6, Google Cloud OAuth client — free)
GOOGLE_OAUTH_CLIENT_ID=your-oauth-client-id.apps.googleusercontent.com
GOOGLE_OAUTH_CLIENT_SECRET=your-oauth-client-secret
GOOGLE_OAUTH_REDIRECT_URI=http://localhost:3000/api/auth/google/callback
GOOGLE_TOKEN_ENCRYPTION_KEY=64-hex-chars-random-32-bytes
```

---

## 6. Human Setup Checklist (15–20 Minutes Total)

Do these manual setup steps once (ILMUCode cannot click web dashboards for you):
1. **GitHub Repo:** Create repo with the **`Node`** `.gitignore` template (see Section 9 for required additions).
2. **Supabase:** Create free project → run `supabase/schema.sql` → create public storage bucket named `posters` → copy URL, Anon Key, Service Role Key.
3. **Google AI Studio:** Visit `aistudio.google.com` → create free API key for Gemini 2.5 Flash.
4. **Vercel:** Import your GitHub repo → paste env vars → deploy to get a live HTTPS URL (required by Meta for webhooks!).
5. **Meta WhatsApp Cloud API (RM 0.00)** — ⚠️ **M7 status: blocked.** Meta restricted the business account ("automation that doesn't follow our rules"); outbound sends fail with 131031 until the review succeeds. The `/api/webhook/whatsapp` route is fully built and kept for salvage. Setup when it works:
   - Go to `developers.facebook.com` → Create App (**Other → Business**) → add **WhatsApp** product.
   - Under **WhatsApp → API Setup**, copy `Phone number ID` and add up to **5 real phone numbers** (yourself + 1–4 uni friends) under "Manage phone number list" (verify via WhatsApp OTP).
   - Under **Business Settings → System Users**, create an Admin System User → generate a **permanent token** with `whatsapp_business_messaging` + `whatsapp_business_management` permissions (so it doesn't expire in 24h).
   - Under **WhatsApp → Configuration**, set Webhook URL to `https://<your-vercel-domain>/api/webhook/whatsapp`, Verify Token to your `WHATSAPP_VERIFY_TOKEN`, and subscribe to the **`messages`** webhook field.
5b. **Telegram Bot (M7 live channel, RM 0.00):**
   - In Telegram, message **@BotFather** → `/newbot` → pick a name and a `…bot` username → copy the token into `TELEGRAM_BOT_TOKEN`.
   - Generate a random `TELEGRAM_WEBHOOK_SECRET`.
   - Register the webhook once:
     `curl -X POST https://api.telegram.org/bot<TOKEN>/setWebhook -H 'Content-Type: application/json' -d '{"url":"https://<your-vercel-domain>/api/webhook/telegram","secret_token":"<SECRET>","allowed_updates":["message"]}'`
   - Users message the bot directly; no recipient whitelisting or business verification needed.
6. **Google Cloud OAuth Client (only needed for Milestone 6 — optional):**
   - Go to `console.cloud.google.com` → create a project → **APIs & Services → Library** → enable **Google Calendar API**.
   - **OAuth consent screen:** External → add app name, support email; add the `.../auth/calendar.events` and `.../auth/calendar.readonly` scopes; while in **Testing** mode, add yourself (and test users) under **Test users**.
   - **Credentials → Create OAuth client ID → Web application:** add `https://<your-vercel-domain>/api/auth/google/callback` (and `http://localhost:3000/api/auth/google/callback` for local dev) as Authorized Redirect URIs → copy Client ID/Secret into env vars.
   - Generate `GOOGLE_TOKEN_ENCRYPTION_KEY` locally: `node -e "console.log(require('crypto').randomBytes(32).toString('hex'))"`.

---

## 7. Step-by-Step Build Milestones (For ILMUCode)

> **Instructions for ILMUCode:** Follow milestones strictly in order. For each milestone: implement the listed features, write the specified Vitest unit tests, run `pnpm lint && pnpm typecheck && pnpm test && pnpm build`, and summarize what passed before moving on.

---

### Milestone 0 — Project Scaffold, CI Pipeline & Core Config
**Goal:** Clean Next.js 15 + TypeScript + Tailwind + Vitest + GitHub Actions CI green on `main`.
- **Steps:**
  1. Initialize Next.js 15 (App Router, `src/` directory, TypeScript, Tailwind CSS, ESLint).
  2. Add `.env.example`, `supabase/schema.sql`, and update `.gitignore` (see Section 9).
  3. Configure `vitest.config.ts` and add scripts in `package.json`: `dev`, `build`, `lint`, `typecheck` (`tsc --noEmit`), `test` (`vitest run`).
  4. Add Supabase server/browser clients (`src/lib/supabase.ts`) and typed DB models (`src/types/database.ts`).
  5. Add GitHub Actions CI workflow `.github/workflows/ci.yml` (runs lint, typecheck, test, build on push/PR).
  6. Add a smoke health endpoint `GET /api/health` returning `{ ok: true, tz: "Asia/Kuala_Lumpur" }`.
- **Tests:** `src/lib/__tests__/health.test.ts` verifying health route handler returns `200`.
- **GitHub Checkpoint:** Push to `main` (or PR `feat/m0-scaffold`) → verify **green GitHub Actions checkmark**.

---

### Milestone 1 — Deterministic Engines (QR Decoder, Timetable Clash & Calendar Links)
**Goal:** Build and 100% unit-test all deterministic logic *before* touching LLMs or webhooks.
- **Steps:**
  1. Implement `src/lib/qr.ts` (multi-pass `sharp` + `jsqr` full-image + 5-crop fallback).
  2. Implement `src/lib/clash.ts` (ISO day-of-week + UTC+8 interval overlap detection against timetable slots, handling single-day, multi-day, and missing-time events).
  3. Implement `src/lib/calendar.ts` (Google Calendar quick-add URL builder + RFC 5545 `.ics` file string generator with `-PT24H` and `-PT6H` alarms).
- **Tests (Vitest — MUST cover edge cases):**
  - `src/lib/__tests__/qr.test.ts`: Generate a synthetic QR PNG buffer (or test fixture) and verify `decodeQrFromBuffer` extracts the exact URL, and returns `null` cleanly on a blank image.
  - `src/lib/__tests__/clash.test.ts`: Test exact clash, back-to-back non-clash (`14:00–16:00` vs `16:00–18:00` must be `free`!), weekend event (`free`), UTC+8 midnight boundary, and `null` date (`unknown`).
  - `src/lib/__tests__/calendar.test.ts`: Verify valid `https://calendar.google.com/calendar/render` URL encoding and valid `BEGIN:VCALENDAR` / `VALARM` `.ics` output.
- **GitHub Checkpoint:** PR `feat/m1-core-engines` → verify all tests pass in GitHub Actions.

---

### Milestone 2 — Gemini 2.5 Flash Vision Pipelines (Timetable & Poster Parsers)
**Goal:** Turn any messy campus poster or uni timetable screenshot into strict Zod-validated JSON.
- **Steps:**
  1. Implement `src/lib/ai.ts` with `extractPosterFromImageOrText({ imageBuffer, mimeType, caption, nowIso })` and `extractTimetableFromImage({ imageBuffer, mimeType })` using `@google/genai` with `responseMimeType: "application/json"`.
  2. Implement orchestrator `src/lib/analyze-poster.ts` combining:
     - Multi-pass QR decode (`src/lib/qr.ts`)
     - Gemini Vision extraction (`src/lib/ai.ts`)
     - Primary URL selection (`decoded_qr_url ?? extracted_url`)
     - Clash check against user's DB timetable (`src/lib/clash.ts`)
     - Persistence into Supabase `posters` table + image upload to `posters` bucket.
  3. Create API routes:
     - `POST /api/posters/analyze` (multipart `file` + optional `caption` + optional `dashboardToken`; works in `demo` mode if no token!).
     - `POST /api/timetable/parse` (multipart timetable screenshot → extracts slots → replaces user's `timetable_slots` after returning preview/confirmation).
     - `GET /api/posters/[id]/ics` (downloads `.ics` file).
- **Tests:**
  - `src/lib/__tests__/analyze-poster.test.ts`: Mock Gemini + Supabase to verify URL priority (`decoded_qr_url` beats `extracted_url`), clash attachment, and graceful handling when Gemini returns partial `null` fields.
- **Manual Verification:** Run locally (`pnpm dev`) and test with 3 real Malaysian campus posters + 1 real uni timetable screenshot.
- **GitHub Checkpoint:** PR `feat/m2-ai-pipeline` → green CI.

---

### Milestone 3 — Mobile-First PWA Dashboard, Timetable Onboarding & Copy Chips
**Goal:** Build the zero-friction mobile web interface for both real users (`/u/[token]`) and hackathon judges (`/`).
- **Steps:**
  1. Add PWA manifest (`public/manifest.json`) with mobile viewport meta and Web Share Target support so Android users can share posters directly from gallery/WhatsApp.
  2. Build `/` (**Public Landing & Instant Judge Demo**):
     - Drag/drop or tap-to-upload any poster image + optional pasted caption → live 5-second analysis card showing Clash Badge, 1-Tap QR Link, Countdown, and Google Calendar button (no login needed!).
  3. Build `/u/[token]` (**Personal User Dashboard**):
     - **Tab 1 — Radar Feed:** Filter pills (`Inbox`, `Saved`, `Registered`, `Passed`), deadline-sorted cards showing:
       - Clash badge (`✅ Free` / `⚠️ Clashes with ...` / `ℹ️ Unknown`)
       - 1-Tap clickable QR/registration link
       - Binary triage buttons (`Save`, `Mark Registered`, `Pass`)
       - Inline **`Edit Date / Deadline`** modal (fixes `"deadline extended to Friday!"` chat follow-ups!)
       - 1-Tap Google Calendar + `.ics` download buttons
     - **Tab 2 — Timetable:** Upload 1 timetable screenshot → review extracted weekly blocks → manual add/delete slot tweaks.
     - **Tab 3 — Quick-Copy Profile:** Save `Name`, `Matric No`, `Email`, `Faculty`, `Phone` → renders floating/pinned **1-Tap Copy Info Chips** (with `"Copied!"` toast) on every poster card for fast mobile Google Form filling.
  4. Add CRUD endpoints: `PATCH /api/posters/[id]` (update triage status / edit deadline), `PATCH /api/users/[token]` (update profile), `PUT /api/timetable/[token]` (save/edit slots).
- **Tests:** Component / API tests for triage status updates and deadline override recalculating clash status.
- **GitHub Checkpoint:** PR `feat/m3-pwa-ui` → deploy Vercel Preview → test on your real phone!

---

### Milestone 4 — Official Meta WhatsApp Cloud API Webhook Bot
**Goal:** Enable 2-tap WhatsApp forwarding with 5-second structured replies and zero duplicate spam.
- **Steps:**
  1. Implement `src/lib/whatsapp.ts`:
     - `verifyWebhookSignature(rawBody, signatureHeader, appSecret)` (HMAC-SHA256 timing-safe compare).
     - `downloadWhatsAppMedia(mediaId, accessToken)` (2-step Graph API media fetch).
     - `sendWhatsAppText(toPhone, bodyText)` (Graph API `POST /{phoneNumberId}/messages`).
     - `formatWhatsAppReply(poster, dashboardUrl, gcalUrl)` (clean, scannable mobile WhatsApp formatting).
  2. Implement `src/app/api/webhook/whatsapp/route.ts`:
     - `GET` webhook verification challenge.
     - `POST` webhook handler with signature verification, `processed_whatsapp_messages` idempotency guard, auto-user creation by phone, image/text poster ingestion, and instant reply.
     - Support text commands: `dashboard` (sends `/u/[token]` link), `timetable` (sends timetable setup link), `help` (short usage guide).
- **Tests:**
  - `src/lib/__tests__/whatsapp.test.ts`: Test HMAC signature verification (valid + tampered), reply formatting with/without clash & QR URL, and duplicate `wamid` idempotency skipping.
- **Manual Verification:** Deploy to Vercel → link Meta Developer Test Number webhook → forward 3 real posters from WhatsApp on your phone → verify <6s reply with clickable QR + clash badge + dashboard sync!
- **GitHub Checkpoint:** PR `feat/m4-whatsapp-bot` → green CI + live WhatsApp test passed.

---

### Milestone 5 — Automated T-24h / T-6h Reminders (Free Cron + Email)
**Goal:** Close the deadline-rescue loop for RM 0.00 without paying for WhatsApp >24h utility templates.
- **Steps:**
  1. Implement `GET /api/cron/reminders` secured by `Authorization: Bearer <CRON_SECRET>`.
  2. Query `posters` where `triage_status = 'saved'` and `registration_deadline` is within 24h (`reminded_24h_at is null`) or 6h (`reminded_6h_at is null`).
  3. Send crisp reminder email via Resend (containing poster title, countdown, 1-tap registration link, and dashboard link) and mark `reminded_24h_at` / `reminded_6h_at` so reminders never double-fire.
  4. Add `.github/workflows/reminders.yml` scheduled hourly (`0 * * * *`) to curl `https://<APP_URL>/api/cron/reminders` with GitHub Secret `CRON_SECRET`.
- **Tests:** `src/lib/__tests__/reminders.test.ts` verifying 24h/6h window selection, auth rejection without `CRON_SECRET`, and no duplicate sends once marked.
- **GitHub Checkpoint:** PR `feat/m5-reminders` → trigger `reminders.yml` manually via `workflow_dispatch` on GitHub to verify live execution.

---

### Milestone 6 — Optional Google Calendar Sync (OAuth, Timetable Import, Conflict Popup)
**Goal:** Opt-in deep calendar integration for connected users; login remains 100% optional everywhere else.
- **Steps:**
  1. Add `google_calendar_connected`, `google_refresh_token_encrypted`, `google_calendar_id` columns (see Section 3 schema) via a migration SQL file `supabase/migrations/001_google_calendar.sql`.
  2. Implement `src/lib/google-calendar.ts`: OAuth URL builder, code→token exchange, AES-256-GCM token encryption/decryption (`GOOGLE_TOKEN_ENCRYPTION_KEY`), access-token refresh with in-memory cache, `getBusyIntervals(calendarId, timeMin, timeMax)`, and `insertCalendarEvent(event)`.
  3. Add routes: `GET /api/auth/google/start`, `GET /api/auth/google/callback`, `POST /api/auth/google/disconnect`, `POST /api/calendar/sync-timetable`, `POST /api/calendar/add-event`.
  4. Extend `src/lib/clash.ts` with `checkClashAgainstBusy(event, weeklySlots, busyIntervals)` that merges weekly-slot conflicts with one-off calendar events (typed conflict payloads: `slot` vs `calendar_event`).
  5. UI on `/u/[token]`: "Connect Google Calendar" button (Tab 2), "Sync timetable from Google Calendar" with preview/confirm, and per-card "Add to Calendar" that either inserts directly (no clash) or shows the `"⚠️ Clashes — Continue anyway?"` confirmation popup before inserting.
- **Tests:**
  - `src/lib/__tests__/google-calendar.test.ts`: OAuth URL shape (scopes, offline access, state), token encryption round-trip, RRULE → `timetable_slots` conversion (BYDAY mapping, MY timezone), busy-interval merging into clash results, and conflict-popup decision logic (clash → confirm required; free → insert directly).
  - Mock all Google HTTP calls — no network in unit tests.
- **Manual Verification:** Connect a real Gmail with a few recurring class events → verify timetable preview import, a clash popup on a clashing poster, and the event appearing in Google Calendar.
- **GitHub Checkpoint:** PR `feat(m6-google-calendar)` → green CI.

---

### Milestone 7 — Real-User Stress Testing & Bug-Fix Pass (Days 4–6)
**Goal:** Onboard 1–3 real Malaysian uni friends, capture real incoming posters, and harden every edge case discovered in the wild.
- **Checklist:**
  - [ ] Whitelist real friend's phone on Meta Developer Test Number.
  - [ ] Friend uploads real uni timetable screenshot and verifies slots.
  - [ ] Friend forwards 5–10 real campus posters across 2–3 days.
  - [ ] Log and fix real OCR / QR / Malay date / multi-day poster edge cases (add regression test for every bug fixed!).
  - [ ] Verify at least 1 real deadline alert (Google Calendar or Email) fires and leads to a real registration.

---

### Milestone 8 — Demo Polish & Submission Proof (Day 7)
**Goal:** Clean UX polish and undeniable proof for hackathon judges.
- **Checklist:**
  - [ ] Add a clean `"Try Sample Malaysian Poster"` 1-click button on `/` so judges without a poster handy can test the live pipeline in 5 seconds.
  - [ ] Confirm zero console errors, responsive mobile layout, and fast load on Vercel production URL.
  - [ ] Prepare pitch proof: (1) real messy WhatsApp poster before, (2) WhatsApp bot reply screenshot, (3) live dashboard with clash check & QR, (4) real registration confirmation, (5) blunt 2-sentence quote from your real user + 1 feature improved from their feedback.

---

## 8. GitHub Actions Workflows (Testing & Free Cron)

### `.github/workflows/ci.yml`
```yaml
name: CI — Lint, Typecheck, Test & Build

on:
  push:
    branches: [main]
  pull_request:
    branches: [main]

jobs:
  verify:
    runs-on: ubuntu-latest
    steps:
      - uses: actions/checkout@v4
      - uses: pnpm/action-setup@v4
        with:
          version: 9
      - uses: actions/setup-node@v4
        with:
          node-version: 20
          cache: pnpm
      - run: pnpm install --frozen-lockfile
      - run: pnpm lint
      - run: pnpm typecheck
      - run: pnpm test
      - run: pnpm build
        env:
          NEXT_PUBLIC_SUPABASE_URL: https://placeholder.supabase.co
          NEXT_PUBLIC_SUPABASE_ANON_KEY: placeholder-key
          NEXT_PUBLIC_APP_URL: http://localhost:3000
```

### `.github/workflows/reminders.yml`
```yaml
name: Hourly Deadline Reminders

on:
  schedule:
    - cron: '0 * * * *'
  workflow_dispatch:

jobs:
  trigger:
    runs-on: ubuntu-latest
    steps:
      - name: Call reminders endpoint
        run: |
          curl -f -X GET "${{ secrets.APP_URL }}/api/cron/reminders" \
            -H "Authorization: Bearer ${{ secrets.CRON_SECRET }}"
```

---

## 9. Recommended `.gitignore` Template & Exact Additions

When creating your GitHub repository, choose GitHub's built-in **`Node`** `.gitignore` template, then append these project-specific entries (especially critical so you **never leak WhatsApp/Gemini/Supabase keys or your friend's personal timetable/matric data**):

```gitignore
# --- Next.js & Vercel ---
.next/
out/
build/
.vercel/

# --- Environment Variables & Secrets (CRITICAL) ---
.env
.env.local
.env.development.local
.env.test.local
.env.production.local

# --- Testing & Coverage ---
coverage/
.vitest/
playwright-report/
test-results/

# --- Supabase Local ---
.supabase/
supabase/.temp/

# --- Private Real-User Test Fixtures (DO NOT COMMIT FRIEND'S DATA) ---
test-fixtures/private/
*.private.*

# --- TypeScript ---
*.tsbuildinfo
next-env.d.ts

# --- OS & IDE ---
.DS_Store
Thumbs.db
.idea/
.vscode/*
!.vscode/extensions.json
```

---

## 10. Copy-Paste Kickoff Prompt for ILMUCode

Use this exact prompt when handing this file to ILMUCode:

> Read `OPPORTUNITY_RADAR_SPEC.md` completely. Do not skip ahead or add features listed under Non-Goals. Start ONLY with **Milestone 0**: scaffold the Next.js 15 TypeScript project, add `.env.example`, `supabase/schema.sql`, `.gitignore`, Vitest setup, `/api/health`, and `.github/workflows/ci.yml`. Run `pnpm lint`, `pnpm typecheck`, `pnpm test`, and `pnpm build` until everything passes, then report the results and wait for my approval before starting Milestone 1.
