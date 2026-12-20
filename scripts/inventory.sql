-- Apply once after sales-rollout. Refresh all registers onto the new POS before editing.
begin;
set local lock_timeout = '5s';
alter table public.items add column inventory_version integer not null default 0;

create function public.edit_inventory_item(
  p_sku text, p_version integer, p_name text, p_color text, p_size text, p_price numeric
) returns boolean language plpgsql security definer set search_path = '' as $$
begin
  if public.is_wekala_staff() is not true then
    raise exception 'Staff access required' using errcode = '42501';
  end if;
  if p_name is null or p_name !~ '[^[:space:]]' or length(trim(p_name)) > 120
     or p_color is null or p_color !~ '[^[:space:]]' or length(trim(p_color)) > 50
     or p_size is null or p_size not in ('XXS','XS','S','M','L','XL','XXL')
     or p_price is null or p_price not between 0.01 and 99999999.99
     or round(p_price,2) <> p_price then
    raise exception 'Invalid item details' using errcode = '22023';
  end if;

  update public.items
     set name = trim(p_name), color = trim(p_color), size = p_size, price = p_price,
         inventory_version = inventory_version + 1
   where sku = p_sku and status = 'available' and inventory_version = p_version;
  return found;
end;
$$;

-- Keep the row locked until the existing atomic sale finishes.
create function public.sell_item(p_sku text, p_payment_method text, p_version integer)
returns boolean language plpgsql security definer set search_path = '' as $$
declare
  current_version integer;
begin
  if public.is_wekala_staff() is not true then
    raise exception 'Staff access required' using errcode = '42501';
  end if;
  select inventory_version into current_version from public.items
    where sku = p_sku and status = 'available' for update;
  if not found then return false; end if;
  if current_version is distinct from p_version then
    raise exception 'Item changed. Scan again to confirm the new details.';
  end if;
  return public.sell_item(p_sku, p_payment_method);
end;
$$;

revoke execute on function public.edit_inventory_item(text,integer,text,text,text,numeric),
  public.sell_item(text,text,integer) from public, anon;
grant execute on function public.edit_inventory_item(text,integer,text,text,text,numeric),
  public.sell_item(text,text,integer) to authenticated;
notify pgrst, 'reload schema';
commit;
