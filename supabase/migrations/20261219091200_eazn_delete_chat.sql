begin;
grant delete on public.eazn_web_answers to authenticated;
create policy eazn_web_answers_own_delete on public.eazn_web_answers
  for delete to authenticated using ((select auth.uid()) = user_id);
create function public.eazn_delete_chat(p_thread_id uuid)
returns integer
language plpgsql security invoker set search_path = ''
as $$
declare
  owner_id uuid := auth.uid();
  removed_turns integer;
  removed_web integer;
begin
  if owner_id is null or p_thread_id is null then
    raise exception 'Sign in and choose one chat.' using errcode = '42501';
  end if;
  delete from public.eazn_turns where user_id = owner_id and thread_id = p_thread_id;
  get diagnostics removed_turns = row_count;
  delete from public.eazn_web_answers where user_id = owner_id and thread_id = p_thread_id;
  get diagnostics removed_web = row_count;
  return removed_turns + removed_web;
end;
$$;
revoke all on function public.eazn_delete_chat(uuid) from public, anon;
grant execute on function public.eazn_delete_chat(uuid) to authenticated;
commit;
