-- One-time migration for the dedicated WekalaOS Supabase project.
-- Run supabase/verify.sql first. Set owner_email to the existing confirmed
-- owner's address. Roll back on any error. Never use the legacy schema.sql.
begin;
create table wekala_private.accounts (
  user_id uuid primary key references auth.users(id) on delete cascade,
  kind text not null check(kind in ('owner','admin','staff','shop')),
  seller_id uuid references public.sellers(id),
  created_by uuid,
  check ((kind = 'shop') = (seller_id is not null))
);
create unique index single_admin_slot on wekala_private.accounts(kind)
  where kind in ('owner','admin');

-- Bind existing active staff to Auth IDs. Emails are never used for ongoing authorization.
insert into wekala_private.accounts(user_id,kind)
  select u.id, 'staff' from auth.users u join wekala_private.staff s on lower(u.email)=s.email
  where u.email_confirmed_at is not null and u.deleted_at is null;

do $$
declare owner_email text := 'OWNER_EMAIL_HERE';
begin
  update wekala_private.accounts a set kind='owner' from auth.users u
    where u.id=a.user_id and lower(u.email)=lower(owner_email)
    and (u.banned_until is null or u.banned_until<now());
  if not found then raise exception 'Owner must be an existing verified staff user'; end if;
  if not exists (select 1 from pg_policies where schemaname='public' and tablename='items'
      and policyname='staff_intake' and cmd='INSERT' and with_check like '%is_wekala_staff%')
    or exists(select 1 from pg_policies where schemaname='public' and tablename='items'
      and cmd in ('ALL','UPDATE','DELETE','INSERT') and policyname<>'staff_intake')
    or not exists(select 1 from pg_class where oid='public.items'::regclass and relrowsecurity)
    or to_regprocedure('public.edit_inventory_item(text,integer,text,text,text,numeric)') is null
    then raise exception 'Check inventory migration and item write policies'; end if;
end $$;

create table wekala_private.pending_accounts (
  requested_id uuid primary key default gen_random_uuid(),
  email text not null, kind text not null, seller_id uuid references public.sellers(id),
  shop_name text, creator uuid not null references auth.users(id) on delete cascade,
  expires_at timestamptz not null default now()+interval '2 minutes'
);
revoke all on wekala_private.accounts, wekala_private.pending_accounts from public,anon,authenticated;

create function public.wekala_access() returns jsonb language sql stable security definer set search_path='' as $$
  select jsonb_build_object('kind',a.kind,'seller_id',a.seller_id)
  from wekala_private.accounts a join auth.users u on u.id=a.user_id
  where u.id=auth.uid() and u.deleted_at is null and u.email_confirmed_at is not null
    and (u.banned_until is null or u.banned_until<now())
$$;
create or replace function public.is_wekala_staff() returns boolean
language sql stable security definer set search_path='' as $$
  select coalesce(public.wekala_access()->>'kind' in ('owner','admin','staff'),false)
$$;

-- Owner may appoint an existing coworker. The unique index also protects concurrent requests.
create function public.wekala_appoint(p_email text, p_promote boolean)
returns boolean language plpgsql security definer set search_path='' as $$
begin
  if (public.wekala_access()->>'kind') is distinct from 'owner' then
    raise insufficient_privilege; end if;
  update wekala_private.accounts a set kind=case when p_promote then 'admin' else 'staff' end
    from auth.users u where u.id=a.user_id and lower(u.email)=lower(trim(p_email))
    and u.deleted_at is null and u.email_confirmed_at is not null
    and a.kind=case when p_promote then 'staff' else 'admin' end;
  return found;
end $$;

-- Only the admin API can specify the new Auth UUID. A normal sign-up cannot
-- choose its UUID, even if someone submits forged profile metadata.
create function public.wekala_reserve(p_email text, p_kind text, p_seller uuid, p_shop text)
returns uuid language plpgsql security definer set search_path='' as $$
declare actor text := public.wekala_access()->>'kind'; result uuid;
begin
  if actor is null or actor not in ('owner','admin') or p_kind is null
     or p_kind not in ('staff','admin','shop') or (p_kind='admin' and actor<>'owner')
     then raise insufficient_privilege; end if;
  if (p_kind='shop' and num_nonnulls(p_seller,p_shop)<>1)
     or (p_kind<>'shop' and num_nonnulls(p_seller,p_shop)<>0)
     or (p_shop is not null and length(trim(p_shop)) not between 1 and 80)
     then raise exception 'Invalid shop'; end if;
  if p_kind='admin' and exists(select 1 from wekala_private.accounts where kind='admin')
    then raise unique_violation; end if;
  delete from wekala_private.pending_accounts where expires_at<=now();
  insert into wekala_private.pending_accounts(email,kind,seller_id,shop_name,creator)
    values(lower(trim(p_email)),p_kind,p_seller,trim(p_shop),auth.uid()) returning requested_id into result;
  return result;
