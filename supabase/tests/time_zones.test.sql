-- Time zones (20261217100000_time_zones.sql): the three zone columns and their
-- guard, the zone lookups, set_org_time_zone (admin only, audited, stored times
-- untouched) and live calling's "today" and planned start in the date's zone.
--
-- UUID legend (test-only, rolled back), prefix a0c20000-0000-4000-8000-:
--   users 0000000001NN: 01 admin A, 02 producer A
--   org   000000002001 (A, workspace Berlin)
--   cities 0000000021NN: 01 London (Europe/London), 02 Paris (no zone)
--   show  000000003001
--   dates 0000000040NN: 01 London city, 02 Paris city, 03 no city,
--                       04 London city "today in London" for live calling
--   sheet 000000007004, row 000000008004
BEGIN;
CREATE EXTENSION IF NOT EXISTS pgtap WITH SCHEMA extensions;
SELECT plan(21);

SET session_replication_role = replica;
INSERT INTO auth.users (id, aud, role, email, email_confirmed_at, raw_app_meta_data, raw_user_meta_data, created_at, updated_at) VALUES
  ('a0c20000-0000-4000-8000-000000000101','authenticated','authenticated','tz-admin@example.com',now(),'{"provider":"email"}','{}',now(),now()),
  ('a0c20000-0000-4000-8000-000000000102','authenticated','authenticated','tz-producer@example.com',now(),'{"provider":"email"}','{}',now(),now());
INSERT INTO public.organizations (id, name, slug) VALUES
  ('a0c20000-0000-4000-8000-000000002001','TZ Org A','tz-org-a');
INSERT INTO public.org_memberships (org_id, user_id, role) VALUES
  ('a0c20000-0000-4000-8000-000000002001','a0c20000-0000-4000-8000-000000000101','admin'),
  ('a0c20000-0000-4000-8000-000000002001','a0c20000-0000-4000-8000-000000000102','producer');
INSERT INTO public.org_entitlements (org_id, feature, enabled) VALUES
  ('a0c20000-0000-4000-8000-000000002001','run_of_show',true);
INSERT INTO public.cities (id, org_id, name, time_zone) VALUES
  ('a0c20000-0000-4000-8000-000000002101','a0c20000-0000-4000-8000-000000002001','London','Europe/London'),
  ('a0c20000-0000-4000-8000-000000002102','a0c20000-0000-4000-8000-000000002001','Paris',null);
INSERT INTO public.shows (id, org_id, program) VALUES
  ('a0c20000-0000-4000-8000-000000003001','a0c20000-0000-4000-8000-000000002001','TZ Show');
INSERT INTO public.show_dates (id, show_id, date, org_id, city_id, session_1) VALUES
  ('a0c20000-0000-4000-8000-000000004001','a0c20000-0000-4000-8000-000000003001','2099-05-01','a0c20000-0000-4000-8000-000000002001','a0c20000-0000-4000-8000-000000002101','19:30'),
  ('a0c20000-0000-4000-8000-000000004002','a0c20000-0000-4000-8000-000000003001','2099-05-02','a0c20000-0000-4000-8000-000000002001','a0c20000-0000-4000-8000-000000002102','19:30'),
  ('a0c20000-0000-4000-8000-000000004003','a0c20000-0000-4000-8000-000000003001','2099-05-03','a0c20000-0000-4000-8000-000000002001',null,'19:30'),
  ('a0c20000-0000-4000-8000-000000004004','a0c20000-0000-4000-8000-000000003001',(now() at time zone 'Europe/London')::date,'a0c20000-0000-4000-8000-000000002001','a0c20000-0000-4000-8000-000000002101','23:59');
INSERT INTO public.profiles (user_id, display_name) VALUES
  ('a0c20000-0000-4000-8000-000000000101','TZ Admin') ON CONFLICT (user_id) DO NOTHING;
SET session_replication_role = DEFAULT;

INSERT INTO public.run_of_show_sheets (id, org_id, show_date_id) VALUES
  ('a0c20000-0000-4000-8000-000000007004','a0c20000-0000-4000-8000-000000002001','a0c20000-0000-4000-8000-000000004004');
INSERT INTO public.run_of_show_rows (id, org_id, sheet_id, position, kind, title, duration_seconds) VALUES
  ('a0c20000-0000-4000-8000-000000008004','a0c20000-0000-4000-8000-000000002001','a0c20000-0000-4000-8000-000000007004',1,'item','Only',300);

-- ── Defaults and lookups ───────────────────────────────────────────────────
SELECT is((SELECT time_zone FROM public.organizations WHERE id = 'a0c20000-0000-4000-8000-000000002001'),
  'Europe/Berlin', 'a new workspace defaults to Europe/Berlin');
