create table public.eazn_purchase_requests (
  id uuid primary key,
  requester_id uuid not null default auth.uid() references auth.users(id) on delete cascade,
  reviewer_id uuid not null references auth.users(id) on delete cascade,
  item text not null check (char_length(btrim(item)) between 1 and 160),
  amount numeric not null check (amount > 0 and amount <= 9999999999.99 and scale(amount) <= 2),
  currency text not null check (currency in ('NGN','USD','GBP','EUR')),
  reason text not null check (char_length(btrim(reason)) between 1 and 1000),
  status text not null default 'pending' check (status in ('pending','approved','declined','needs_info')),
  review_note text not null default '' check (char_length(review_note) <= 1000),
  reviewed_at timestamptz,
  version integer not null default 1,
  updated_at timestamptz not null default now(),
  check (requester_id <> reviewer_id),
  check ((status = 'pending') = (reviewed_at is null)),
  check (status not in ('declined','needs_info') or length(btrim(review_note)) > 0)
);
create index eazn_purchase_requester_recent on public.eazn_purchase_requests(requester_id, updated_at desc, id);
create index eazn_purchase_reviewer_recent on public.eazn_purchase_requests(reviewer_id, updated_at desc, id);
alter table public.eazn_purchase_requests enable row level security;
revoke all on public.eazn_purchase_requests from public, anon, authenticated;
grant select on public.eazn_purchase_requests to authenticated;
grant insert (id,reviewer_id,item,amount,currency,reason) on public.eazn_purchase_requests to authenticated;
grant update (status,review_note,item,amount,currency,reason) on public.eazn_purchase_requests to authenticated;

create policy purchase_participants_read on public.eazn_purchase_requests for select to authenticated
  using ((select auth.uid()) in (requester_id,reviewer_id));
create policy purchase_requester_submit on public.eazn_purchase_requests for insert to authenticated
  with check ((select auth.uid()) = requester_id and status='pending');
create policy purchase_participants_change on public.eazn_purchase_requests for update to authenticated
  using ((select auth.uid()) in (requester_id,reviewer_id))
  with check ((select auth.uid()) in (requester_id,reviewer_id));

create function public.eazn_purchase_transition() returns trigger
language plpgsql security invoker set search_path = '' as $$
declare actor uuid := auth.uid();
begin
  if actor = old.reviewer_id and old.status = 'pending'
     and new.status in ('approved','declined','needs_info')
     and row(new.item,new.amount,new.currency,new.reason) is not distinct from row(old.item,old.amount,old.currency,old.reason)
  then
    new.reviewed_at := now();
    new.review_note := btrim(new.review_note);
  elsif actor = old.requester_id and old.status = 'needs_info' and new.status = 'pending'
     and new.review_note is not distinct from old.review_note
  then
    new.reviewed_at := null;
    new.review_note := '';
  else
    raise exception 'This change is not allowed for the current request state.' using errcode = '42501';
  end if;
  new.version := old.version + 1;
  new.updated_at := now();
  return new;
end;
$$;
revoke all on function public.eazn_purchase_transition() from public, anon, authenticated;
create trigger eazn_purchase_transition before update on public.eazn_purchase_requests
  for each row execute function public.eazn_purchase_transition();
