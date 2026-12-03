-- Shared sample workspace, part 4: opening and leaving a sample
-- (20261203120300_sample_seats.sql).
--
-- UUID legend (test-only, rolled back):
--   5a3e0000-…-0000000000d1  real staffing org     -000000000d2 sample production EN
--   5a3e0000-…-0000000000d3  sample staffing EN    -000000000d4 sample staffing DE
--   users 5a3e0000-0000-0000-0001-…: 01 producer, 02 artist, 03 super-admin, 04 outsider

begin;

create extension if not exists pgtap with schema extensions;

select plan(24);

set session_replication_role = replica;
insert into auth.users (id, aud, role, email, email_confirmed_at, raw_app_meta_data, raw_user_meta_data, created_at, updated_at)
values
  ('5a3e0000-0000-0000-0001-000000000001','authenticated','authenticated','seat-producer@example.com',now(),'{"provider":"email"}','{}',now(),now()),
  ('5a3e0000-0000-0000-0001-000000000002','authenticated','authenticated','seat-artist@example.com',now(),'{"provider":"email"}','{}',now(),now()),
  ('5a3e0000-0000-0000-0001-000000000003','authenticated','authenticated','seat-super@example.com',now(),'{"provider":"email"}','{}',now(),now()),
  ('5a3e0000-0000-0000-0001-000000000004','authenticated','authenticated','seat-outsider@example.com',now(),'{"provider":"email"}','{}',now(),now());
insert into public.organizations (id, name, slug, status, org_kind)
values ('5a3e0000-0000-0000-0000-0000000000d1', 'Seat Real Staffing', 'seat-real-staffing-test', 'active', 'staffing');
insert into public.org_memberships (org_id, user_id, role) values
  ('5a3e0000-0000-0000-0000-0000000000d1', '5a3e0000-0000-0000-0001-000000000001', 'producer'),
  ('5a3e0000-0000-0000-0000-0000000000d1', '5a3e0000-0000-0000-0001-000000000002', 'artist');
insert into public.platform_admins (user_id) values ('5a3e0000-0000-0000-0001-000000000003');
set session_replication_role = origin;

select set_config('showflow.sample_write', 'on', true);
insert into public.organizations (id, name, slug, status, sample_kind, sample_lang) values
  ('5a3e0000-0000-0000-0000-0000000000d2', 'Sample Production EN', 'seat-sample-prod-en-test', 'active', 'production', 'en'),
  ('5a3e0000-0000-0000-0000-0000000000d3', 'Sample Staffing EN', 'seat-sample-staff-en-test', 'active', 'staffing', 'en'),
  ('5a3e0000-0000-0000-0000-0000000000d4', 'Sample Staffing DE', 'seat-sample-staff-de-test', 'active', 'staffing', 'de');
insert into public.shows (id, program, sub_program, org_id)
values ('5a3e0000-0000-0000-0002-0000000000d3', 'theatre', 'musical', '5a3e0000-0000-0000-0000-0000000000d3');
insert into public.show_dates (id, show_id, date, session_1, org_id)
values ('5a3e0000-0000-0000-0003-0000000000d3', '5a3e0000-0000-0000-0002-0000000000d3', '2099-07-01', '19:00'::time, '5a3e0000-0000-0000-0000-0000000000d3');
insert into public.sample_state (org_id, artist_user_id, artist_name)
values ('5a3e0000-0000-0000-0000-0000000000d3', '5a3e0000-0000-0000-0001-000000000002', 'Sample Artist');
select set_config('showflow.sample_write', 'off', true);

-- Grants
select ok(has_function_privilege('authenticated', 'public.open_sample(uuid,text)', 'execute'), 'authenticated can open_sample');
select ok(not has_function_privilege('anon', 'public.open_sample(uuid,text)', 'execute'), 'anon cannot open_sample');
select ok(has_function_privilege('authenticated', 'public.leave_sample()', 'execute'), 'authenticated can leave_sample');
select ok(has_function_privilege('authenticated', 'public.sample_info(uuid)', 'execute'), 'authenticated can sample_info');
select ok(not has_function_privilege('authenticated', 'public.cleanup_sample_seats()', 'execute'), 'authenticated cannot cleanup_sample_seats');
select ok(has_function_privilege('service_role', 'public.cleanup_sample_seats()', 'execute'), 'service_role can cleanup_sample_seats');

-- Artist is refused
select set_config('request.jwt.claims', '{"sub":"5a3e0000-0000-0000-0001-000000000002","role":"authenticated"}', true);
set local role authenticated;
select throws_ok(
  $$ select public.open_sample('5a3e0000-0000-0000-0000-0000000000d1', 'en') $$,
  null, null, 'an artist cannot open a sample');
reset role;

