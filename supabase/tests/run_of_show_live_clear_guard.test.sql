-- Run of show: no clear or replace while live (20261217150000_run_of_show_live_clear_guard.sql).
--   * clear_run_of_show, copy_run_of_show (replace) and copy_run_of_show_from_template
--     (replace) refuse with run_of_show_clear_while_live while the sheet is live or paused
--   * a refused call writes nothing: the rows stay and no checkpoint is added
--   * after End show all three work again
--
-- UUID legend (test-only, rolled back), prefix a0b20000-0000-4000-8000-:
--   user 000000000101 admin A; org 000000002001; show 000000003001
--   dates 000000004001 (live, today in Berlin), 000000004002 (the copy source)
--   sheets 000000007001 on D01, 000000007002 on D02
--   rows 000000008011, 000000008012 on sheet 01; 000000008021 on sheet 02
BEGIN;
CREATE EXTENSION IF NOT EXISTS pgtap WITH SCHEMA extensions;
SELECT plan(12);

SET session_replication_role = replica;
INSERT INTO auth.users (id, aud, role, email, email_confirmed_at, raw_app_meta_data, raw_user_meta_data, created_at, updated_at) VALUES
  ('a0b20000-0000-4000-8000-000000000101','authenticated','authenticated','rosguard-admin@example.com',now(),'{"provider":"email"}','{}',now(),now());
INSERT INTO public.organizations (id, name, slug) VALUES
  ('a0b20000-0000-4000-8000-000000002001','RoS Guard Org','rosguard-org');
INSERT INTO public.org_memberships (org_id, user_id, role) VALUES
  ('a0b20000-0000-4000-8000-000000002001','a0b20000-0000-4000-8000-000000000101','admin');
INSERT INTO public.org_entitlements (org_id, feature, enabled) VALUES
  ('a0b20000-0000-4000-8000-000000002001','run_of_show',true);
INSERT INTO public.shows (id, org_id, program) VALUES
  ('a0b20000-0000-4000-8000-000000003001','a0b20000-0000-4000-8000-000000002001','RoS Guard Show');
INSERT INTO public.show_dates (id, show_id, date, org_id, session_1) VALUES
  ('a0b20000-0000-4000-8000-000000004001','a0b20000-0000-4000-8000-000000003001',(now() AT TIME ZONE 'Europe/Berlin')::date,'a0b20000-0000-4000-8000-000000002001','19:30'),
  ('a0b20000-0000-4000-8000-000000004002','a0b20000-0000-4000-8000-000000003001','2099-05-01','a0b20000-0000-4000-8000-000000002001','19:00');
SET session_replication_role = DEFAULT;

SELECT set_config('request.jwt.claims', '{}', true);
INSERT INTO public.run_of_show_sheets (id, show_date_id) VALUES
  ('a0b20000-0000-4000-8000-000000007001','a0b20000-0000-4000-8000-000000004001'),
  ('a0b20000-0000-4000-8000-000000007002','a0b20000-0000-4000-8000-000000004002');
INSERT INTO public.run_of_show_rows (id, sheet_id, position, kind, title, duration_seconds, timed) VALUES
  ('a0b20000-0000-4000-8000-000000008011','a0b20000-0000-4000-8000-000000007001',0,'item','Opening',300,true),
  ('a0b20000-0000-4000-8000-000000008012','a0b20000-0000-4000-8000-000000007001',1,'item','Finale',60,true),
  ('a0b20000-0000-4000-8000-000000008021','a0b20000-0000-4000-8000-000000007002',0,'item','Source',120,true);

CREATE TEMP TABLE guard_ids (label text PRIMARY KEY, id uuid);
GRANT ALL ON guard_ids TO authenticated;

SELECT set_config('request.jwt.claims','{"sub":"a0b20000-0000-4000-8000-000000000101","role":"authenticated"}',true);
SET LOCAL ROLE authenticated;
INSERT INTO guard_ids SELECT 'template',
  public.save_run_of_show_template('a0b20000-0000-4000-8000-000000007002', 'Guard template');
DO $$ BEGIN PERFORM public.start_run_of_show_live('a0b20000-0000-4000-8000-000000007001', 1::smallint, true); END $$;
SELECT ok(public.run_of_show_is_live('a0b20000-0000-4000-8000-000000007001'), 'the sheet is live');

SELECT throws_ok($$ SELECT public.clear_run_of_show('a0b20000-0000-4000-8000-000000007001') $$,
  'P0001', 'run_of_show_clear_while_live', 'clear while live is refused');
SELECT throws_ok($$ SELECT public.copy_run_of_show('a0b20000-0000-4000-8000-000000004001', 'a0b20000-0000-4000-8000-000000007002', true) $$,
  'P0001', 'run_of_show_clear_while_live', 'replace from an earlier date while live is refused');
SELECT throws_ok($$ SELECT public.copy_run_of_show_from_template('a0b20000-0000-4000-8000-000000004001', (SELECT id FROM guard_ids WHERE label = 'template'), true) $$,
  'P0001', 'run_of_show_clear_while_live', 'replace from a template while live is refused');
RESET ROLE;

SELECT is((SELECT count(*)::int FROM public.run_of_show_rows WHERE sheet_id = 'a0b20000-0000-4000-8000-000000007001'), 2,
  'the live sheet keeps its rows');
SELECT is((SELECT count(*)::int FROM public.run_of_show_versions
            WHERE sheet_id = 'a0b20000-0000-4000-8000-000000007001'
              AND reason IN ('before_clear','before_copy','before_template')), 0,
  'a refused call adds no checkpoint');

-- Paused counts as live.
SELECT set_config('request.jwt.claims','{"sub":"a0b20000-0000-4000-8000-000000000101","role":"authenticated"}',true);
SET LOCAL ROLE authenticated;
DO $$ BEGIN PERFORM public.pause_run_of_show_live('a0b20000-0000-4000-8000-000000007001',
  (public.run_of_show_live_state('a0b20000-0000-4000-8000-000000007001')->'state'->>'step_seq')::int); END $$;
SELECT throws_ok($$ SELECT public.clear_run_of_show('a0b20000-0000-4000-8000-000000007001') $$,
  'P0001', 'run_of_show_clear_while_live', 'clear while paused is refused');

DO $$ BEGIN PERFORM public.end_run_of_show_live('a0b20000-0000-4000-8000-000000007001',
  (public.run_of_show_live_state('a0b20000-0000-4000-8000-000000007001')->'state'->>'step_seq')::int); END $$;
SELECT ok(NOT public.run_of_show_is_live('a0b20000-0000-4000-8000-000000007001'), 'the show has ended');

SELECT lives_ok($$ SELECT public.copy_run_of_show('a0b20000-0000-4000-8000-000000004001', 'a0b20000-0000-4000-8000-000000007002', true) $$,
  'replace from an earlier date works after End show');
SELECT lives_ok($$ SELECT public.copy_run_of_show_from_template('a0b20000-0000-4000-8000-000000004001', (SELECT id FROM guard_ids WHERE label = 'template'), true) $$,
  'replace from a template works after End show');
SELECT is(public.clear_run_of_show('a0b20000-0000-4000-8000-000000007001'), 1, 'clear works after End show');
RESET ROLE;

SELECT is((SELECT count(*)::int FROM public.run_of_show_rows WHERE sheet_id = 'a0b20000-0000-4000-8000-000000007001'), 0,
  'the cleared sheet is empty');

SELECT * FROM finish();
ROLLBACK;
