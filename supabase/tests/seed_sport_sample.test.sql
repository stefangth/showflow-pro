-- Sport sample content (20261219120000_sport_samples.sql).
--
-- The English sport sample is a US club (Eastern time, month first, 12 hour, USD); the
-- German one a Hamburg club. Both are provisioned through provision_sample_org and filled
-- through reseed_sample_org, exactly as sample-ops does.
--
-- UUID legend (test-only, rolled back):
--   5a3e0000-…-0002-…01  synthetic login, sport en
--   5a3e0000-…-0002-…02  synthetic login, sport de

begin;

create extension if not exists pgtap with schema extensions;

select plan(53);

set session_replication_role = replica;
insert into auth.users (id, aud, role, email, email_confirmed_at, raw_app_meta_data, raw_user_meta_data, created_at, updated_at)
values
  ('5a3e0000-0000-0000-0002-000000000001','authenticated','authenticated','sample-sport-en-test@example.com',now(),'{"provider":"email"}','{}',now(),now()),
  ('5a3e0000-0000-0000-0002-000000000002','authenticated','authenticated','sample-sport-de-test@example.com',now(),'{"provider":"email"}','{}',now(),now());
set session_replication_role = origin;

-- A local stack may already hold the real sport samples; set them aside (rolled back).
select set_config('showflow.sample_write', 'on', true);
update public.organizations set sample_kind = null, sample_lang = null, slug = slug || '-set-aside' where sample_kind = 'sport';
select set_config('showflow.sample_write', 'off', true);

select has_function('public', 'seed_sport_sample', array['uuid', 'text'], 'seed_sport_sample exists');

create temp table t_org (lang text primary key, id uuid) on commit drop;
insert into t_org
  select 'en', public.provision_sample_org('sport', 'en', '5a3e0000-0000-0000-0002-000000000001', array['booking_flow','hire_orders','run_of_show']);
insert into t_org
  select 'de', public.provision_sample_org('sport', 'de', '5a3e0000-0000-0000-0002-000000000002', array['booking_flow','hire_orders','run_of_show','language_packages']);

-- ── Provisioning ────────────────────────────────────────────────────────────
select is(
  (select name || '|' || org_kind || '|' || time_zone from public.organizations where id = (select id from t_org where lang = 'en')),
  'Riverside Falcons Basketball|sport|America/New_York', 'the US sample: name, kind, Eastern time');
select is(
  (select name || '|' || org_kind || '|' || time_zone from public.organizations where id = (select id from t_org where lang = 'de')),
  'Elbe Falcons Basketball|sport|Europe/Berlin', 'the German sample: name, kind, Berlin time');
select is(
  (select string_agg(s.artist_name, ',' order by t.lang) from public.sample_state s join t_org t on t.id = s.org_id),
  'Lina Berg,Maya Brooks', 'sample person per language (de, en)');
select is(public.sample_available('sport', 'en'), false, 'not available before the first seed');

select public.reseed_sample_org((select id from t_org where lang = 'en'));
select public.reseed_sample_org((select id from t_org where lang = 'de'));

create temp view v_en as select id from t_org where lang = 'en';
create temp view v_de as select id from t_org where lang = 'de';

select is(public.sample_available('sport', 'en'), true, 'the US sample is available once seeded');
select is(public.sample_available('sport', 'de'), true, 'the German sample is available once seeded');

-- ── Catalog ─────────────────────────────────────────────────────────────────
select is((select count(*)::int from public.shows where org_id = (select id from v_en)), 4, '4 events');
select is((select count(*)::int from public.show_dates where org_id = (select id from v_en)), 24, '24 games');
select is((select count(*)::int from public.artists where org_id = (select id from v_en)), 16, '16 contractors');
select is(
  (select string_agg(name, ',' order by name) from public.cities where org_id = (select id from v_en)),
  'Columbus', 'one home city (US)');
select is(
  (select string_agg(name, ',' order by name) from public.cities where org_id = (select id from v_de)),
  'Hamburg', 'one home city (German)');
select is(
  (select string_agg(distinct venue, ',') from public.show_dates where org_id = (select id from v_en)),
  'Riverside Arena', 'every US game is at the home arena');
select is(
  (select string_agg(distinct venue, ',') from public.show_dates where org_id = (select id from v_de)),
  'Hafenarena', 'every German game is at the home arena');
select is(
  (select string_agg(name, ',' order by name) from public.skills where org_id = (select id from v_en)),
  'Anthem singer,Dance team,DJ,Half time act,Mascot,MC', 'the six roles');
select is(
  (select string_agg(name, ',' order by name) from public.skills where org_id = (select id from v_de)),
  'DJ,Halbzeitshow,Hymnengesang,Maskottchen,MC,Tanzteam', 'DE: the six roles in German');
select is(
  (select count(*)::int from public.show_slots sl join public.shows sh on sh.id = sl.show_id
    where sh.org_id = (select id from v_de)
      and sl.name not in ('Hymnengesang','Halbzeitshow','MC','DJ','Maskottchen','Tanzteam')),
  0, 'DE: every slot is named after its German role');
