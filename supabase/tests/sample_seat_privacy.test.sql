-- Shared sample workspace: visitors are private to each other, and a sample seat is never
-- a real admin role (20261203120400_sample_seat_privacy.sql).
--
-- UUID legend (test-only, rolled back):
--   5a3e0000-…-0000000000e1  sample org      5a3e0000-…-0000000000e2  real org
--   5a3e0000-…-0000000000e3  second sample org, where visitor B is the only admin
--   users 5a3e0000-0000-0000-0001-0000000000eN:
--     e1 visitor A (seat, also sole admin of the real org)
--     e2 visitor B (seat only)
--     e3 synthetic sample member (artist, no seat)
--     e4 super-admin

begin;

create extension if not exists pgtap with schema extensions;

select plan(16);

set session_replication_role = replica;
insert into auth.users (id, aud, role, email, email_confirmed_at, raw_app_meta_data, raw_user_meta_data, created_at, updated_at)
values
  ('5a3e0000-0000-0000-0001-0000000000e1','authenticated','authenticated','privacy-visitor-a@example.com',now(),'{"provider":"email"}','{}',now(),now()),
  ('5a3e0000-0000-0000-0001-0000000000e2','authenticated','authenticated','privacy-visitor-b@example.com',now(),'{"provider":"email"}','{}',now(),now()),
  ('5a3e0000-0000-0000-0001-0000000000e3','authenticated','authenticated','privacy-sample-artist@example.com',now(),'{"provider":"email"}','{}',now(),now()),
  ('5a3e0000-0000-0000-0001-0000000000e4','authenticated','authenticated','privacy-super@example.com',now(),'{"provider":"email"}','{}',now(),now());
insert into public.profiles (user_id, display_name) values
  ('5a3e0000-0000-0000-0001-0000000000e1', 'Visitor A'),
  ('5a3e0000-0000-0000-0001-0000000000e2', 'Visitor B'),
  ('5a3e0000-0000-0000-0001-0000000000e3', 'Sample Artist'),
  ('5a3e0000-0000-0000-0001-0000000000e4', 'Super Admin')
on conflict (user_id) do update set display_name = excluded.display_name;
insert into public.platform_admins (user_id) values ('5a3e0000-0000-0000-0001-0000000000e4');
insert into public.organizations (id, name, slug, status)
values ('5a3e0000-0000-0000-0000-0000000000e2', 'Privacy Real Org', 'privacy-real-org-test', 'active');
insert into public.org_memberships (org_id, user_id, role)
values ('5a3e0000-0000-0000-0000-0000000000e2', '5a3e0000-0000-0000-0001-0000000000e1', 'admin');
set session_replication_role = origin;

select set_config('showflow.sample_write', 'on', true);
insert into public.organizations (id, name, slug, status, sample_kind, sample_lang)
values ('5a3e0000-0000-0000-0000-0000000000e1', 'Privacy Sample', 'privacy-sample-test', 'active', 'production', 'de'),
       ('5a3e0000-0000-0000-0000-0000000000e3', 'Privacy Sample 2', 'privacy-sample-2-test', 'active', 'staffing', 'de');
insert into public.org_memberships (org_id, user_id, role, sample_until) values
  ('5a3e0000-0000-0000-0000-0000000000e1', '5a3e0000-0000-0000-0001-0000000000e1', 'admin', now() + interval '1 day'),
  ('5a3e0000-0000-0000-0000-0000000000e1', '5a3e0000-0000-0000-0001-0000000000e2', 'admin', now() + interval '1 day'),
  ('5a3e0000-0000-0000-0000-0000000000e1', '5a3e0000-0000-0000-0001-0000000000e3', 'artist', null),
  ('5a3e0000-0000-0000-0000-0000000000e3', '5a3e0000-0000-0000-0001-0000000000e2', 'admin', now() + interval '1 day');
select set_config('showflow.sample_write', 'off', true);

-- ── Visitor A looks around the sample ───────────────────────────────────────
select set_config('request.jwt.claims', '{"sub":"5a3e0000-0000-0000-0001-0000000000e1","role":"authenticated"}', true);
set local role authenticated;

