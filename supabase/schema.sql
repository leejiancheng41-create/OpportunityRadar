-- OpportunityRadar Supabase schema
-- Run this in the Supabase SQL Editor during initial setup (spec Section 6).

-- Enable UUID extension
create extension if not exists "pgcrypto";

-- 1. Users table (lightweight, zero-password onboarding via dashboard_token)
create table if not exists public.users (
  id uuid primary key default gen_random_uuid(),
  whatsapp_phone text unique, -- E.164 digits only, e.g. '60123456789'
  telegram_chat_id text unique, -- Telegram chat tag, e.g. 'tg:123456789'
  dashboard_token text unique not null default encode(gen_random_bytes(16), 'hex'),
  full_name text,
  matric_no text,
  email text,
  faculty text,
  phone_display text,
  year_of_study text,
  email_reminders_enabled boolean not null default true,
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
  source text not null check (source in ('whatsapp', 'telegram', 'web', 'demo')),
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