select is(
  (select count(distinct skill_id)::int from public.show_required_skills where org_id = (select id from v_en)),
  6, 'every role is needed by an event');
select is(
  (select string_agg(program || '/' || sub_program, ',' order by sort_order) from public.shows where org_id = (select id from v_en)),
  'Regular season game/2026/27,Theme night/2026/27,Rivalry night/2026/27,Family day/2026/27',
  'US events and season');
select is(
  (select string_agg(program, ',' order by sort_order) from public.shows where org_id = (select id from v_de)),
  'Ligaspiel,Mottoabend,Derbyabend,Familientag', 'German event names');
select is(
  (select string_agg(p.program || ':' || p.n, ',' order by p.program)
     from (select s.program, count(*) as n from public.show_dates d join public.shows s on s.id = d.show_id
            where d.org_id = (select id from v_en) group by s.program) p),
  'Family day:3,Regular season game:12,Rivalry night:3,Theme night:6', 'games per event');

-- ── Rosters ─────────────────────────────────────────────────────────────────
select is(
  (select string_agg(name, ',' order by name) from public.casts where org_id = (select id from v_en)),
  'Guest roster,Main roster', 'US rosters');
select is(
  (select string_agg(name, ',' order by name) from public.casts where org_id = (select id from v_de)),
  'Gastkader,Stammkader', 'German rosters');
select is(
  (select count(*)::int from public.casts where org_id in (select id from t_org) and auto_kind is not null),
  0, 'no automatic Everyone team (sport behaves like production)');
select is(
  (select count(distinct cm.artist_id)::int from public.cast_members cm where cm.org_id = (select id from v_en)),
  16, 'every contractor is on a roster');
select is(
  (select string_agg(c.name || ':' || p.priority, ',' order by p.priority)
     from public.cast_city_priority p join public.casts c on c.id = p.cast_id
    where p.org_id = (select id from v_en)),
  'Main roster:1,Guest roster:2', 'Main roster is first choice, Guest roster second');

-- ── Story ───────────────────────────────────────────────────────────────────
select is(
  (select count(*)::int from public.show_dates where org_id = (select id from v_en) and status = 'fully_filled'),
  16, '16 games fully booked');
select is(
  (select count(distinct show_date_id)::int from public.show_date_offer_tiers where org_id = (select id from v_en) and tier = 1),
  8, 'the 8 open games have tier 1');
select is(
  (select count(*)::int from public.bookings
    where org_id = (select id from v_en) and status = 'suggested'
      and offer_expires_at = ((now() at time zone 'Europe/Berlin')::date + 2 + time '17:00') at time zone 'America/New_York'),
  2, 'US: 2 offers lapse at 17:00 Eastern, two days after the reseed day');
select is(
  (select min(date) from public.show_dates where org_id = (select id from v_en)),
  (now() at time zone 'Europe/Berlin')::date + 3,
  'US: the sample''s day is the reseed''s Berlin date (03:41 UTC is still last evening in New York)');
select is(
  (select count(*)::int from public.bookings
    where org_id = (select id from v_de) and status = 'suggested'
      and offer_expires_at = ((now() at time zone 'Europe/Berlin')::date + 2 + time '17:00') at time zone 'Europe/Berlin'),
  2, 'German: 2 offers lapse at 17:00 Berlin the day after tomorrow');
select is(
  (select min(date) >= (now() at time zone 'America/New_York')::date from public.show_dates where org_id = (select id from v_en)),
  true, 'no US game lies in the past (Eastern today)');
select is(
  (select string_agg(distinct to_char(session_1, 'HH24:MI'), ',') from public.show_dates where org_id = (select id from v_en)),
  '13:00,19:00,19:30', 'tip off times');
select is(
  (select count(*)::int from public.bookings b join public.artists a on a.id = b.artist_id
    where b.org_id = (select id from v_en) and a.name = 'Maya Brooks' and b.status = 'suggested'),
  2, 'Maya has 2 open offers');
select is(
  (select count(*)::int from public.bookings b join public.artists a on a.id = b.artist_id
    where b.org_id = (select id from v_en) and a.name = 'Maya Brooks' and b.status = 'confirmed'),
  1, 'Maya has 1 confirmed game');
select is(
  (select string_agg(a.name, ',' order by a.name desc) from public.artists a where a.org_id in (select id from t_org) and a.user_id is not null),
  'Maya Brooks,Lina Berg', 'only the sample people have a login');
select is(
  (select count(*)::int from public.blocked_dates where org_id = (select id from v_en)),
  3, '3 "can''t make it" days');
select is(
  (select count(*)::int from public.bookings b
     join public.show_dates sd on sd.id = b.show_date_id
    where b.org_id in (select id from t_org)
      and b.status in ('confirmed', 'suggested', 'soft_booked')
      and not exists (
        select 1 from public.artist_skills ask
          join public.show_required_skills r on r.skill_id = ask.skill_id
         where ask.artist_id = b.artist_id and r.show_id = sd.show_id)),
  0, 'no booking goes to a contractor without a role the event needs');
