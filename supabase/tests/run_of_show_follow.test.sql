-- run_of_show_follow_state (20261217120000_run_of_show_follow.sql): the narrowed live read
-- for booked artists (B2, Decision 8). Admin, producer (with or without the edit right) and
-- a booked artist read it; the answer carries no caller, run id, step sequence, keep_times
-- or org id; unbooked artists, artist access off, other orgs, entitlement off and anon are
-- refused; an idle sheet is answered without inserting; RLS on run_of_show_live is unchanged.
--
-- UUID legend (test-only, rolled back), prefix a0b20000-0000-4000-8000-:
--   users 0000000001NN: 01 admin A, 02 producer A, 03 booked artist A, 04 unbooked artist A,
--                       05 admin B, 07 producer C (Edit run of show off), 08 admin D
--                       (entitlement off), 09 booked artist D
--   orgs 00000000200N: 1 A, 2 B, 3 C, 4 D        shows 00000000300N
--   dates 0000000040NN: 01 A, 02 B, 03 C, 04 D   sheets 0000000070NN: same NN as the date
BEGIN;
CREATE EXTENSION IF NOT EXISTS pgtap WITH SCHEMA extensions;
SELECT plan(30);

SET session_replication_role = replica;
INSERT INTO auth.users (id, aud, role, email, email_confirmed_at, raw_app_meta_data, raw_user_meta_data, created_at, updated_at) VALUES
  ('a0b20000-0000-4000-8000-000000000101','authenticated','authenticated','rosfollow-admin@example.com',now(),'{"provider":"email"}','{}',now(),now()),
  ('a0b20000-0000-4000-8000-000000000102','authenticated','authenticated','rosfollow-producer@example.com',now(),'{"provider":"email"}','{}',now(),now()),
  ('a0b20000-0000-4000-8000-000000000103','authenticated','authenticated','rosfollow-artist@example.com',now(),'{"provider":"email"}','{}',now(),now()),
  ('a0b20000-0000-4000-8000-000000000104','authenticated','authenticated','rosfollow-artist2@example.com',now(),'{"provider":"email"}','{}',now(),now()),
  ('a0b20000-0000-4000-8000-000000000105','authenticated','authenticated','rosfollow-admin-b@example.com',now(),'{"provider":"email"}','{}',now(),now()),
  ('a0b20000-0000-4000-8000-000000000107','authenticated','authenticated','rosfollow-producer-c@example.com',now(),'{"provider":"email"}','{}',now(),now()),
  ('a0b20000-0000-4000-8000-000000000108','authenticated','authenticated','rosfollow-admin-d@example.com',now(),'{"provider":"email"}','{}',now(),now()),
  ('a0b20000-0000-4000-8000-000000000109','authenticated','authenticated','rosfollow-artist-d@example.com',now(),'{"provider":"email"}','{}',now(),now()),
  ('a0b20000-0000-4000-8000-000000000110','authenticated','authenticated','rosfollow-removed@example.com',now(),'{"provider":"email"}','{}',now(),now()),
  ('a0b20000-0000-4000-8000-000000000111','authenticated','authenticated','rosfollow-cancelled@example.com',now(),'{"provider":"email"}','{}',now(),now()),
  ('a0b20000-0000-4000-8000-000000000112','authenticated','authenticated','rosfollow-suggested@example.com',now(),'{"provider":"email"}','{}',now(),now());
INSERT INTO public.profiles (user_id, display_name) VALUES
  ('a0b20000-0000-4000-8000-000000000101','Ada Admin');
INSERT INTO public.organizations (id, name, slug) VALUES
  ('a0b20000-0000-4000-8000-000000002001','RoS Follow Org A','rosfollow-org-a'),
  ('a0b20000-0000-4000-8000-000000002002','RoS Follow Org B','rosfollow-org-b'),
  ('a0b20000-0000-4000-8000-000000002003','RoS Follow Org C','rosfollow-org-c'),
  ('a0b20000-0000-4000-8000-000000002004','RoS Follow Org D','rosfollow-org-d');
