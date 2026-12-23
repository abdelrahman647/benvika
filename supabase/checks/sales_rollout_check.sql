-- Read-only. After step 01 the ledger checks are expected to be false until step 02.
with checks as (
  select 'Only staff intake policy remains for inserts' as name,
         count(*)=1 and bool_and(policyname='staff_intake' and cmd='INSERT'
           and coalesce(with_check like '%is_wekala_staff%',false)) as ok
  from pg_policies where schemaname='public' and tablename='items' and cmd in ('ALL','INSERT')
  union all
  select 'Inventory RLS enabled', relrowsecurity from pg_class where oid='public.items'::regclass
  union all
  select 'Ledger RLS enabled', exists(select from pg_class where oid=to_regclass('public.sales') and relrowsecurity)
  union all
  select 'Ledger read restricted by staff policy', count(*)=1 and bool_and(cmd='SELECT'
    and coalesce(qual like '%is_wekala_staff%',false))
  from pg_policies where schemaname='public' and tablename='sales'
  union all
  select 'Authenticated read grant, no anonymous read or direct client writes',
    has_table_privilege('authenticated',to_regclass('public.sales'),'SELECT')
    and not has_table_privilege('anon',to_regclass('public.sales'),'SELECT,INSERT,UPDATE,DELETE,TRUNCATE')
    and not has_table_privilege('authenticated',to_regclass('public.sales'),'INSERT,UPDATE,DELETE,TRUNCATE')
  union all
  select signature || ' authenticated execution only for app roles',
    has_function_privilege('authenticated',to_regprocedure(signature),'EXECUTE')
    and not has_function_privilege('anon',to_regprocedure(signature),'EXECUTE')
  from (values ('public.sell_item(text)'),('public.sell_item(text,text)'),
               ('public.sales_daily(date,date)'),('public.sales_by_seller(date,date)')) as functions(signature)
)
select name, coalesce(ok,false) as passed from checks order by name;
