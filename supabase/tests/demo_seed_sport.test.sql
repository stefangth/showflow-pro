-- Sport demo seed (20261221022127_demo_seed_sport.sql).
--   * seed_demo_org gives a sport demo org the sport season, never the theatre one
--   * English is the Columbus club, German the Hamburg club; the org keeps its date format
--   * every game has the 11 row game day rundown
--   * the rundown has a Script column after Title, shown while calling, with seven lines
--   * demo_state carries the four cue targets, and every cue works on them
--   * the rep plays the sample person: linked artist, artist role
--   * a theatre demo org still gets the theatre season
--   * wipe + seed runs again cleanly, twice
--   * the season refuses an org that is neither a sport sample nor a sport demo
begin;
select plan(41);

-- ── Fixtures ────────────────────────────────────────────────────────────────
insert into auth.users (id, aud, role, email, email_confirmed_at, raw_app_meta_data, raw_user_meta_data, created_at, updated_at)
values ('5d0e0000-0000-4000-8000-000000000101', 'authenticated', 'authenticated', 'sport-demo-actor@demo.invalid', now(), '{"provider":"email"}', '{}', now(), now());

insert into public.organizations (id, name, slug, status, is_demo, org_kind) values
  ('5d0e0000-0000-4000-8000-000000002001', 'Sport Demo EN', 'sport-demo-en', 'active', true, 'sport'),
  ('5d0e0000-0000-4000-8000-000000002002', 'Sport Demo DE', 'sport-demo-de', 'active', true, 'sport'),
  ('5d0e0000-0000-4000-8000-000000002003', 'Theatre Demo', 'theatre-demo', 'active', true, 'production'),
  ('5d0e0000-0000-4000-8000-000000002004', 'Sport Not Demo', 'sport-not-demo', 'active', false, 'sport');

insert into public.org_memberships (org_id, user_id, role)
values ('5d0e0000-0000-4000-8000-000000002001', '5d0e0000-0000-4000-8000-000000000101', 'admin');

insert into public.org_entitlements (org_id, feature, enabled) values
  ('5d0e0000-0000-4000-8000-000000002001', 'hire_orders', true),
  ('5d0e0000-0000-4000-8000-000000002002', 'hire_orders', true),
  ('5d0e0000-0000-4000-8000-000000002003', 'hire_orders', true);

select public.seed_demo_org('5d0e0000-0000-4000-8000-000000002001', 'full', '5d0e0000-0000-4000-8000-000000000101', 'en');
select public.seed_demo_org('5d0e0000-0000-4000-8000-000000002002', 'small', null, 'de');
select public.seed_demo_org('5d0e0000-0000-4000-8000-000000002003', 'full', null, 'en');

create temp view v_en as select '5d0e0000-0000-4000-8000-000000002001'::uuid as id;

-- ── The sport season, not the theatre one ──────────────────────────────────
select is((select count(*)::int from public.shows where org_id = (select id from v_en)), 4, 'EN: 4 events');
select is((select count(*)::int from public.show_dates where org_id = (select id from v_en)), 24, 'EN: 24 games');
select is((select count(*)::int from public.artists where org_id = (select id from v_en)), 16, 'EN: 16 contractors');
select is(
  (select string_agg(name, ',' order by name) from public.cities where org_id = (select id from v_en)),
  'Columbus', 'EN: the Columbus club');
select is(
  (select string_agg(name, ',' order by name) from public.cities where org_id = '5d0e0000-0000-4000-8000-000000002002'),
  'Hamburg', 'DE: the Hamburg club, also for the small volume');
select is(
  (select count(*)::int from public.shows where org_id in ('5d0e0000-0000-4000-8000-000000002001', '5d0e0000-0000-4000-8000-000000002002')
     and program in ('Carmen', 'Faust', 'Hamlet', 'Macbeth', 'Cabaret', 'La Bohème')),
  0, 'no theatre show in a sport demo');
select is(
  (select string_agg(name, ',' order by name) from public.casts where org_id = (select id from v_en)),
  'Guest roster,Main roster', 'EN: main and guest roster');
select is(
  (select string_agg(distinct fee_currency, ',') from public.hire_orders where org_id = (select id from v_en)),
  'USD', 'EN: contracts in USD');
select is(
  (select count(*)::int from public.hire_orders where org_id = (select id from v_en) and order_no like 'HO-DEMO-%'),
  3, 'EN: three demo contracts, numbered HO-DEMO');
