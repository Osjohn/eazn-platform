create or replace function public.eazn_manage_approval_members(p_actor uuid,p_cmd text,p_data jsonb)
returns jsonb language plpgsql security invoker set search_path='' as $$
declare allowed boolean; result jsonb;
begin
 if p_cmd in ('create','list') then
  select not(coalesce(bool_or(role='requester'),false) and not coalesce(bool_or(role='reviewer'),false))
  into allowed from public.eazn_approval_members where user_id=p_actor and archived_at is null;
  if p_cmd='create' and not allowed then
   return jsonb_build_object('error','Requester accounts can’t create approval workspaces.');
  end if;
 end if;
 result:=eazn_private.manage_approval_members(p_actor,p_cmd,p_data);
 if p_cmd='list' and not (result ? 'error') then
  return result || jsonb_build_object('can_create_workspace',allowed);
 end if;
 return result;
end $$;
revoke all on function public.eazn_manage_approval_members(uuid,text,jsonb) from public,anon,authenticated;
grant execute on function public.eazn_manage_approval_members(uuid,text,jsonb) to service_role;