INSERT INTO public.org_memberships (org_id, user_id, role) VALUES
  ('a0b20000-0000-4000-8000-000000002001','a0b20000-0000-4000-8000-000000000101','admin'),
  ('a0b20000-0000-4000-8000-000000002001','a0b20000-0000-4000-8000-000000000102','producer'),
  ('a0b20000-0000-4000-8000-000000002001','a0b20000-0000-4000-8000-000000000103','artist'),
  ('a0b20000-0000-4000-8000-000000002001','a0b20000-0000-4000-8000-000000000104','artist'),
  ('a0b20000-0000-4000-8000-000000002001','a0b20000-0000-4000-8000-000000000111','artist'),
  ('a0b20000-0000-4000-8000-000000002001','a0b20000-0000-4000-8000-000000000112','artist'),
  ('a0b20000-0000-4000-8000-000000002002','a0b20000-0000-4000-8000-000000000105','admin'),
  ('a0b20000-0000-4000-8000-000000002003','a0b20000-0000-4000-8000-000000000107','producer'),
  ('a0b20000-0000-4000-8000-000000002004','a0b20000-0000-4000-8000-000000000108','admin'),
  ('a0b20000-0000-4000-8000-000000002004','a0b20000-0000-4000-8000-000000000109','artist');
-- Org D has no entitlement row: run_of_show defaults to off.
INSERT INTO public.org_entitlements (org_id, feature, enabled) VALUES
  ('a0b20000-0000-4000-8000-000000002001','run_of_show',true),
  ('a0b20000-0000-4000-8000-000000002002','run_of_show',true),
  ('a0b20000-0000-4000-8000-000000002003','run_of_show',true);
INSERT INTO public.org_capabilities (org_id, capability, enabled) VALUES
  ('a0b20000-0000-4000-8000-000000002003','producer_can_edit_run_of_show',false);
INSERT INTO public.shows (id, org_id, program) VALUES
  ('a0b20000-0000-4000-8000-000000003001','a0b20000-0000-4000-8000-000000002001','RoS Follow Show A'),
  ('a0b20000-0000-4000-8000-000000003002','a0b20000-0000-4000-8000-000000002002','RoS Follow Show B'),
  ('a0b20000-0000-4000-8000-000000003003','a0b20000-0000-4000-8000-000000002003','RoS Follow Show C'),
  ('a0b20000-0000-4000-8000-000000003004','a0b20000-0000-4000-8000-000000002004','RoS Follow Show D');
INSERT INTO public.show_dates (id, show_id, date, org_id, session_1) VALUES
  ('a0b20000-0000-4000-8000-000000004001','a0b20000-0000-4000-8000-000000003001','2099-05-01','a0b20000-0000-4000-8000-000000002001','19:00'),
  ('a0b20000-0000-4000-8000-000000004002','a0b20000-0000-4000-8000-000000003002','2099-05-01','a0b20000-0000-4000-8000-000000002002','19:00'),
  ('a0b20000-0000-4000-8000-000000004003','a0b20000-0000-4000-8000-000000003003','2099-05-01','a0b20000-0000-4000-8000-000000002003','19:00'),
  ('a0b20000-0000-4000-8000-000000004004','a0b20000-0000-4000-8000-000000003004','2099-05-01','a0b20000-0000-4000-8000-000000002004','19:00');
INSERT INTO public.artists (id, name, org_id, user_id) VALUES
  ('a0b20000-0000-4000-8000-000000005001','RoS Follow Booked','a0b20000-0000-4000-8000-000000002001','a0b20000-0000-4000-8000-000000000103'),
  ('a0b20000-0000-4000-8000-000000005002','RoS Follow Unbooked','a0b20000-0000-4000-8000-000000002001','a0b20000-0000-4000-8000-000000000104'),
  ('a0b20000-0000-4000-8000-000000005003','RoS Follow Booked D','a0b20000-0000-4000-8000-000000002004','a0b20000-0000-4000-8000-000000000109'),
  ('a0b20000-0000-4000-8000-000000005004','RoS Follow Removed','a0b20000-0000-4000-8000-000000002001','a0b20000-0000-4000-8000-000000000110'),
  ('a0b20000-0000-4000-8000-000000005005','RoS Follow Cancelled','a0b20000-0000-4000-8000-000000002001','a0b20000-0000-4000-8000-000000000111'),
  ('a0b20000-0000-4000-8000-000000005006','RoS Follow Suggested','a0b20000-0000-4000-8000-000000002001','a0b20000-0000-4000-8000-000000000112');