select is(
  (select count(*)::int from public.app_settings where org_id = (select id from v_en) and key = 'org_date_format'),
  0, 'the demo org keeps its own date format');

-- ── Game day rundown ────────────────────────────────────────────────────────
select is(
  (select count(*)::int from public.run_of_show_sheets where org_id = (select id from v_en)),
  24, 'every game has a rundown');
select is(
  (select count(*)::int from public.run_of_show_sheets s where s.org_id = (select id from v_en)
     and (select count(*) from public.run_of_show_rows r where r.sheet_id = s.id) <> 11),
  0, 'every rundown has the 11 game day rows');
select is(
  (select count(*)::int from public.run_of_show_sheets s where s.org_id = (select id from v_en)
     and s.columns->0->>'key' = 'script' and s.columns->0->>'label' = 'Script'
     and s.column_order = '["time","duration","title","script","artists"]'::jsonb
     and s.live_notes_column = 'script'),
  24, 'every rundown has Script after Title, shown while calling');
select is(
  (select count(*)::int from public.run_of_show_rows r join public.run_of_show_sheets s on s.id = r.sheet_id
    where s.org_id = (select id from v_en) and coalesce(r.cells->>'script', '') <> ''),
  24 * 7, 'seven script lines per rundown');
select is(
  (select r.cells->>'script' from public.run_of_show_rows r join public.run_of_show_sheets s on s.id = r.sheet_id
    where s.org_id = (select id from v_en) and r.title = 'Doors open, warm up music' limit 1),
  'Hello and welcome to Riverside Arena. Tip off is in about 25 minutes. Grab your seats and get ready.',
  'the welcome line names the venue');
select is(
  (select s.columns->0->>'label' from public.run_of_show_sheets s
    where s.org_id = '5d0e0000-0000-4000-8000-000000002002' limit 1),
  'Skript', 'DE: the column is Skript');

-- ── The rep plays the sample person ─────────────────────────────────────────
select is(
  (select name from public.artists where org_id = (select id from v_en) and user_id = '5d0e0000-0000-4000-8000-000000000101'),
  'Maya Brooks', 'the rep is linked to the sample person');
select ok(
  exists (select 1 from public.org_memberships where org_id = (select id from v_en)
            and user_id = '5d0e0000-0000-4000-8000-000000000101' and role = 'artist'),
  'the rep has the artist role');
select is(
  (select count(*)::int from public.bookings b join public.artists a on a.id = b.artist_id
     where b.org_id = (select id from v_en) and a.name = 'Maya Brooks' and b.status = 'suggested'),
  2, 'the sample person has two open offers');

-- ── Cue targets ─────────────────────────────────────────────────────────────
select is(
  (select array_agg(k order by k) from public.demo_state, jsonb_object_keys(cue_targets) k where org_id = (select id from v_en)),
  array['artist_accepts_offer', 'fill_date', 'lapse_deadline', 'lapse_offers'], 'demo_state has the four cue targets');
select is(
  (select a.name || '|' || b.status from public.demo_state d
     join public.bookings b on b.id = (d.cue_targets->>'artist_accepts_offer')::uuid
     join public.artists a on a.id = b.artist_id where d.org_id = (select id from v_en)),
  'Aaliyah Price|suggested', 'the accept target is Aaliyah Price''s open offer');
select is(
  (select a.name from public.demo_state d
     join public.bookings b on b.id = (d.cue_targets->>'artist_accepts_offer')::uuid
     join public.artists a on a.id = b.artist_id where d.org_id = '5d0e0000-0000-4000-8000-000000002002'),
  'Ben Schuster', 'DE: the accept target is Ben Schuster');
select is(
  (select jsonb_array_length(cue_targets->'lapse_offers') from public.demo_state where org_id = (select id from v_en)),
  2, 'two offers lapse at 17:00');
select is(
  (select d.status from public.demo_state ds join public.show_dates d on d.id = (ds.cue_targets->>'fill_date')::uuid
     where ds.org_id = (select id from v_en)),
  'partially_filled', 'the fill target is partially filled');

-- ── Every cue works ─────────────────────────────────────────────────────────
select is(
  (public.run_demo_cue((select id from v_en), 'artist_accepts_offer', null, 'en') ->> 'affected')::int,
  1, 'Artist accepts promotes the offer');
