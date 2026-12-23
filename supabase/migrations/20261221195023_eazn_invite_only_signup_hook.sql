create function public.eazn_before_user_created(event jsonb)
returns jsonb
language sql
stable
security definer
set search_path = ''
as $fn$
with applicant as (
  select lower(btrim(coalesce(event #>> '{user,email}', ''))) as email
)
select case when exists (
  select 1 from applicant a
  where a.email <> ''
    and not exists (select 1 from eazn_private.workspace_blocked b where b.email=a.email)
    and (
      exists (select 1 from eazn_private.workspace_approved w where w.email=a.email)
      or exists (
        select 1 from eazn_private.approval_invitations i
        join eazn_private.sponsored_approval_invites sp on sp.invite_id=i.id
        where i.email=a.email and i.expires_at>now()
          and eazn_private.can_sponsor_invite(sp.invited_by,i.organization_id)
      )
    )
) then '{}'::jsonb else jsonb_build_object('error',jsonb_build_object(
  'http_code',403,'message','EazN is invite-only. Use the exact email address approved or invited to EazN.'
)) end
$fn$;
revoke all on function public.eazn_before_user_created(jsonb) from public, anon, authenticated, service_role;
grant execute on function public.eazn_before_user_created(jsonb) to supabase_auth_admin;
