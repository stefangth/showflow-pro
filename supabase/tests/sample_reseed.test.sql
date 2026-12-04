-- Shared sample workspace, part 2: sample_state and the nightly reseed
-- (20261203120100_sample_reseed.sql).
--
-- UUID legend (test-only, rolled back):
--   5a3e0000-…-0000000000c1  production sample org
--   5a3e0000-…-0001-…01      the sample artist user

begin;

create extension if not exists pgtap with schema extensions;

select plan(16);

set session_replication_role = replica;
insert into auth.users (id, aud, role, email, email_confirmed_at, raw_app_meta_data, raw_user_meta_data, created_at, updated_at)
values ('5a3e0000-0000-0000-0001-000000000001','authenticated','authenticated','sample-artist@example.com',now(),'{"provider":"email"}','{}',now(),now());
set session_replication_role = origin;

-- Fixtures for a sample org need the write switch (the guard refuses them otherwise).
select set_config('showflow.sample_write', 'on', true);
insert into public.organizations (id, name, slug, sample_kind, sample_lang)
values ('5a3e0000-0000-0000-0000-0000000000c1', 'Sample Production EN', 'sample-production-en-test', 'production', 'en');
insert into public.sample_state (org_id, artist_user_id, artist_name)
values ('5a3e0000-0000-0000-0000-0000000000c1', '5a3e0000-0000-0000-0001-000000000001', 'Lena Hoffmann');
select set_config('showflow.sample_write', 'off', true);

select has_table('public', 'sample_state', 'sample_state exists');
select is(public.sample_seed_version(), 2, 'sample_seed_version is 2');
select is(
  (select relrowsecurity from pg_class where oid = 'public.sample_state'::regclass), true,
  'sample_state has RLS on');
select is(
  (select count(*)::int from pg_policies where schemaname = 'public' and tablename = 'sample_state'), 1,
  'sample_state has exactly one policy');

-- The service-role path runs the reseed.
select public.reseed_sample_org('5a3e0000-0000-0000-0000-0000000000c1');

select is((select count(*)::int from public.show_dates where org_id = '5a3e0000-0000-0000-0000-0000000000c1'), 24, '24 show dates');
select is((select count(*)::int from public.artists where org_id = '5a3e0000-0000-0000-0000-0000000000c1'), 20, '20 artists (16 + 4 in Cast 2)');
select is(
  (select user_id from public.artists where org_id = '5a3e0000-0000-0000-0000-0000000000c1' and name = 'Lena Hoffmann'),
  '5a3e0000-0000-0000-0001-000000000001'::uuid,
  'the named artist is linked to artist_user_id');
select is(
  (select count(*)::int from public.artists where org_id = '5a3e0000-0000-0000-0000-0000000000c1' and user_id is not null), 1,
  'no other artist is linked to a login');
select is(
  (select seeded_on from public.sample_state where org_id = '5a3e0000-0000-0000-0000-0000000000c1'),
  (now() at time zone 'Europe/Berlin')::date, 'seeded_on is the Berlin day');
select is(
  (select seed_version from public.sample_state where org_id = '5a3e0000-0000-0000-0000-0000000000c1'),
  public.sample_seed_version(), 'seed_version is stamped');

select public.reseed_sample_org('5a3e0000-0000-0000-0000-0000000000c1');
select is((select count(*)::int from public.show_dates where org_id = '5a3e0000-0000-0000-0000-0000000000c1'), 24, 'second reseed: still 24 dates');
select is((select count(*)::int from public.artists where org_id = '5a3e0000-0000-0000-0000-0000000000c1'), 20, 'second reseed: still 20 artists');

select is(public.reseed_sample_orgs(false), 0, 'nothing to do when seeded today at the current version');
update public.sample_state set seed_version = 0 where org_id = '5a3e0000-0000-0000-0000-0000000000c1'
  and (select set_config('showflow.sample_write', 'on', true)) = 'on';
select set_config('showflow.sample_write', 'off', true);
select is(public.reseed_sample_orgs(false), 1, 'an outdated seed_version is reseeded');

select ok(
  coalesce(current_setting('showflow.sample_write', true), 'off') <> 'on',
  'the write switch is off again after a reseed');

select ok(
  has_function_privilege('service_role', 'public.reseed_sample_orgs(boolean)', 'execute')
  and not has_function_privilege('authenticated', 'public.reseed_sample_orgs(boolean)', 'execute'),
  'reseed_sample_orgs: service_role only');

select * from finish();
rollback;
