begin;
select plan(18);

insert into auth.users (id, aud, role, email, email_confirmed_at, raw_app_meta_data, raw_user_meta_data, created_at, updated_at)
values ('33333333-3333-3333-3333-333333333333', 'authenticated', 'authenticated', 'cue-res@demo.invalid', now(), '{"provider":"email"}', '{}', now(), now());

insert into public.organizations (id, name, slug, status, is_demo)
values ('5eedc0e0-0000-0000-0000-0000000000d0', 'Cue Result Co', 'cue-result-co', 'active', true);
select public.seed_demo_org('5eedc0e0-0000-0000-0000-0000000000d0', 'full', null);

select ok(
  has_function_privilege('service_role', 'public.run_demo_cue(uuid,text,uuid,text)', 'EXECUTE'),
  'service_role can execute the 4-arg run_demo_cue');

-- artist_accepts_offer: 1 then 0.
select is(
  public.run_demo_cue('5eedc0e0-0000-0000-0000-0000000000d0', 'artist_accepts_offer', null),
  '{"affected":1}'::jsonb, 'artist_accepts_offer first click affects 1');
select is(
  public.run_demo_cue('5eedc0e0-0000-0000-0000-0000000000d0', 'artist_accepts_offer', null),
  '{"affected":0}'::jsonb, 'artist_accepts_offer second click affects 0');

-- run_clock_to_1700: 2 then 0, and sim_now is the staged lapse deadline.
select is(
  public.run_demo_cue('5eedc0e0-0000-0000-0000-0000000000d0', 'run_clock_to_1700', null),
  '{"affected":2}'::jsonb, 'run_clock_to_1700 first click affects 2');
select is(
  public.run_demo_cue('5eedc0e0-0000-0000-0000-0000000000d0', 'run_clock_to_1700', null),
  '{"affected":0}'::jsonb, 'run_clock_to_1700 second click affects 0');
select is(
  (select sim_now from public.demo_state where org_id = '5eedc0e0-0000-0000-0000-0000000000d0'),
  (select (cue_targets->>'lapse_deadline')::timestamptz from public.demo_state where org_id = '5eedc0e0-0000-0000-0000-0000000000d0'),
  'sim_now is cue_targets.lapse_deadline');
select is(
  (select to_char(sim_now at time zone 'Europe/Berlin', 'HH24:MI') from public.demo_state where org_id = '5eedc0e0-0000-0000-0000-0000000000d0'),
  '17:00', 'the demo bar clock reads 17:00 Berlin');

-- drop_notifications: replace, never duplicate; language follows p_lang.
select is(
  public.run_demo_cue('5eedc0e0-0000-0000-0000-0000000000d0', 'drop_notifications', '33333333-3333-3333-3333-333333333333', 'en'),
  '{"affected":3}'::jsonb, 'drop_notifications affects 3');
select public.run_demo_cue('5eedc0e0-0000-0000-0000-0000000000d0', 'drop_notifications', '33333333-3333-3333-3333-333333333333', 'en');
select is(
  (select count(*)::int from public.notifications where user_id = '33333333-3333-3333-3333-333333333333' and type = 'demo_cue'),
  3, 'two EN drops leave exactly 3 rows');
select is(
  (select count(*)::int from public.notifications where user_id = '33333333-3333-3333-3333-333333333333' and type = 'demo_cue' and title = 'Offers lapsed'),
  1, 'EN title Offers lapsed');
select is(
  (select count(*)::int from public.notifications where user_id = '33333333-3333-3333-3333-333333333333' and type = 'demo_cue' and message = 'Two offers lapsed at 17:00.'),
  1, 'EN message: Two offers lapsed at 17:00.');
select public.run_demo_cue('5eedc0e0-0000-0000-0000-0000000000d0', 'drop_notifications', '33333333-3333-3333-3333-333333333333', 'de');
select is(
  (select count(*)::int from public.notifications where user_id = '33333333-3333-3333-3333-333333333333' and type = 'demo_cue' and title = 'Anfragen verfallen'),
  1, 'DE title Anfragen verfallen');
select is(
  (select count(*)::int from public.notifications where user_id = '33333333-3333-3333-3333-333333333333' and type = 'demo_cue' and message = 'Zwei Anfragen sind um 17:00 verfallen.'),
  1, 'DE message: Zwei Anfragen sind um 17:00 verfallen.');
select is(
  (select count(*)::int from public.notifications where user_id = '33333333-3333-3333-3333-333333333333' and type = 'demo_cue'),
  3, 'language switch replaces, still 3 rows');

-- Missing target keys change nothing.
update public.demo_state set cue_targets = '{}'::jsonb where org_id = '5eedc0e0-0000-0000-0000-0000000000d0';
select is(
  public.run_demo_cue('5eedc0e0-0000-0000-0000-0000000000d0', 'fill_date', null),
  '{"affected":0}'::jsonb, 'fill_date with no target affects 0');
select is(
  public.run_demo_cue('5eedc0e0-0000-0000-0000-0000000000d0', 'artist_accepts_offer', null),
  '{"affected":0}'::jsonb, 'artist_accepts_offer with no target affects 0');

-- A missing lapse target changes nothing: a fresh small org whose
-- cue_targets were cleared keeps both staged offers suggested.
insert into public.organizations (id, name, slug, status, is_demo)
values ('5eedc0e0-0000-0000-0000-0000000000d1', 'Cue Result Small', 'cue-result-small', 'active', true);
select public.seed_demo_org('5eedc0e0-0000-0000-0000-0000000000d1', 'small', null);
create temp table small_lapse_targets as
select jsonb_array_elements_text(cue_targets->'lapse_offers')::uuid as id
from public.demo_state where org_id = '5eedc0e0-0000-0000-0000-0000000000d1';
update public.demo_state set cue_targets = '{}'::jsonb where org_id = '5eedc0e0-0000-0000-0000-0000000000d1';
select is(
  public.run_demo_cue('5eedc0e0-0000-0000-0000-0000000000d1', 'run_clock_to_1700', null),
  '{"affected":0}'::jsonb, 'run_clock_to_1700 with no target affects 0');
select is(
  (select count(*)::int from public.bookings where id in (select id from small_lapse_targets) and status = 'suggested'),
  2, 'run_clock_to_1700 with no target leaves the staged offers suggested');

select * from finish();
rollback;
