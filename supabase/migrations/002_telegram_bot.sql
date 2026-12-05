-- Milestone 7: Telegram bot channel (WhatsApp Cloud API blocked by Meta
-- business restriction). Run in Supabase SQL editor.

alter table public.users
  add column if not exists telegram_chat_id text;

create unique index if not exists idx_users_telegram_chat_id
  on public.users(telegram_chat_id)
  where telegram_chat_id is not null;

-- Postgres CHECK constraints are not IF NOT EXISTS-able; add the widened
-- source constraint only if the old one (without 'telegram') is still active.
do $$
begin
  if exists (
    select 1 from pg_constraint
    where conname = 'posters_source_check'
      and pg_get_constraintdef(oid) not like '%telegram%'
  ) then
    alter table public.posters drop constraint posters_source_check;
    alter table public.posters
      add constraint posters_source_check
      check (source in ('whatsapp', 'telegram', 'web', 'demo'));
  end if;
end $$;
