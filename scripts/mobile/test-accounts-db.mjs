// Disposable in-memory database only. Run with @electric-sql/pglite installed.
import {PGlite} from "@electric-sql/pglite";
import {readFileSync} from "node:fs";
import assert from "node:assert/strict";
const db=new PGlite();
const owner=crypto.randomUUID(), coworker=crypto.randomUUID(), other=crypto.randomUUID();
const shop=crypto.randomUUID(), rival=crypto.randomUUID();
const sql=async statement=>(await db.query(statement)).rows;
const value=async statement=>Object.values((await sql(statement))[0])[0];
const login=async id=>db.exec("reset role; set role authenticated; set app.uid='"+id+"'");
try {
await db.exec(`
 create role authenticated; create role anon; create schema auth; create schema storage;
 create schema wekala_private;
 create table auth.users(id uuid primary key,email text,email_confirmed_at timestamptz,deleted_at timestamptz,banned_until timestamptz);
 create function auth.uid() returns uuid language sql as $$select current_setting('app.uid')::uuid$$;
 create table wekala_private.staff(email text primary key);
 insert into auth.users(id,email,email_confirmed_at) values
 ('${owner}','owner@example.invalid',now()),('${coworker}','coworker@example.invalid',now()),('${other}','other@example.invalid',now());
 insert into wekala_private.staff select email from auth.users;
 create table public.sellers(id uuid primary key default gen_random_uuid(),name text,slug text unique);
 insert into sellers values ('${shop}','A','abc'), ('${rival}','B','def');
 create table public.items(sku text unique,seller_id uuid,name text,color text,size text,price numeric,image_url text,
 status text default 'available', inventory_version integer default 0);
 create table storage.objects(bucket_id text,name text);
 alter table public.items enable row level security;
 alter table storage.objects enable row level security;
 grant usage on schema storage to authenticated;
 grant insert on storage.objects to authenticated;
 grant insert(sku,seller_id,name,color,size,price,image_url) on items to authenticated;
 create function public.is_wekala_staff() returns boolean language sql as $$select false$$;
 create policy staff_intake on items for insert to authenticated with check(public.is_wekala_staff());
`);
await db.exec(readFileSync('scripts/expand-sizes.sql','utf8'));
await db.exec(readFileSync('scripts/accounts.sql','utf8').replace('OWNER_EMAIL_HERE','owner@example.invalid'));
await assert.rejects(sql("insert into auth.users(id,email) values(gen_random_uuid(),'fake@example.invalid')"),{code:"42501"});
await login(owner);
assert.equal((await value("select public.wekala_access()")).kind,"owner");
assert.equal(await value("select public.wekala_appoint('coworker@example.invalid', true)"),true);
await assert.rejects(sql("select public.wekala_appoint('other@example.invalid',true)"),{code:"23505"});
await login(coworker);
await assert.rejects(sql("select public.wekala_appoint('other@example.invalid',true)"),{code:"42501"});
await assert.rejects(sql("select public.wekala_reserve('second@example.invalid','admin',null,null)"),{code:"42501"});
const provision=async(name,kind,seller,store)=>{
 const id=await value(`select public.wekala_reserve('${name}@example.invalid','${kind}',${seller},${store})`);
 await db.exec("reset role");
 await assert.rejects(sql(`insert into auth.users(id,email) values('${id}','wrong@example.invalid')`),{code:"42501"});
 await sql(`insert into auth.users(id,email,email_confirmed_at) values('${id}','${name}@example.invalid',now())`);
 return id;
};
const seller=await provision('seller','shop',"'"+shop+"'","null");
await login(coworker);
const newShop=await provision('new','shop',"null","'Test shop'");
await login(newShop);
assert.ok((await value("select public.wekala_access()")).seller_id);
await login(other);
await assert.rejects(sql("select public.wekala_reserve('staff@example.invalid','staff',null,null)"),{code:"42501"});
await login(seller);
assert.equal(await value("select public.is_wekala_staff()"),false);
await assert.rejects(sql("select public.wekala_reserve('staff@example.invalid','staff',null,null)"),{code:"42501"});
const add=(id,sku)=>sql(`insert into items(seller_id,sku,name,color,size,price,image_url)
 values('${id}','${sku}','Test','Black','M',30,'https://test.supabase.co/storage/v1/object/public/item-images/${id}/${sku}.jpg')`);
await add(shop,'ABC-222222');
await assert.rejects(add(rival,'DEF-222222'),{code:'42501'});
await sql(`insert into storage.objects values('item-images','${shop}/ABC-222222.jpg')`);
await assert.rejects(sql(`insert into storage.objects values('item-images','${rival}/DEF-222222.jpg')`),{code:'42501'});
await login(owner);
await add(rival,'DEF-222222');
await login(seller);
const edit=sku=>value(`select public.edit_inventory_item('${sku}',0,'Jacket','Blue','XXL',50)`);
assert.equal(await edit('ABC-222222'),true);
assert.equal(await edit('ABC-222222'),false);
assert.equal(await edit('DEF-222222'),false);
await login(owner);
assert.equal(await value("select public.wekala_appoint('coworker@example.invalid',false)"),true);
await login(coworker);
await assert.rejects(sql("select public.wekala_reserve('new@example.invalid','staff',null,null)"),{code:"42501"});
console.log('PASS signup, admin slot, demotion, shop creation, scoped photos, inserts, edits and stale writes');
} finally {await db.close();}