INSERT INTO public.bookings (id, show_date_id, artist_id, status, is_understudy, org_id) VALUES
  ('a0b20000-0000-4000-8000-000000006001','a0b20000-0000-4000-8000-000000004001','a0b20000-0000-4000-8000-000000005001','confirmed',false,'a0b20000-0000-4000-8000-000000002001'),
  ('a0b20000-0000-4000-8000-000000006002','a0b20000-0000-4000-8000-000000004004','a0b20000-0000-4000-8000-000000005003','confirmed',false,'a0b20000-0000-4000-8000-000000002004'),
  ('a0b20000-0000-4000-8000-000000006003','a0b20000-0000-4000-8000-000000004001','a0b20000-0000-4000-8000-000000005004','confirmed',false,'a0b20000-0000-4000-8000-000000002001'),
  ('a0b20000-0000-4000-8000-000000006004','a0b20000-0000-4000-8000-000000004001','a0b20000-0000-4000-8000-000000005005','cancelled',false,'a0b20000-0000-4000-8000-000000002001'),
  ('a0b20000-0000-4000-8000-000000006005','a0b20000-0000-4000-8000-000000004001','a0b20000-0000-4000-8000-000000005006','suggested',false,'a0b20000-0000-4000-8000-000000002001');
SET session_replication_role = DEFAULT;

SELECT set_config('request.jwt.claims', '{}', true);
INSERT INTO public.run_of_show_sheets (id, show_date_id) VALUES
  ('a0b20000-0000-4000-8000-000000007001','a0b20000-0000-4000-8000-000000004001'),
  ('a0b20000-0000-4000-8000-000000007002','a0b20000-0000-4000-8000-000000004002'),
  ('a0b20000-0000-4000-8000-000000007003','a0b20000-0000-4000-8000-000000004003'),
  ('a0b20000-0000-4000-8000-000000007004','a0b20000-0000-4000-8000-000000004004');
INSERT INTO public.run_of_show_rows (id, sheet_id, position, kind, title, duration_seconds, timed) VALUES
  ('a0b20000-0000-4000-8000-000000008011','a0b20000-0000-4000-8000-000000007001',0,'item','Opening',300,true),
  ('a0b20000-0000-4000-8000-000000008012','a0b20000-0000-4000-8000-000000007001',1,'item','Song',240,true);

-- ── Structure ───────────────────────────────────────────────────────────────
SELECT has_function('public', 'run_of_show_follow_state', ARRAY['uuid'], 'run_of_show_follow_state(uuid) exists');
SELECT is((SELECT prosecdef FROM pg_proc WHERE oid = 'public.run_of_show_follow_state(uuid)'::regprocedure), true,
  'it is SECURITY DEFINER');
SELECT ok(NOT has_function_privilege('anon', 'public.run_of_show_follow_state(uuid)', 'EXECUTE'),
  'anon has no execute');
SELECT ok(has_function_privilege('authenticated', 'public.run_of_show_follow_state(uuid)', 'EXECUTE'),
  'authenticated has execute');

-- A live run on sheet A as postgres (no RPC needed: the table is the fixture).
INSERT INTO public.run_of_show_live
  (sheet_id, state, current_row_id, current_started_at, show_started_at, planned_start_at,
   caller_user_id, step_seq, keep_times, run_id, session, last_activity_at)
VALUES ('a0b20000-0000-4000-8000-000000007001','live','a0b20000-0000-4000-8000-000000008011',
        now(), now(), now(), 'a0b20000-0000-4000-8000-000000000101', 7, true,
        'a0b20000-0000-4000-8000-0000000000f1', 1, now());

CREATE TEMP TABLE ros_follow (label text PRIMARY KEY, res jsonb) ON COMMIT DROP;
GRANT ALL ON ros_follow TO authenticated, anon;

-- ── Admin ───────────────────────────────────────────────────────────────────
SELECT set_config('request.jwt.claims','{"sub":"a0b20000-0000-4000-8000-000000000101","role":"authenticated"}',true);
SET LOCAL ROLE authenticated;
INSERT INTO ros_follow VALUES ('admin', public.run_of_show_follow_state('a0b20000-0000-4000-8000-000000007001'));
RESET ROLE;
SELECT is((SELECT res->'state'->>'state' FROM ros_follow WHERE label = 'admin'), 'live', 'an admin gets the state');
SELECT is((SELECT res->'state'->>'current_row_id' FROM ros_follow WHERE label = 'admin'),
  'a0b20000-0000-4000-8000-000000008011', 'the answer names the current row');
SELECT is((SELECT res->'state'->>'session' FROM ros_follow WHERE label = 'admin'), '1', 'the answer carries the session');
SELECT ok((SELECT res ? 'server_now' FROM ros_follow WHERE label = 'admin'), 'the answer carries server_now');
SELECT is(
  (SELECT array(SELECT k FROM jsonb_object_keys(res->'state') k ORDER BY k) FROM ros_follow WHERE label = 'admin'),
  ARRAY['current_row_id','current_started_at','ended_at','last_activity_at','paused_at','paused_seconds',
        'planned_start_at','session','sheet_id','show_started_at','state','updated_at'],
  'the state has exactly the twelve narrowed keys');
