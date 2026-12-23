create table eazn_private.google_compose_review_accounts (user_id uuid primary key references auth.users(id) on delete cascade);
alter table eazn_private.google_compose_review_accounts enable row level security;
revoke all on table eazn_private.google_compose_review_accounts from public,anon,authenticated;
create function public.eazn_google_compose_review_allowed(p_user_id uuid) returns boolean language sql stable security definer set search_path='' as $$
 select eazn_private.workspace_allowed(p_user_id) and exists(select 1 from eazn_private.google_compose_review_accounts r where r.user_id=p_user_id)
$$;
revoke all on function public.eazn_google_compose_review_allowed(uuid) from public,anon,authenticated;
grant execute on function public.eazn_google_compose_review_allowed(uuid) to service_role;
