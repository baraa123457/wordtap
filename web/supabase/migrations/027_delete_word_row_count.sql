-- ROW_COUNT is a bigint, not a boolean. Deleting multiple language variants
-- must not fail when PostgreSQL tries to coerce a row count greater than one.
create or replace function public.delete_word(p_word_id uuid)
returns boolean
language plpgsql
security definer
set search_path = public
as $$
declare
  v_uid uuid := auth.uid();
  v_deleted bigint;
begin
  if v_uid is null then
    raise exception 'not authenticated' using errcode = '28000';
  end if;
  delete from public.words where id = p_word_id and user_id = v_uid;
  get diagnostics v_deleted = row_count;
  return v_deleted > 0;
end;
$$;

create or replace function public.delete_word_by_text(p_text text, p_src_lang text default 'auto')
returns boolean
language plpgsql
security definer
set search_path = public
as $$
declare
  v_uid uuid := auth.uid();
  v_deleted bigint;
begin
  if v_uid is null then
    raise exception 'not authenticated' using errcode = '28000';
  end if;
  delete from public.words
  where user_id = v_uid
    and lower(regexp_replace(text, '::[A-Za-z_-]+$', '')) = lower(btrim(p_text))
    and (p_src_lang = 'auto' or p_src_lang = '' or src_lang = p_src_lang);
  get diagnostics v_deleted = row_count;
  return v_deleted > 0;
end;
$$;

revoke all on function public.delete_word(uuid) from public, anon;
grant execute on function public.delete_word(uuid) to authenticated;
revoke all on function public.delete_word_by_text(text, text) from public, anon;
grant execute on function public.delete_word_by_text(text, text) to authenticated;
