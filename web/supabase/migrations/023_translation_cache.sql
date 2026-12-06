-- Durable, cross-instance cache for /api/translate responses.
--
-- Translations are identical for every learner, so the same word should be
-- translated once, not once per user and per serverless instance. The API route
-- keeps an in-process map as L1 and reads/writes this table as L2.

create table if not exists public.translation_cache (
  cache_key text primary key,
  payload jsonb not null,
  hits integer not null default 0,
  created_at timestamptz not null default now(),
  expires_at timestamptz not null
);

create index if not exists translation_cache_expires_idx
  on public.translation_cache (expires_at);

-- Service-role only: no policies means RLS denies every anon/authenticated client.
alter table public.translation_cache enable row level security;

revoke all on public.translation_cache from anon, authenticated;
