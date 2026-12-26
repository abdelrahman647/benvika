-- Run in Supabase SQL Editor. Aggregate sizes only. No customer or object names.
with sizes as (
  select bucket_id, count(*) as objects,
    sum(case when metadata->>'size' ~ '^[0-9]+$' then (metadata->>'size')::bigint end) as bytes,
    count(*) filter(where coalesce(metadata->>'size','') !~ '^[0-9]+$') as missing_size
  from storage.objects group by bucket_id
), metrics as (
  select 'Database (includes indexes and metadata)' as resource,
    null::bigint as entries,pg_database_size(current_database())::numeric as bytes,0::bigint as unknown
  union all
  select 'Table including indexes: '||relname,n_live_tup,pg_total_relation_size(relid),0
  from pg_stat_user_tables where schemaname='public'
  union all
  select 'File bucket: '||bucket_id,objects,bytes,missing_size from sizes
)
select resource, entries, round(bytes/1048576,2) as mib,unknown as objects_without_size
from metrics order by bytes desc nulls last;
