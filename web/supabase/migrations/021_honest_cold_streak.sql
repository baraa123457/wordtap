-- Migration 021: honest cold streak
--
-- Fixes two problems left by migrations 015/016:
--   1. 016 never reset a streak, so "Cold · Nd left" in the dashboard was a countdown
--      that could never expire.
--   2. 016 used greatest(streak, best_streak) + 1, so the all-time best inflated the
--      current streak (current 2, best 30 -> next practice made it 31).
--
-- Rule (kept in sync with STREAK_EXPIRY_DAYS in web/src/lib/dates.ts):
--   * practiced today            -> only add XP
--   * practiced 1-2 days ago     -> streak is still alive (cold): continue and add 1
--   * practiced 3+ days ago      -> streak expired: restart at 1
--   * best_streak is only a record and never feeds the current streak

create or replace function public.record_practice(p_xp integer, p_today date)
returns void
language plpgsql
security definer
set search_path = public
as $$
declare
  v_uid uuid := auth.uid();
  v_xp  integer := least(greatest(coalesce(p_xp, 0), 0), 500);
  s     public.user_stats;
begin
  if v_uid is null then
    raise exception 'not authenticated' using errcode = '28000';
  end if;

  insert into public.user_stats (user_id) values (v_uid)
  on conflict (user_id) do nothing;

  select * into s from public.user_stats where user_id = v_uid for update;

  if s.last_practice_date is not null and s.last_practice_date >= p_today then
    -- Already practiced today (or the device clock/time zone is behind): only add XP,
    -- never count the same day twice.
    s.today_xp := s.today_xp + v_xp;
  elsif s.last_practice_date is null or s.last_practice_date >= p_today - 2 then
    -- First practice ever, or still inside the cold window: continue the streak.
    s.streak := coalesce(s.streak, 0) + 1;
    s.today_xp := v_xp;
  else
    -- Cold window passed: the streak expired, start again at 1.
    s.streak := 1;
    s.today_xp := v_xp;
  end if;

  update public.user_stats
     set xp                 = xp + v_xp,
         streak             = s.streak,
         best_streak        = greatest(best_streak, s.streak),
         last_practice_date = greatest(coalesce(last_practice_date, p_today), p_today),
         today_xp           = s.today_xp,
         updated_at         = now()
   where user_id = v_uid;
end;
$$;

revoke all on function public.record_practice(integer, date) from public, anon;
grant execute on function public.record_practice(integer, date) to authenticated;
