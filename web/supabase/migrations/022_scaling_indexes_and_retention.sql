-- Scaling pass: indexes that match the queries the app actually runs, plus retention
-- for append-only telemetry. Everything here is additive and safe to re-run.

-- 1) The paged "newest first" read behind fetchWords().
--    Without it every page of the list sorts the user's whole word set.
create index if not exists words_user_created_idx
  on public.words (user_id, created_at desc, id);

-- 2) Drill mode orders by how often a word was answered wrong.
create index if not exists words_user_wrong_count_idx
  on public.words (user_id, wrong_count desc);

-- 3) Case-insensitive word search, so /words can search in Postgres instead of
--    filtering the entire list in the browser.
create extension if not exists pg_trgm;
create index if not exists words_text_trgm_idx
  on public.words using gin (lower(text) gin_trgm_ops);

-- 4) Retention for analytics_events: passive telemetry must not grow forever.
create or replace function public.purge_old_analytics(p_days integer default 90)
returns bigint
language plpgsql
security definer
set search_path = public
as $$
declare
  removed bigint;
begin
  delete from public.analytics_events
   where created_at < now() - make_interval(days => greatest(p_days, 1));
  get diagnostics removed = row_count;
  return removed;
end;
$$;

revoke all on function public.purge_old_analytics(integer) from public;
grant execute on function public.purge_old_analytics(integer) to service_role;

-- Schedule the purge when pg_cron is available (Supabase: enable the extension first).
do $$
begin
  if exists (select 1 from pg_extension where extname = 'pg_cron') then
    perform cron.unschedule('purge-old-analytics')
      from cron.job where jobname = 'purge-old-analytics';
    perform cron.schedule(
      'purge-old-analytics',
      '0 3 * * *',
      $cron$select public.purge_old_analytics(90);$cron$
    );
  end if;
exception when others then
  raise notice 'pg_cron not configured, skipping analytics purge schedule: %', sqlerrm;
end;
$$;