end $$;

create function wekala_private.accept_account() returns trigger language plpgsql
security definer set search_path='' as $$
declare ticket wekala_private.pending_accounts%rowtype;
begin
  delete from wekala_private.pending_accounts where requested_id=new.id
    and email=lower(new.email) and expires_at>now() returning * into ticket;
  if not found then raise insufficient_privilege using message='Admin provisioning required'; end if;
  perform 1 from wekala_private.accounts a join auth.users u on u.id=a.user_id
    where a.user_id=ticket.creator and (a.kind='owner' or (a.kind='admin' and ticket.kind<>'admin'))
    and u.deleted_at is null and u.email_confirmed_at is not null
    and (u.banned_until is null or u.banned_until<now()) for share of a;
  if not found then raise insufficient_privilege; end if;
  if ticket.shop_name is not null then
    insert into public.sellers(name,slug) values(ticket.shop_name, 'shop-'||new.id::text)
      returning id into ticket.seller_id;
  end if;
  insert into wekala_private.accounts(user_id,kind,seller_id,created_by)
    values(new.id,ticket.kind,ticket.seller_id,ticket.creator);
  return new;
end $$;
revoke all on function wekala_private.accept_account() from public,anon,authenticated;
create trigger wekala_admin_only after insert on auth.users
for each row execute function wekala_private.accept_account();

revoke all on function public.wekala_access(),public.wekala_appoint(text,boolean),
 public.wekala_reserve(text,text,uuid,text),public.is_wekala_staff() from public,anon;
grant execute on function public.wekala_access(),public.wekala_appoint(text,boolean),
 public.wekala_reserve(text,text,uuid,text),public.is_wekala_staff() to authenticated;

-- Keep public storefront reads. Shops can insert only for their assigned seller.
create policy shop_intake on public.items for insert to authenticated with check (
  seller_id = ((select public.wekala_access())->>'seller_id')::uuid and status='available'
  and sku ~ '^[A-Z]{3}-[A-HJ-NP-Z2-9]{6}$'
  and price between 0.01 and 99999999.99 and price=round(price,2)
  and size in ('XXS','XS','S','M','L','XL','XXL')
  and length(trim(name)) between 1 and 120 and length(trim(color)) between 1 and 50
  and image_url like 'https://%/storage/v1/object/public/item-images/'||seller_id::text||'/'||sku||'.jpg'
);
create policy shop_photos on storage.objects for insert to authenticated with check (
  bucket_id='item-images' and split_part(name,'/',1)=(select public.wekala_access())->>'seller_id'
  and name ~ '^[a-f0-9-]{36}/[A-Z]{3}-[A-HJ-NP-Z2-9]{6}[.]jpg$'
);
create or replace function public.edit_inventory_item(
  p_sku text, p_version integer, p_name text, p_color text, p_size text, p_price numeric
) returns boolean language plpgsql security definer set search_path = '' as $$
begin
  if public.wekala_access() is null then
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
   where (public.is_wekala_staff() or seller_id=(public.wekala_access()->>'seller_id')::uuid)
     and sku = p_sku and status = 'available' and inventory_version = p_version;
  return found;
end;
$$;
-- Public readiness check contains no user IDs, names or addresses.
create function public.wekala_accounts_ready() returns boolean language sql stable
security definer set search_path='' as $$
  select exists(select 1 from wekala_private.accounts where kind='owner')
    and exists(select 1 from pg_trigger where tgname='wekala_admin_only'
      and tgrelid='auth.users'::regclass and tgenabled in ('O','A'))
$$;
revoke all on function public.wekala_accounts_ready() from public;
grant execute on function public.wekala_accounts_ready() to anon,authenticated;
notify pgrst,'reload schema';
commit;
select kind,count(*) from wekala_private.accounts group by kind;