-- Producer opens
select set_config('request.jwt.claims', '{"sub":"5a3e0000-0000-0000-0001-000000000001","role":"authenticated"}', true);
set local role authenticated;
select is(public.open_sample('5a3e0000-0000-0000-0000-0000000000d1', 'en'),
  '5a3e0000-0000-0000-0000-0000000000d3'::uuid, 'producer of a staffing org gets the staffing sample');
select is(public.open_sample('5a3e0000-0000-0000-0000-0000000000d1', 'de'),
  '5a3e0000-0000-0000-0000-0000000000d4'::uuid, 'second call with another language switches to the DE sample');
select is(public.open_sample('5a3e0000-0000-0000-0000-0000000000d1', 'fr'),
  '5a3e0000-0000-0000-0000-0000000000d3'::uuid, 'an unknown language falls back to en');
select is(
  (select count(*)::int from public.org_memberships
    where user_id = '5a3e0000-0000-0000-0001-000000000001' and sample_until is not null),
  1, 'exactly one sample seat remains');
select ok(
  (select sample_until > now() + interval '23 hours' from public.org_memberships
    where user_id = '5a3e0000-0000-0000-0001-000000000001' and sample_until is not null),
  'seat lasts about a day');
select is((select count(*)::int from public.show_dates where org_id = '5a3e0000-0000-0000-0000-0000000000d3'),
  1, 'caller can read the sample show dates');
select throws_ok(
  $$ insert into public.shows (program, sub_program, org_id) values ('theatre', 'drama', '5a3e0000-0000-0000-0000-0000000000d3') $$,
  'P0001', 'sample_read_only', 'insert into the sample still throws');
select is((select artist_user_id from public.sample_info('5a3e0000-0000-0000-0000-0000000000d3')),
  '5a3e0000-0000-0000-0001-000000000002'::uuid, 'sample_info returns the artist user id to a member');
reset role;

select ok(
  (select sample_opened_at is not null from public.organizations where id = '5a3e0000-0000-0000-0000-0000000000d1'),
  'sample_opened_at set on the real org');

-- Unchanged by a second call
update public.organizations set sample_opened_at = '2020-01-01' where id = '5a3e0000-0000-0000-0000-0000000000d1';
select set_config('request.jwt.claims', '{"sub":"5a3e0000-0000-0000-0001-000000000001","role":"authenticated"}', true);
set local role authenticated;
select public.open_sample('5a3e0000-0000-0000-0000-0000000000d1', 'en');
reset role;
select is(
  (select sample_opened_at from public.organizations where id = '5a3e0000-0000-0000-0000-0000000000d1'),
  '2020-01-01'::timestamptz, 'sample_opened_at is not overwritten by a second call');

-- sample_info for a non-member returns nothing
select set_config('request.jwt.claims', '{"sub":"5a3e0000-0000-0000-0001-000000000004","role":"authenticated"}', true);
set local role authenticated;
select is((select count(*)::int from public.sample_info('5a3e0000-0000-0000-0000-0000000000d3')), 0,
  'sample_info returns nothing to a non-member');
reset role;

-- leave_sample
select set_config('request.jwt.claims', '{"sub":"5a3e0000-0000-0000-0001-000000000001","role":"authenticated"}', true);
set local role authenticated;
select public.leave_sample();
reset role;
select is((select count(*)::int from public.org_memberships
  where user_id = '5a3e0000-0000-0000-0001-000000000001' and sample_until is not null), 0,
  'leave_sample removes the seat');

-- cleanup
select set_config('showflow.sample_write', 'on', true);
insert into public.org_memberships (org_id, user_id, role, sample_until)
values ('5a3e0000-0000-0000-0000-0000000000d3', '5a3e0000-0000-0000-0001-000000000004', 'admin', now() - interval '1 hour');
select set_config('showflow.sample_write', 'off', true);
select is(public.cleanup_sample_seats(), 1, 'cleanup_sample_seats removes the expired seat and returns 1');

-- super-admin (not a member of d1: opening "from" d1 must not stamp d1's funnel)
update public.organizations set sample_opened_at = null where id = '5a3e0000-0000-0000-0000-0000000000d1';
select set_config('request.jwt.claims', '{"sub":"5a3e0000-0000-0000-0001-000000000003","role":"authenticated"}', true);
set local role authenticated;
select lives_ok($$ select public.open_sample('5a3e0000-0000-0000-0000-0000000000d1', 'en') $$,
  'a super-admin can open a sample');
select lives_ok($$ select public.leave_sample() $$, 'a super-admin can leave a sample');
reset role;
select is(
  (select sample_opened_at from public.organizations where id = '5a3e0000-0000-0000-0000-0000000000d1'),
  null, 'a super-admin opening from a foreign org does not stamp it');
select ok(public.is_super_admin('5a3e0000-0000-0000-0001-000000000003'), 'super-admin keeps is_super_admin');

select * from finish();
rollback;
