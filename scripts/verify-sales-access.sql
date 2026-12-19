-- Read-only supplement to supabase/verify.sql. Returns no sales or staff data.
-- Run before and after the ledger migration. Check inherited and PUBLIC grants too.
with roles as (
  select rolname from pg_roles where rolname in ('anon','authenticated')
), routines as (
  select p.oid, p.oid::regprocedure::text as signature, p.prosecdef
  from pg_proc p join pg_namespace n on n.oid = p.pronamespace
  where n.nspname = 'public'
    and p.proname in ('is_wekala_staff','sell_item','sales_daily','sales_by_seller')
), inventory as (
  select c.oid, c.relname
  from pg_class c join pg_namespace n on n.oid = c.relnamespace
  where n.nspname = 'public' and c.relname in ('items','sellers','sales')
    and c.relkind in ('r','p')
)
select 'routine' as kind, signature as object_name, rolname::text as role_name,
       jsonb_build_object('execute',has_function_privilege(rolname,oid,'EXECUTE'),
                          'security_definer',prosecdef) as details
from routines cross join roles
union all
select 'columns', relname, rolname,
       jsonb_build_object(
         'insert',array_agg(attname order by attnum) filter (where has_column_privilege(rolname,i.oid,attnum,'INSERT')),
         'update',array_agg(attname order by attnum) filter (where has_column_privilege(rolname,i.oid,attnum,'UPDATE')),
         'delete',has_table_privilege(rolname,i.oid,'DELETE'))
from inventory i join pg_attribute a on a.attrelid=i.oid cross join roles
where attnum>0 and not attisdropped
group by i.oid,relname,rolname
union all
select 'constraint', relname, null, jsonb_build_object('definition',pg_get_constraintdef(c.oid))
from inventory i join pg_constraint c on c.conrelid=i.oid
order by 1,2,3;