SELECT is(public.show_date_time_zone('a0c20000-0000-4000-8000-000000004001'), 'Europe/London', 'a city zone wins');
SELECT is(public.show_date_time_zone('a0c20000-0000-4000-8000-000000004002'), 'Europe/Berlin', 'a city without a zone uses the workspace zone');
SELECT is(public.show_date_time_zone('a0c20000-0000-4000-8000-000000004003'), 'Europe/Berlin', 'a date without a city uses the workspace zone');
SELECT is(public.org_time_zone('a0c20000-0000-4000-8000-000000002001'), 'Europe/Berlin', 'org_time_zone reads the workspace zone');
SELECT is(public.user_time_zone('a0c20000-0000-4000-8000-000000000101','a0c20000-0000-4000-8000-000000002001'),
  'Europe/Berlin', 'a person with no zone falls back to the workspace zone');
UPDATE public.profiles SET detected_time_zone = 'America/New_York' WHERE user_id = 'a0c20000-0000-4000-8000-000000000101';
SELECT is(public.user_time_zone('a0c20000-0000-4000-8000-000000000101','a0c20000-0000-4000-8000-000000002001'),
  'America/New_York', 'the detected device zone is used when none is chosen');
UPDATE public.profiles SET time_zone = 'Asia/Tokyo' WHERE user_id = 'a0c20000-0000-4000-8000-000000000101';
SELECT is(public.user_time_zone('a0c20000-0000-4000-8000-000000000101','a0c20000-0000-4000-8000-000000002001'),
  'Asia/Tokyo', 'a chosen zone wins over the detected one');

-- ── Guard ──────────────────────────────────────────────────────────────────
SELECT throws_ok($$UPDATE public.cities SET time_zone = 'Mars/Base' WHERE id = 'a0c20000-0000-4000-8000-000000002102'$$,
  '22023', 'invalid_time_zone', 'an unknown city zone is refused');
SELECT throws_ok($$UPDATE public.profiles SET time_zone = 'Berlin' WHERE user_id = 'a0c20000-0000-4000-8000-000000000101'$$,
  '22023', 'invalid_time_zone', 'a bare city name is not a zone');
SELECT lives_ok($$UPDATE public.cities SET time_zone = NULL WHERE id = 'a0c20000-0000-4000-8000-000000002101'$$,
  'clearing a city zone is allowed');
UPDATE public.cities SET time_zone = 'Europe/London' WHERE id = 'a0c20000-0000-4000-8000-000000002101';

-- ── set_org_time_zone ──────────────────────────────────────────────────────
SELECT set_config('request.jwt.claims','{"sub":"a0c20000-0000-4000-8000-000000000102","role":"authenticated"}',true);
SET LOCAL ROLE authenticated;
SELECT throws_ok($$SELECT public.set_org_time_zone('a0c20000-0000-4000-8000-000000002001','Europe/Vienna')$$,
  '42501', NULL, 'a producer cannot change the workspace zone');
RESET ROLE;

SELECT set_config('request.jwt.claims','{"sub":"a0c20000-0000-4000-8000-000000000101","role":"authenticated"}',true);
SET LOCAL ROLE authenticated;
SELECT throws_ok($$SELECT public.set_org_time_zone('a0c20000-0000-4000-8000-000000002001','Nowhere/Land')$$,
  '22023', 'invalid_time_zone', 'an unknown workspace zone is refused');
SELECT lives_ok($$SELECT public.set_org_time_zone('a0c20000-0000-4000-8000-000000002001','Europe/Vienna')$$,
  'an admin changes the workspace zone');
RESET ROLE;

SELECT is((SELECT time_zone FROM public.organizations WHERE id = 'a0c20000-0000-4000-8000-000000002001'),
  'Europe/Vienna', 'the workspace zone is stored');
SELECT is((SELECT session_1::text FROM public.show_dates WHERE id = 'a0c20000-0000-4000-8000-000000004003'),
  '19:30:00', 'stored show times are not rewritten');
SELECT is((SELECT new_value #>> '{}' FROM public.settings_audit_log
            WHERE org_id = 'a0c20000-0000-4000-8000-000000002001' AND key = 'time_zone'),
  'Europe/Vienna', 'the change is in the settings audit log');

SELECT ok(NOT has_function_privilege('authenticated', 'public.org_time_zone(uuid)', 'execute'),
  'org_time_zone is not callable by signed-in users (no org isolation)');
SELECT ok(NOT has_function_privilege('authenticated', 'public.show_date_time_zone(uuid)', 'execute'),
  'show_date_time_zone is not callable by signed-in users (no org isolation)');
SELECT ok(NOT has_function_privilege('anon', 'public.set_org_time_zone(uuid, text)', 'execute'),
  'anon cannot call set_org_time_zone');

-- ── Live calling: today and planned start in the date's zone ───────────────
SELECT set_config('request.jwt.claims','{"sub":"a0c20000-0000-4000-8000-000000000101","role":"authenticated"}',true);
SET LOCAL ROLE authenticated;
SELECT public.start_run_of_show_live('a0c20000-0000-4000-8000-000000007004', 1::smallint, true);
RESET ROLE;
SELECT is((SELECT planned_start_at FROM public.run_of_show_live WHERE sheet_id = 'a0c20000-0000-4000-8000-000000007004'),
  (((now() at time zone 'Europe/London')::date + time '23:59') at time zone 'Europe/London'),
  'Go live plans the start from the session time in the London venue zone');

SELECT * FROM finish();
ROLLBACK;
