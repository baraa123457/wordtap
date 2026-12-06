-- Shared rate-limit counters.
--
-- The in-memory limiter in serverless functions is per instance: every cold start
-- and every parallel lambda gets its own count, so the advertised limit was never
-- the real limit. Upstash Redis (see api-guard.ts) is the preferred store; when it
-- is not configured this table keeps one shared counter per bucket instead.

create table if not exists public.rate_limit_counters (
  bucket       text        primary key,
  window_start timestamptz not null default now(),
  hit_count    integer     not null default 0
);

-- Only the service role touches this table; it is never read by a browser.
alter table public.rate_limit_counters enable row level security;
revoke all on public.rate_limit_counters from anon, authenticated;

create or replace function public.bump_rate_limit(
  p_bucket         text,
  p_limit          integer,
  p_window_seconds integer
)
returns table (hits integer, reset_at timestamptz)
language plpgsql
security definer
set search_path = public
as $$
begin
  if p_bucket is null or length(p_bucket) = 0 or p_window_seconds <= 0 then
    return;
  end if;

  -- Opportunistic sweep: expired buckets are worthless, and doing it here keeps the
  -- table bounded without a second scheduler.
  if random() < 0.02 then
    delete from public.rate_limit_counters
     where window_start < now() - make_interval(secs => greatest(p_window_seconds, 3600) * 2);
  end if;

  return query
    insert into public.rate_limit_counters as r (bucket, window_start, hit_count)
    values (p_bucket, now(), 1)
    on conflict (bucket) do update
      set hit_count = case
            when r.window_start + make_interval(secs => p_window_seconds) <= now() then 1
            else r.hit_count + 1
          end,
          window_start = case
            when r.window_start + make_interval(secs => p_window_seconds) <= now() then now()
            else r.window_start
          end
    returning hit_count, window_start + make_interval(secs => p_window_seconds);
end;
$$;

revoke all on function public.bump_rate_limit(text, integer, integer) from anon, authenticated;
grant execute on function public.bump_rate_limit(text, integer, integer) to service_role;
