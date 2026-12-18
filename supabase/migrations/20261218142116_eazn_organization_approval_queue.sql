-- Additive pilot. Do not change the existing direct reviewer workflow.
create table public.eazn_approval_organizations (
 id uuid primary key default gen_random_uuid(),
 name text not null check (length(btrim(name)) between 1 and 100)
);
create table public.eazn_approval_members (
 organization_id uuid not null references public.eazn_approval_organizations(id),
 user_id uuid not null references auth.users(id) on delete cascade,
 role text not null check (role in ('requester','reviewer')),
 primary key (organization_id,user_id)
);
create index eazn_approval_members_by_user on public.eazn_approval_members(user_id,organization_id);
create table public.eazn_team_purchase_requests (
 id uuid primary key,
 organization_id uuid not null references public.eazn_approval_organizations(id),
 requester_id uuid not null default auth.uid() references auth.users(id) on delete cascade,
 item text not null check (length(btrim(item)) between 1 and 160),
 amount numeric not null check (amount > 0 and amount <= 9999999999.99 and scale(amount) <= 2),
 currency text not null check (currency in ('NGN','USD','GBP','EUR')),
 reason text not null check (length(btrim(reason)) between 1 and 1000),
 status text not null default 'pending' check (status in ('pending','approved','declined','needs_info')),
 reviewed_by uuid,
 review_note text not null default '' check (length(review_note)<=1000),
 reviewed_at timestamptz,
 version int not null default 1,
 updated_at timestamptz not null default now(),
 check (reviewed_by is null or reviewed_by <> requester_id),
 check ((status='pending')=(reviewed_by is null)),
 check ((status='pending')=(reviewed_at is null)),
 check (status not in ('needs_info','declined') or length(btrim(review_note))>0)
);
create index eazn_team_requester_recent on public.eazn_team_purchase_requests(requester_id,updated_at desc,id);
create index eazn_team_queue_recent on public.eazn_team_purchase_requests(organization_id,updated_at desc,id) where status='pending';
alter table public.eazn_approval_organizations enable row level security;
alter table public.eazn_approval_members enable row level security;
alter table public.eazn_team_purchase_requests enable row level security;
revoke all on public.eazn_approval_organizations,public.eazn_approval_members,public.eazn_team_purchase_requests from public,anon,authenticated;
grant select on public.eazn_approval_organizations,public.eazn_approval_members,public.eazn_team_purchase_requests to authenticated;
grant insert(id,organization_id,item,amount,currency,reason) on public.eazn_team_purchase_requests to authenticated;
grant update(item,amount,currency,reason,status,reviewed_by,review_note) on public.eazn_team_purchase_requests to authenticated;
grant select,insert,update,delete on public.eazn_approval_organizations,public.eazn_approval_members to service_role;
create policy eazn_approval_own_membership on public.eazn_approval_members for select to authenticated
 using (user_id=(select auth.uid()));
create policy eazn_approval_own_organization on public.eazn_approval_organizations for select to authenticated
 using (exists (select 1 from public.eazn_approval_members m where m.organization_id=id and m.user_id=(select auth.uid())));
create policy eazn_team_purchase_visible on public.eazn_team_purchase_requests for select to authenticated
 using (requester_id=(select auth.uid()) or exists (
  select 1 from public.eazn_approval_members m where m.organization_id=eazn_team_purchase_requests.organization_id
   and m.user_id=(select auth.uid()) and m.role='reviewer'
   and (eazn_team_purchase_requests.status='pending' or eazn_team_purchase_requests.reviewed_by=(select auth.uid()))));
create policy eazn_team_purchase_submit on public.eazn_team_purchase_requests for insert to authenticated
 with check (requester_id=(select auth.uid()) and status='pending' and exists (
  select 1 from public.eazn_approval_members m where m.organization_id=eazn_team_purchase_requests.organization_id
   and m.user_id=(select auth.uid())));
create policy eazn_team_purchase_change on public.eazn_team_purchase_requests for update to authenticated
 using (exists (select 1 from public.eazn_approval_members m
  where m.organization_id=eazn_team_purchase_requests.organization_id and m.user_id=(select auth.uid())
    and ((eazn_team_purchase_requests.requester_id=(select auth.uid()) and eazn_team_purchase_requests.status='needs_info')
      or (m.role='reviewer' and eazn_team_purchase_requests.requester_id<>(select auth.uid()) and eazn_team_purchase_requests.status='pending'))))
 with check (exists (select 1 from public.eazn_approval_members m
  where m.organization_id=eazn_team_purchase_requests.organization_id and m.user_id=(select auth.uid())
    and (eazn_team_purchase_requests.requester_id=(select auth.uid()) or m.role='reviewer')));
create schema if not exists eazn_private;
create function eazn_private.team_purchase_transition() returns trigger
language plpgsql security invoker set search_path='' as $$
declare actor uuid := auth.uid();
begin
 if actor is null then raise exception 'Sign in first.' using errcode='42501'; end if;
 if old.requester_id<>actor and old.status='pending' and new.status in ('approved','declined','needs_info')
   and new.reviewed_by=actor and row(new.item,new.amount,new.currency,new.reason)
      is not distinct from row(old.item,old.amount,old.currency,old.reason)
   and exists(select 1 from public.eazn_approval_members m where m.organization_id=old.organization_id and m.user_id=actor and m.role='reviewer')
 then
   new.reviewed_at:=now();
   new.review_note:=btrim(new.review_note);
 elsif old.requester_id=actor and old.status='needs_info' and new.status='pending'
   and row(new.reviewed_by,new.review_note) is not distinct from row(old.reviewed_by,old.review_note)
   and exists(select 1 from public.eazn_approval_members m where m.organization_id=old.organization_id and m.user_id=actor)
 then
   new.reviewed_at:=null;
   new.reviewed_by:=null;
   new.review_note:='';
 else
   raise exception 'This change is not allowed for this request.' using errcode='42501';
 end if;
 new.version:=old.version+1;
 new.updated_at:=now();
 return new;
end;
$$;
revoke all on function eazn_private.team_purchase_transition() from public,anon,authenticated;
create trigger eazn_team_purchase_transition before update on public.eazn_team_purchase_requests
for each row execute function eazn_private.team_purchase_transition();