SELECT ok(
  NOT (SELECT res->'state' ?| ARRAY['caller_user_id','caller_name','run_id','step_seq','keep_times','org_id']
         FROM ros_follow WHERE label = 'admin'),
  'the state has no caller, run id, step sequence, keep_times or org id');
SELECT ok(
  NOT (SELECT res ?| ARRAY['caller_user_id','caller_name','run_id','step_seq','keep_times','org_id']
         FROM ros_follow WHERE label = 'admin'),
  'the top level has none of them either');

-- ── Producer without the edit right (org C) ─────────────────────────────────
SELECT set_config('request.jwt.claims','{"sub":"a0b20000-0000-4000-8000-000000000107","role":"authenticated"}',true);
SET LOCAL ROLE authenticated;
SELECT is(public.run_of_show_follow_state('a0b20000-0000-4000-8000-000000007003')->'state'->>'state', 'idle',
  'a producer without Edit run of show reads the state (idle)');
RESET ROLE;

-- ── Producer with the edit right (org A) ────────────────────────────────────
SELECT set_config('request.jwt.claims','{"sub":"a0b20000-0000-4000-8000-000000000102","role":"authenticated"}',true);
SET LOCAL ROLE authenticated;
SELECT is(public.run_of_show_follow_state('a0b20000-0000-4000-8000-000000007001')->'state'->>'state', 'live',
  'a producer reads the state');
RESET ROLE;

-- ── Booked artist ───────────────────────────────────────────────────────────
SELECT set_config('request.jwt.claims','{"sub":"a0b20000-0000-4000-8000-000000000103","role":"authenticated"}',true);
SET LOCAL ROLE authenticated;
INSERT INTO ros_follow VALUES ('artist', public.run_of_show_follow_state('a0b20000-0000-4000-8000-000000007001'));
SELECT is((SELECT count(*)::int FROM public.run_of_show_live), 0,
  'RLS is unchanged: the booked artist still selects zero live rows');
RESET ROLE;
SELECT is((SELECT res->'state'->>'state' FROM ros_follow WHERE label = 'artist'), 'live', 'a booked artist gets the state');
SELECT ok(
  NOT (SELECT res->'state' ?| ARRAY['caller_user_id','caller_name','run_id','step_seq','keep_times','org_id']
         FROM ros_follow WHERE label = 'artist'),
  'the booked artist answer has none of the call desk keys');

-- ── Refusals ────────────────────────────────────────────────────────────────
-- An artist of org A with no booking on the date.
SELECT set_config('request.jwt.claims','{"sub":"a0b20000-0000-4000-8000-000000000104","role":"authenticated"}',true);
SET LOCAL ROLE authenticated;
SELECT throws_ok($$ SELECT public.run_of_show_follow_state('a0b20000-0000-4000-8000-000000007001') $$,
  '42501', 'run_of_show_forbidden', 'an unbooked artist is refused');
RESET ROLE;

-- Another org's admin.
SELECT set_config('request.jwt.claims','{"sub":"a0b20000-0000-4000-8000-000000000105","role":"authenticated"}',true);
SET LOCAL ROLE authenticated;
SELECT throws_ok($$ SELECT public.run_of_show_follow_state('a0b20000-0000-4000-8000-000000007001') $$,
  '42501', 'run_of_show_forbidden', 'another org''s admin is refused');
RESET ROLE;

-- An unknown sheet.
SELECT set_config('request.jwt.claims','{"sub":"a0b20000-0000-4000-8000-000000000101","role":"authenticated"}',true);
SET LOCAL ROLE authenticated;
SELECT throws_ok($$ SELECT public.run_of_show_follow_state('a0b20000-0000-4000-8000-0000000099ff') $$,
  '42501', 'run_of_show_forbidden', 'an unknown sheet is refused');
RESET ROLE;

-- Entitlement off (org D): admin and booked artist.
SELECT set_config('request.jwt.claims','{"sub":"a0b20000-0000-4000-8000-000000000108","role":"authenticated"}',true);
SET LOCAL ROLE authenticated;
SELECT throws_ok($$ SELECT public.run_of_show_follow_state('a0b20000-0000-4000-8000-000000007004') $$,
  '42501', 'run_of_show_forbidden', 'entitlement off refuses the admin');