select is(
  (select count(*)::int from public.artists where org_id in (select id from t_org) and email not like '%@example.com'),
  0, 'every email is @example.com');

-- ── Contracts and settings ──────────────────────────────────────────────────
select is(
  (select string_agg(status || ':' || fee_currency, ',') from public.hire_orders where org_id = (select id from v_en)),
  'issued:USD,issued:USD,issued:USD', 'US: 3 issued contracts in USD');
select is(
  (select string_agg(distinct fee_currency, ',') from public.hire_orders where org_id = (select id from v_de)),
  'EUR', 'German contracts in EUR');
select is(
  (select value from public.app_settings where org_id = (select id from v_en) and key = 'org_date_format'),
  '{"clock": "h12", "date_order": "mdy"}'::jsonb, 'US: month first, 12 hour');
select is(
  (select count(*)::int from public.app_settings where org_id = (select id from v_de) and key = 'org_date_format'),
  0, 'German: the default day first, 24 hour');

-- ── Game day rundown ────────────────────────────────────────────────────────
select is(
  (select count(*)::int from public.run_of_show_sheets where org_id in (select id from t_org)),
  48, 'a rundown on every game of both samples');
select is(
  (select count(*)::int from public.run_of_show_rows r join public.run_of_show_sheets s on s.id = r.sheet_id
    where s.org_id = (select id from v_en)),
  24 * 11, '11 rows per rundown');
select is(
  (select string_agg(c->>'label', ',') from public.run_of_show_sheets s, jsonb_array_elements(s.columns) c
    where s.id = (select id from public.run_of_show_sheets where org_id = (select id from v_de) limit 1)),
  'Skript,PA,Licht,Videowand', 'German cue columns, Skript first');
select is(
  (select count(*)::int
     from public.run_of_show_row_artists ra
     join public.run_of_show_rows r on r.id = ra.row_id
     join public.run_of_show_sheets s on s.id = r.sheet_id
    where ra.org_id in (select id from t_org)
      and not exists (select 1 from public.bookings b
                       where b.show_date_id = s.show_date_id and b.artist_id = ra.artist_id and b.status = 'confirmed')),
  0, 'rundown rows link only confirmed contractors');
select is(
  (select max(n)::int from (
     select count(*) as n from public.run_of_show_row_artists ra
       join public.run_of_show_rows r on r.id = ra.row_id
      where ra.org_id in (select id from t_org)
        and r.title in ('National anthem', 'Hymne', 'Starting lineups', 'Vorstellung der Teams', 'Mascot entrance', 'Auftritt Maskottchen')
      group by ra.row_id) x),
  1, 'a role row (anthem, lineups, mascot) names one contractor');
select is(
  (select a.name from public.run_of_show_row_artists ra
     join public.run_of_show_rows r on r.id = ra.row_id
     join public.run_of_show_sheets sh on sh.id = r.sheet_id
     join public.artists a on a.id = ra.artist_id
     join public.bookings b on b.show_date_id = sh.show_date_id and b.artist_id = a.id and b.status = 'confirmed'
     join public.artists p on p.id = b.artist_id and p.name = 'Maya Brooks'
    where r.title = 'National anthem' and sh.org_id = (select id from v_en)),
  'Maya Brooks', 'the sample person sings the anthem on her own game');

-- ── Reseed is repeatable ────────────────────────────────────────────────────
select public.reseed_sample_org((select id from v_en));
select is(
  (select (select count(*) from public.skills where org_id = (select id from v_en))::text || '/'
       || (select count(*) from public.artists where org_id = (select id from v_en)) || '/'
       || (select count(*) from public.show_dates where org_id = (select id from v_en)) || '/'
       || (select count(*) from public.casts where org_id = (select id from v_en))),
  '6/16/24/2', 'a second reseed gives the same catalog (roles reused, nothing doubled)');

-- ── The German roster rename (sport_starter_roster_de) never touches a sample ──
-- Under the switch, choosing German on the US sample matches nothing: the seeded
-- Main roster is not the starter catalog's "Main roster" / "Default roster" pair.
select set_config('showflow.sample_write', 'on', true);
insert into public.app_settings (org_id, key, value) values ((select id from v_en), 'org_language', '"de"');
select set_config('showflow.sample_write', 'off', true);
select is(
  (select string_agg(name, ',' order by name) from public.casts where org_id = (select id from v_en)),
  'Guest roster,Main roster', 'the rename trigger leaves the sample rosters alone');
-- Without the switch the guard refuses the write before the trigger can run.
select throws_ok(
  format($$ insert into public.app_settings (org_id, key, value) values (%L, 'org_language', '"de"') $$, (select id from v_de)),
  'P0001', 'sample_read_only', 'choosing a language on a sample is refused without the switch');

select throws_ok(
  format($$ select public.seed_sport_sample(%L, 'en') $$, (select id from v_en)),
  'P0001', null, 'seed_sport_sample refuses without the write switch');

select * from finish();
rollback;
