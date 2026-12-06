-- Deleting a word by text silently did nothing for the 15 (of ~400) rows that
-- are stored with a "::lang" tag suffix, because the RPC compared the tag-bearing
-- column against the cleaned text the client sends.
--
-- Match on the text with the suffix stripped, so "Haus::de" is deleted by "Haus".
create or replace function public.delete_word_by_text(p_text text, p_src_lang text default 'auto')
returns boolean
language plpgsql
security definer
set search_path = public
as $$
declare
  v_uid uuid := auth.uid();
  v_deleted boolean := false;
begin
  if v_uid is null then
    raise exception 'not authenticated' using errcode = '28000';
  end if;

  delete from public.words
  where user_id = v_uid
    and lower(regexp_replace(text, '::[A-Za-z_-]+$', '')) = lower(btrim(p_text))
    and (p_src_lang = 'auto' or p_src_lang = '' or src_lang = p_src_lang);

  get diagnostics v_deleted = row_count;
  return v_deleted;
end;
$$;

revoke all on function public.delete_word_by_text(text, text) from public, anon;
grant execute on function public.delete_word_by_text(text, text) to authenticated;