RESET ROLE;
SELECT set_config('request.jwt.claims','{"sub":"a0b20000-0000-4000-8000-000000000109","role":"authenticated"}',true);
SET LOCAL ROLE authenticated;
SELECT throws_ok($$ SELECT public.run_of_show_follow_state('a0b20000-0000-4000-8000-000000007004') $$,
  '42501', 'run_of_show_forbidden', 'entitlement off refuses the booked artist');
RESET ROLE;

-- anon: no execute grant.
SELECT set_config('request.jwt.claims','{"role":"anon"}',true);
SET LOCAL ROLE anon;
SELECT throws_ok($$ SELECT public.run_of_show_follow_state('a0b20000-0000-4000-8000-000000007001') $$,
  '42501', NULL, 'anon is refused');
RESET ROLE;

-- A cancelled booking and a suggested booking do not count as booked.
SELECT set_config('request.jwt.claims','{"sub":"a0b20000-0000-4000-8000-000000000111","role":"authenticated"}',true);
SET LOCAL ROLE authenticated;
SELECT throws_ok($$ SELECT public.run_of_show_follow_state('a0b20000-0000-4000-8000-000000007001') $$,
  '42501', 'run_of_show_forbidden', 'an artist with a cancelled booking is refused');
RESET ROLE;
SELECT set_config('request.jwt.claims','{"sub":"a0b20000-0000-4000-8000-000000000112","role":"authenticated"}',true);
SET LOCAL ROLE authenticated;
SELECT throws_ok($$ SELECT public.run_of_show_follow_state('a0b20000-0000-4000-8000-000000007001') $$,
  '42501', 'run_of_show_forbidden', 'an artist with only a suggested booking is refused');
RESET ROLE;

-- Artist access off: the booked artist is refused, the admin still reads.
SELECT set_config('request.jwt.claims', '{}', true);
INSERT INTO public.app_settings (org_id, key, value) VALUES
  ('a0b20000-0000-4000-8000-000000002001','run_of_show_artist_access','false');
SELECT set_config('request.jwt.claims','{"sub":"a0b20000-0000-4000-8000-000000000103","role":"authenticated"}',true);
SET LOCAL ROLE authenticated;
SELECT throws_ok($$ SELECT public.run_of_show_follow_state('a0b20000-0000-4000-8000-000000007001') $$,
  '42501', 'run_of_show_forbidden', 'a booked artist is refused while artist access is off');
RESET ROLE;
-- A removed org member (confirmed booking, no membership row): artists_allowed is true for
-- non-members, so only the membership check keeps them out. Access setting is off here.
SELECT set_config('request.jwt.claims','{"sub":"a0b20000-0000-4000-8000-000000000110","role":"authenticated"}',true);
SET LOCAL ROLE authenticated;
SELECT throws_ok($$ SELECT public.run_of_show_follow_state('a0b20000-0000-4000-8000-000000007001') $$,
  '42501', 'run_of_show_forbidden', 'a confirmed artist who is no longer an org member is refused');
RESET ROLE;
SELECT set_config('request.jwt.claims','{"sub":"a0b20000-0000-4000-8000-000000000101","role":"authenticated"}',true);
SET LOCAL ROLE authenticated;
SELECT is(public.run_of_show_follow_state('a0b20000-0000-4000-8000-000000007001')->'state'->>'state', 'live',
  'the admin still reads while artist access is off');
RESET ROLE;

-- ── Never live: idle answer, no insert ──────────────────────────────────────
SELECT set_config('request.jwt.claims','{"sub":"a0b20000-0000-4000-8000-000000000105","role":"authenticated"}',true);
SET LOCAL ROLE authenticated;
INSERT INTO ros_follow VALUES ('idle', public.run_of_show_follow_state('a0b20000-0000-4000-8000-000000007002'));
RESET ROLE;
SELECT is((SELECT res->'state'->>'state' FROM ros_follow WHERE label = 'idle'), 'idle', 'a never-live sheet answers idle');
SELECT is((SELECT count(*)::int FROM public.run_of_show_live WHERE sheet_id = 'a0b20000-0000-4000-8000-000000007002'), 0,
  'reading an idle sheet inserted no live row');
SELECT ok(NOT (SELECT res->'state' ?| ARRAY['caller_user_id','caller_name','run_id','step_seq','keep_times','org_id']
         FROM ros_follow WHERE label = 'idle'),
  'the idle answer has none of the call desk keys');

SELECT * FROM finish();
ROLLBACK;
