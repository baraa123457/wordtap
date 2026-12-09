-- Restrict shared mutations and counters to trusted server credentials.
revoke all on function public.save_cached_word_exercise(text, text, jsonb, jsonb, text[], text, text) from public, anon, authenticated;
revoke all on function public.increment_cached_word_hits(text, text) from public, anon, authenticated;
revoke all on function public.bump_rate_limit(text, integer, integer) from public, anon, authenticated;
grant execute on function public.save_cached_word_exercise(text, text, jsonb, jsonb, text[], text, text) to service_role;
grant execute on function public.increment_cached_word_hits(text, text) to service_role;
grant execute on function public.bump_rate_limit(text, integer, integer) to service_role;
revoke insert, update, delete, truncate on public.cached_word_exercises from public, anon, authenticated;
