-- Staffing sample content (20261203120200_seed_staffing_sample.sql).
--
-- UUID legend (test-only, rolled back):
--   5a3e0000-…-0000000000a1  staffing sample org, English
--   5a3e0000-…-0000000000a2  staffing sample org, German
--   5a3e0000-…-0001-…02      the sample artist user

begin;

create extension if not exists pgtap with schema extensions;

select plan(23);

set session_replication_role = replica;
insert into auth.users (id, aud, role, email, email_confirmed_at, raw_app_meta_data, raw_user_meta_data, created_at, updated_at)
values ('5a3e0000-0000-0000-0001-000000000002','authenticated','authenticated','sample-staffing-artist@example.com',now(),'{"provider":"email"}','{}',now(),now());
set session_replication_role = origin;

select set_config('showflow.sample_write', 'on', true);
insert into public.organizations (id, name, slug, org_kind, sample_kind, sample_lang) values
  ('5a3e0000-0000-0000-0000-0000000000a1', 'Crew & Co Event Staffing', 'sample-staffing-en-test', 'staffing', 'staffing', 'en'),
  ('5a3e0000-0000-0000-0000-0000000000a2', 'Crew & Co Event Staffing', 'sample-staffing-de-test', 'staffing', 'staffing', 'de');
insert into public.sample_state (org_id, artist_user_id, artist_name) values
  ('5a3e0000-0000-0000-0000-0000000000a1', '5a3e0000-0000-0000-0001-000000000002', 'Mila Schröder'),
  ('5a3e0000-0000-0000-0000-0000000000a2', '5a3e0000-0000-0000-0001-000000000002', 'Mila Schröder');
select set_config('showflow.sample_write', 'off', true);

select has_function('public', 'seed_staffing_sample', array['uuid', 'text'], 'seed_staffing_sample exists');

select public.reseed_sample_org('5a3e0000-0000-0000-0000-0000000000a1');
select public.reseed_sample_org('5a3e0000-0000-0000-0000-0000000000a2');

select is((select count(*)::int from public.shows where org_id = '5a3e0000-0000-0000-0000-0000000000a1'), 4, '4 shows');
select is((select count(*)::int from public.show_dates where org_id = '5a3e0000-0000-0000-0000-0000000000a1'), 24, '24 show dates');
select is((select count(*)::int from public.artists where org_id = '5a3e0000-0000-0000-0000-0000000000a1'), 16, '16 artists');
select is((select count(*)::int from public.cities where org_id = '5a3e0000-0000-0000-0000-0000000000a1'), 3, '3 cities');
select is(
  (select string_agg(name, ',' order by name) from public.skills where org_id = '5a3e0000-0000-0000-0000-0000000000a1'),
  'Bar staff,Cloakroom,Host,Promoter', 'the four skills');
select is(
  (select count(distinct skill_id)::int from public.show_required_skills where org_id = '5a3e0000-0000-0000-0000-0000000000a1'),
  4, 'every skill is required by a show');
select is(
  (select string_agg(program || '/' || sub_program, ',' order by sort_order) from public.shows
    where org_id = '5a3e0000-0000-0000-0000-0000000000a1'),
  'Messe Berlin/Trade fair,Autohaus Nord/Car launch,Stadtwerke/Summer party,Kongresshaus/Medical congress',
  'clients and events');

select is(
  (select count(*)::int from public.casts where org_id = '5a3e0000-0000-0000-0000-0000000000a1' and auto_kind = 'everyone'), 1,
  'the Everyone team exists');
select is(
  (select count(*)::int from public.cast_members cm join public.casts c on c.id = cm.cast_id
    where c.org_id = '5a3e0000-0000-0000-0000-0000000000a1' and c.auto_kind = 'everyone'), 16,
  'Everyone holds all 16 artists');

select is(
  (select count(*)::int from public.show_dates where org_id = '5a3e0000-0000-0000-0000-0000000000a1' and status = 'fully_filled'),
  16, '16 dates fully filled');
select is(
  (select count(*)::int from public.show_dates where org_id = '5a3e0000-0000-0000-0000-0000000000a1' and status <> 'fully_filled'),
  8, '8 dates with offers out');
select is(
  (select count(distinct show_date_id)::int from public.show_date_offer_tiers
    where org_id = '5a3e0000-0000-0000-0000-0000000000a1' and tier = 1),
  8, 'the 8 open dates have tier 1');
select is(
  (select count(*)::int from public.bookings
    where org_id = '5a3e0000-0000-0000-0000-0000000000a1' and status = 'suggested'
      and offer_expires_at = ((now() at time zone 'Europe/Berlin')::date + 2 + time '17:00') at time zone 'Europe/Berlin'),
  2, '2 offers lapse at 17:00 Berlin the day after tomorrow');

select is(
  (select count(*)::int from public.bookings b join public.artists a on a.id = b.artist_id
    where b.org_id = '5a3e0000-0000-0000-0000-0000000000a1' and a.name = 'Mila Schröder' and b.status = 'suggested'),
  2, 'Mila has 2 open offers');
select is(
  (select count(*)::int from public.bookings b join public.artists a on a.id = b.artist_id
    where b.org_id = '5a3e0000-0000-0000-0000-0000000000a1' and a.name = 'Mila Schröder' and b.status = 'confirmed'),
  1, 'Mila has 1 confirmed booking');
select is(
  (select count(*)::int from public.artists where org_id = '5a3e0000-0000-0000-0000-0000000000a1' and user_id is not null),
  1, 'only the sample artist has a login');
select is(
  (select count(*)::int from public.blocked_dates where org_id = '5a3e0000-0000-0000-0000-0000000000a1'),
  3, '3 blocked dates');

select is(
  (select count(*)::int from public.hire_orders where org_id = '5a3e0000-0000-0000-0000-0000000000a1' and status = 'issued'),
  3, '3 issued hire orders');
select is(
  (select count(*)::int from public.artists
    where org_id = '5a3e0000-0000-0000-0000-0000000000a1' and email not like '%@example.com'),
  0, 'every email is @example.com');

select isnt(
  (select body from public.chat_messages where org_id = '5a3e0000-0000-0000-0000-0000000000a1' limit 1),
  (select body from public.chat_messages where org_id = '5a3e0000-0000-0000-0000-0000000000a2' limit 1),
  'the chat message follows the language');
select is(
  (select string_agg(program, ',' order by sort_order) from public.shows where org_id = '5a3e0000-0000-0000-0000-0000000000a1'),
  (select string_agg(program, ',' order by sort_order) from public.shows where org_id = '5a3e0000-0000-0000-0000-0000000000a2'),
  'show names read the same in both languages');

-- Every active booking is staffed by someone holding a skill the show requires.
select is(
  (select count(*)::int
     from public.bookings b
     join public.show_dates sd on sd.id = b.show_date_id
    where b.org_id in ('5a3e0000-0000-0000-0000-0000000000a1', '5a3e0000-0000-0000-0000-0000000000a2')
      and b.status in ('confirmed', 'suggested', 'soft_booked')
      and not exists (
        select 1
          from public.artist_skills ask
          join public.show_required_skills r on r.skill_id = ask.skill_id
         where ask.artist_id = b.artist_id and r.show_id = sd.show_id)),
  0, 'no booking goes to an artist without a skill the show requires');

select * from finish();
rollback;
