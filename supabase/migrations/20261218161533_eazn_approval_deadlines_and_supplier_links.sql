alter table public.eazn_team_purchase_requests
 add column review_due_date date check (review_due_date between date '2000-01-01' and date '2100-12-31'),
 add column supplier_quote_url text check (
  length(supplier_quote_url)<=2048 and supplier_quote_url !~ '[^!-~]'
  and position(chr(92) in supplier_quote_url)=0
  and supplier_quote_url ~ '^https://(drive\.google\.com|docs\.google\.com|1drv\.ms|onedrive\.live\.com|[a-zA-Z0-9-]+\.sharepoint\.com)/'
 );
grant insert(review_due_date,supplier_quote_url), update(review_due_date,supplier_quote_url)
 on public.eazn_team_purchase_requests to authenticated;
create index eazn_team_pending_review_due on public.eazn_team_purchase_requests(review_due_date,updated_at,id)
 where status='pending';
create function eazn_private.protect_team_approval_details() returns trigger
language plpgsql security invoker set search_path='' as $$
begin
 if old.requester_id is distinct from auth.uid()
 and row(new.review_due_date,new.supplier_quote_url) is distinct from row(old.review_due_date,old.supplier_quote_url)
 then raise exception 'Only the requester may change the due date or quote link.' using errcode='42501';
 end if;
 return new;
end;
$$;
revoke all on function eazn_private.protect_team_approval_details() from public,anon,authenticated;
create trigger eazn_approval_details_immutable_for_reviewer before update on public.eazn_team_purchase_requests
 for each row execute function eazn_private.protect_team_approval_details();
