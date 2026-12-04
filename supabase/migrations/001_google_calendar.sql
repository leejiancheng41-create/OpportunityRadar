-- Milestone 6: optional Google Calendar sync columns on users.
-- Run in Supabase SQL editor. Null / never-connected by default.

alter table public.users
  add column if not exists google_calendar_connected boolean not null default false,
  add column if not exists google_refresh_token_encrypted text,
  add column if not exists google_calendar_id text;
