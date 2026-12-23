-- Existing WekalaOS projects only. Run 01 first. No historical sales are inferred.
begin;
set local lock_timeout = '5s';
do $$
begin
  if to_regprocedure('public.sell_item(text)') is null
     or to_regprocedure('public.is_wekala_staff()') is null
     or exists (select from pg_policies where schemaname='public' and tablename='items'
                and cmd in ('ALL','INSERT') and policyname <> 'staff_intake')
     or not exists (select from pg_policies where schemaname='public' and tablename='items'
                    and policyname='staff_intake' and cmd='INSERT') then
    raise exception 'Verify staff intake and the existing sale functions first.';
  end if;
end $$;

create table public.sales (
  id uuid primary key default gen_random_uuid(),
  item_id uuid not null unique references public.items(id),
  sku text not null,
  seller_id uuid not null references public.sellers(id),
  item_name text not null,
  sale_price numeric(12,2) not null check (sale_price > 0),
  sold_by uuid not null references auth.users(id),
  sold_by_email text,
  payment_method text not null default 'cash'
    check (payment_method in ('cash','card','instapay','other')),
  sold_at timestamptz not null default now()
);

create index sales_sold_at_idx on public.sales (sold_at desc);
create index sales_seller_idx on public.sales (seller_id, sold_at desc);

alter table public.sales enable row level security;
revoke all on public.sales from public, anon, authenticated;
grant select on public.sales to authenticated;
create policy "staff read sales" on public.sales
  for select to authenticated using ((select public.is_wekala_staff()));
-- No insert/update/delete policies: rows are written only by sell_item.

create function public.sell_item(p_sku text, p_payment_method text)
returns boolean
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_item public.items%rowtype;
begin
  if public.is_wekala_staff() is not true then
    raise exception 'Staff access required' using errcode = '42501';
  end if;

  update public.items
     set status = 'sold'
   where sku = p_sku and status = 'available'
  returning * into v_item;

  if not found then
    return false;
  end if;

  insert into public.sales
    (item_id, sku, seller_id, item_name, sale_price, sold_by, sold_by_email, payment_method)
  values
    (v_item.id, v_item.sku, v_item.seller_id, v_item.name, v_item.price,
     auth.uid(), auth.jwt() ->> 'email', p_payment_method);

  return true;
end;
$$;

revoke execute on function public.sell_item(text, text) from public, anon;
grant execute on function public.sell_item(text, text) to authenticated;

-- Keep the original signature and OID. Different argument counts keep RPC resolution unambiguous.
create or replace function public.sell_item(p_sku text)
returns boolean language sql security invoker set search_path = ''
as $$ select public.sell_item(p_sku, 'cash'::text) $$;
revoke execute on function public.sell_item(text) from public, anon;
grant execute on function public.sell_item(text) to authenticated;

create function public.sales_daily(p_from date, p_to date)
returns table (day date, items_sold bigint, revenue numeric)
language sql stable security invoker set search_path = ''
as $$
  select (sold_at at time zone 'Africa/Cairo')::date, count(*), sum(sale_price)
    from public.sales
   where sold_at >= (p_from::timestamp at time zone 'Africa/Cairo')
     and sold_at < ((p_to + 1)::timestamp at time zone 'Africa/Cairo')
   group by 1 order by 1;
$$;

create function public.sales_by_seller(p_from date, p_to date)
returns table (seller_id uuid, seller_name text, items_sold bigint, revenue numeric)
language sql stable security invoker set search_path = ''
as $$
  select s.seller_id, se.name, count(*), sum(s.sale_price)
    from public.sales s join public.sellers se on se.id = s.seller_id
   where s.sold_at >= (p_from::timestamp at time zone 'Africa/Cairo')
     and s.sold_at < ((p_to + 1)::timestamp at time zone 'Africa/Cairo')
   group by 1, 2 order by 4 desc;
$$;

revoke execute on function public.sales_daily(date, date) from public, anon;
revoke execute on function public.sales_by_seller(date, date) from public, anon;
grant execute on function public.sales_daily(date, date) to authenticated;
grant execute on function public.sales_by_seller(date, date) to authenticated;

notify pgrst, 'reload schema';
commit;
