-- Shared sample workspace: provision_sample_org (20261203120500_sample_reseed_cron.sql).
-- UUID legend (test-only): 5a3e0000-…-0001-…0f  synthetic artist user

begin;

create extension if not exists pgtap with schema extensions;

select plan(12);

set session_replication_role = replica;
insert into auth.users (id, aud, role, email, email_confirmed_at, raw_app_meta_data, raw_user_meta_data, created_at, updated_at)
values ('5a3e0000-0000-0000-0001-00000000000f','authenticated','authenticated','sample-production-en@example.com',now(),'{"provider":"email"}','{}',now(),now());
set session_replication_role = origin;

select is(has_function_privilege('service_role', 'public.provision_sample_org(text,text,uuid,text[])', 'execute'), true, 'service_role can execute');
select is(has_function_privilege('authenticated', 'public.provision_sample_org(text,text,uuid,text[])', 'execute'), false, 'authenticated cannot execute');
select is(has_function_privilege('anon', 'public.provision_sample_org(text,text,uuid,text[])', 'execute'), false, 'anon cannot execute');

select set_config('showflow.sample_write', 'off', true);
create temp table t_org as
  select public.provision_sample_org('production', 'en', '5a3e0000-0000-0000-0001-00000000000f', array['booking_flow','hire_orders']) as id;

select is((select count(*)::int from public.organizations o join t_org t on t.id = o.id
            where o.name = 'Theater am Ring' and o.sample_kind = 'production' and o.sample_lang = 'en'
              and o.org_kind = 'production' and o.status = 'active'), 1, 'org row created');
select is((select count(*)::int from public.org_entitlements e join t_org t on t.id = e.org_id where e.enabled), 2, 'entitlements enabled');
select is((select role::text from public.org_memberships m join t_org t on t.id = m.org_id
            where m.user_id = '5a3e0000-0000-0000-0001-00000000000f'), 'artist', 'artist membership');
select is((select artist_name from public.sample_state s join t_org t on t.id = s.org_id), 'Lena Hoffmann', 'sample_state row');
select is(coalesce(current_setting('showflow.sample_write', true), ''), 'off', 'switch restored');
select is((select (m.sample_until is null) from public.org_memberships m join t_org t on t.id = m.org_id limit 1), true, 'synthetic seat is not a visitor seat');

select throws_ok(
  $$select public.provision_sample_org('production', 'en', '5a3e0000-0000-0000-0001-00000000000f')$$,
  'provision_sample_org refused: a production en sample already exists', 'refuses an existing pair');
select throws_ok(
  $$select public.provision_sample_org('bogus', 'en', '5a3e0000-0000-0000-0001-00000000000f')$$,
  'provision_sample_org refused: unknown kind bogus', 'refuses an unknown kind');
select is((select count(*)::int from cron.job where jobname = 'sample-reseed' and schedule = '41 3 * * *'), 1, 'cron scheduled');

select * from finish();
rollback;
