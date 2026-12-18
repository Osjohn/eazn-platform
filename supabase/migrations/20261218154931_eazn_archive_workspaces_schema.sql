alter table public.eazn_approval_organizations add column if not exists archived_at timestamptz;
alter table public.eazn_approval_members add column if not exists archived_at timestamptz;
alter policy eazn_approval_own_membership on public.eazn_approval_members
 using (user_id=(select auth.uid()) and archived_at is null);

-- The hosted release also archived a pilot record. No tenant-specific data updates are shipped.