select is(
  (select count(*)::int from public.list_org_members('5a3e0000-0000-0000-0000-0000000000e1')
    where user_id = '5a3e0000-0000-0000-0001-0000000000e2'),
  0, 'list_org_members hides another visitor');
select is(
  (select string_agg(display_name, ',' order by display_name)
     from public.list_org_members('5a3e0000-0000-0000-0000-0000000000e1')),
  'Sample Artist,Visitor A', 'list_org_members still shows yourself and the sample''s own members');
select is(
  (select count(*)::int from public.org_memberships
    where org_id = '5a3e0000-0000-0000-0000-0000000000e1' and user_id = '5a3e0000-0000-0000-0001-0000000000e2'),
  0, 'org_memberships select hides another visitor''s seat');
select is(
  (select count(*)::int from public.org_memberships where org_id = '5a3e0000-0000-0000-0000-0000000000e1'),
  2, 'org_memberships select shows your own seat and the sample artist');
select is(
  (select count(*)::int from public.profiles where user_id = '5a3e0000-0000-0000-0001-0000000000e2'),
  0, 'profiles select hides another visitor');
select is(
  (select count(*)::int from public.profiles where user_id = '5a3e0000-0000-0000-0001-0000000000e3'),
  1, 'profiles select still shows the sample artist');
select ok(
  not ('Visitor B' = any (array(select public.list_org_admin_names('5a3e0000-0000-0000-0000-0000000000e1')))),
  'list_org_admin_names hides another visitor');
select is(
  (select array_agg(org_id) from public.sole_admin_orgs('5a3e0000-0000-0000-0001-0000000000e1')),
  array['5a3e0000-0000-0000-0000-0000000000e2'::uuid],
  'sole_admin_orgs reports the real org only, never the sample');
reset role;

-- ── Visitor B looks back ────────────────────────────────────────────────────
select set_config('request.jwt.claims', '{"sub":"5a3e0000-0000-0000-0001-0000000000e2","role":"authenticated"}', true);
set local role authenticated;
select is(
  (select count(*)::int from public.list_org_members('5a3e0000-0000-0000-0000-0000000000e1')
    where user_id = '5a3e0000-0000-0000-0001-0000000000e1'),
  0, 'B cannot see A via list_org_members');
select is(
  (select count(*)::int from public.profiles where user_id = '5a3e0000-0000-0000-0001-0000000000e1'),
  0, 'B cannot see A''s profile');
select is(
  (select count(*)::int from public.sole_admin_orgs('5a3e0000-0000-0000-0001-0000000000e2')),
  0, 'a user whose only admin role is a sample seat is sole admin of nothing');
reset role;

-- ── Account anonymization takes the seat along ──────────────────────────────
-- A super-admin anonymizing B: the guard refuses removing someone else's seat, so
-- _anonymize_user_data sets the switch for the seats.
select set_config('request.jwt.claims', '{"sub":"5a3e0000-0000-0000-0001-0000000000e4","role":"authenticated"}', true);
set local role authenticated;
select lives_ok($$ select public.anonymize_user('5a3e0000-0000-0000-0001-0000000000e2') $$,
  'a super-admin can anonymize a user who holds a sample seat');
reset role;
select is(
  (select count(*)::int from public.org_memberships where user_id = '5a3e0000-0000-0000-0001-0000000000e2'),
  0, 'the anonymized user''s seat is gone');
select ok(not public.sample_write_allowed(), 'the switch is back off after anonymization');

-- ── The last visitor can drop their own seat via set_org_member_role ────────
select set_config('request.jwt.claims', '{"sub":"5a3e0000-0000-0000-0001-0000000000e1","role":"authenticated"}', true);
set local role authenticated;
select lives_ok(
  $$ select public.set_org_member_role('5a3e0000-0000-0000-0000-0000000000e1',
       '5a3e0000-0000-0000-0001-0000000000e1', 'admin', 'remove') $$,
  'no last-admin rule inside a sample');
reset role;
select is(
  (select count(*)::int from public.org_memberships
    where org_id = '5a3e0000-0000-0000-0000-0000000000e1' and user_id = '5a3e0000-0000-0000-0001-0000000000e1'),
  0, 'the seat is gone');

select set_config('request.jwt.claims', null, true);
select * from finish();
rollback;