select is(
  (public.run_demo_cue((select id from v_en), 'run_clock_to_1700', null, 'en') ->> 'affected')::int,
  2, 'Run clock to 17:00 lapses both offers');
select is(
  (public.run_demo_cue((select id from v_en), 'drop_notifications', '5d0e0000-0000-4000-8000-000000000101', 'en') ->> 'affected')::int,
  3, 'Drop notifications lands three');
select is(
  (select string_agg(message, '|' order by title) from public.notifications
     where org_id = (select id from v_en) and type = 'demo_cue'),
  'A contract is ready to issue.|Aaliyah Price said yes.|Two offers lapsed at 17:00.',
  'the bell names Aaliyah and says contract');
select ok(
  (public.run_demo_cue((select id from v_en), 'fill_date', null, 'en') ->> 'affected')::int > 0,
  'Fill the date books the open roles');
select is(
  (select d.status from public.demo_state ds join public.show_dates d on d.id = (ds.cue_targets->>'fill_date')::uuid
     where ds.org_id = (select id from v_en)),
  'fully_filled', 'the fill target is fully filled');

-- ── Theatre is unchanged ────────────────────────────────────────────────────
select ok(
  exists (select 1 from public.shows where org_id = '5d0e0000-0000-4000-8000-000000002003' and program = 'Carmen'),
  'a theatre demo still gets the theatre season');

-- ── Wipe + reseed, twice ────────────────────────────────────────────────────
select public.wipe_demo_org((select id from v_en));
select public.seed_demo_org((select id from v_en), 'full', '5d0e0000-0000-4000-8000-000000000101', 'en');
select public.wipe_demo_org((select id from v_en));
select lives_ok(
  $$ select public.seed_demo_org('5d0e0000-0000-4000-8000-000000002001', 'full', '5d0e0000-0000-4000-8000-000000000101', 'en') $$,
  'a second wipe + reseed succeeds');
select is((select count(*)::int from public.show_dates where org_id = (select id from v_en)), 24, 'still 24 games after reseeds');

-- ── DEMO 2's path: theatre data, switched to sport, then Reset demo ─────────
-- The theatre demo org above holds the theatre season. Reset demo is wipe then seed.
update public.organizations set org_kind = 'sport' where id = '5d0e0000-0000-4000-8000-000000002003';
select public.wipe_demo_org('5d0e0000-0000-4000-8000-000000002003');
select public.seed_demo_org('5d0e0000-0000-4000-8000-000000002003', 'full', null, 'en');
select is(
  (select string_agg(program, ',' order by sort_order) from public.shows where org_id = '5d0e0000-0000-4000-8000-000000002003'),
  'Regular season game,Theme night,Rivalry night,Family day', 'after the switch, only the four sport events');
select is(
  (select string_agg(name, ',' order by name) from public.cities where org_id = '5d0e0000-0000-4000-8000-000000002003'),
  'Columbus', 'no theatre city is left');
select is((select count(*)::int from public.artists where org_id = '5d0e0000-0000-4000-8000-000000002003'), 16, 'only the 16 contractors');
select is(
  (select count(*)::int from public.hire_orders where org_id = '5d0e0000-0000-4000-8000-000000002003' and order_no like 'HO-DEMO-%'),
  3, 'only the three sport contracts');

-- ── Refusals ────────────────────────────────────────────────────────────────
select throws_ok(
  $$ select public.seed_sport_season('5d0e0000-0000-4000-8000-000000002004', 'en', null, true) $$,
  'P0001', 'seed_sport_season refused: 5d0e0000-0000-4000-8000-000000002004 is not a sport sample or sport demo org',
  'the season refuses a sport org that is not a demo');

-- ── Privileges: the season runs only through its two callers ───────────────
select ok(
  not has_function_privilege('authenticated', 'public.seed_sport_season(uuid,text,uuid,boolean)', 'EXECUTE'),
  'authenticated cannot call seed_sport_season');
select ok(
  not has_function_privilege('anon', 'public.seed_sport_season(uuid,text,uuid,boolean)', 'EXECUTE'),
  'anon cannot call seed_sport_season');
select ok(
  has_function_privilege('service_role', 'public.seed_sport_season(uuid,text,uuid,boolean)', 'EXECUTE'),
  'service_role can call seed_sport_season');

select * from finish();
rollback;
