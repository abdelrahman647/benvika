-- Run once in the WekalaOS Supabase SQL editor after verifying that the
-- permanent Pages project below is yours. Never use a branch preview URL.
begin;
create or replace function public.mobile_release_origin()
returns text language sql stable security invoker set search_path = ''
as $$ select 'https://REPLACE-WITH-YOUR-PROJECT.pages.dev'::text $$;
revoke all on function public.mobile_release_origin() from public;
grant execute on function public.mobile_release_origin() to anon, authenticated;
notify pgrst, 'reload schema';
commit;
select public.mobile_release_origin() as mobile_site;
