-- Evidence is saved atomically with the team request and uses its existing row access rules.
alter table public.eazn_team_purchase_requests
 add column supplier_evidence_name text,
 add column supplier_evidence_data bytea,
 add constraint eazn_team_evidence_valid check (
  case
  when supplier_evidence_name is null and supplier_evidence_data is null then true
  when supplier_evidence_name is null or supplier_evidence_data is null then false
  when char_length(supplier_evidence_name) not between 1 and 140
    or supplier_evidence_name ~ '[[:cntrl:]/:*?"<>|]' or position(chr(92) in supplier_evidence_name)>0
    or octet_length(supplier_evidence_data) not between 8 and 2097152 then false
  when lower(supplier_evidence_name) ~ '[.]pdf$' then substring(supplier_evidence_data from 1 for 5)=decode('255044462d','hex')
  when lower(supplier_evidence_name) ~ '[.]png$' then substring(supplier_evidence_data from 1 for 8)=decode('89504e470d0a1a0a','hex')
  when lower(supplier_evidence_name) ~ '[.]jpe?g$' then substring(supplier_evidence_data from 1 for 3)=decode('ffd8ff','hex')
  else false end
 );
grant insert(supplier_evidence_name,supplier_evidence_data), update(supplier_evidence_name,supplier_evidence_data)
 on public.eazn_team_purchase_requests to authenticated;
create function eazn_private.protect_team_approval_evidence() returns trigger
language plpgsql security invoker set search_path='' as $$
begin
 if old.requester_id is distinct from auth.uid()
  and row(new.supplier_evidence_name,new.supplier_evidence_data)
  is distinct from row(old.supplier_evidence_name,old.supplier_evidence_data)
 then raise exception 'Only the requester may change the attachment.' using errcode='42501';
 end if;
 return new;
end;
$$;
revoke all on function eazn_private.protect_team_approval_evidence() from public,anon,authenticated;
create trigger eazn_approval_evidence_immutable_for_reviewer before update of supplier_evidence_name,supplier_evidence_data
 on public.eazn_team_purchase_requests for each row execute function eazn_private.protect_team_approval_evidence();
