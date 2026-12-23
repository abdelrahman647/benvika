-- Apply separately. Does not change existing items or staff membership.
begin;
set local lock_timeout = '5s';
alter table public.items enable row level security;
drop policy if exists "Anon can insert items" on public.items;
-- Fail closed if the approved staff policy is missing or another write policy exists.
do $$
begin
  if not exists (select from pg_policies where schemaname='public' and tablename='items'
    and policyname='staff_intake' and cmd='INSERT' and with_check like '%is_wekala_staff%')
    or exists (select from pg_policies where schemaname='public' and tablename='items'
      and cmd in ('INSERT','ALL') and policyname <> 'staff_intake') then
    raise exception 'Unexpected inventory policies. Review before applying.';
  end if;
end $$;
commit;
