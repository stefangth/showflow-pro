-- Run of show live show calling (20261217010000_run_of_show_live.sql):
--   * run_of_show_live and run_of_show_live_log: RLS, org_isolation, sample guard, realtime
--     (the live table only), no DML for authenticated, SELECT for admin and producer only
--   * who may call: the two reads answer admin and producer (with or without the edit
--     right), every mutating RPC needs can_edit_run_of_show
--   * start, step (next/back), pause, resume, end, take over, with the stale step_seq,
--     not_caller and not_live refusals
--   * reorder and row delete while live (Review Focus 1 and 2), paused across a step
--     (Review Focus 5, Decision 9), the abandoned run (Decision 11)
--   * set_run_of_show_live_notes_column, the column removal trigger and copy_run_of_show
--     (which also carries A1's builtin_columns and column_order)
--   * version history (C1): the before_live checkpoint of Go live, live_notes_column in
--     the snapshot (only when set), restore (brings it back, nulls a key not among the
--     restored columns, refused while live) and the column trigger
--   * templates (C2/C3): applying one keeps live_notes_column only when its key is among
--     the template's columns (the trigger nulls it otherwise)
--   * export_my_data lists the live states the user is the caller of, and only those
--
-- Concurrency: two starts in two sessions would need dblink, and a dblink session cannot
-- see this file's uncommitted fixtures. The second start is run sequentially instead: it
-- takes the same row lock, so it sees the first one's live row and returns already_live.
--
-- now() is fixed for the whole transaction, so elapsed and paused spans are made by
-- moving the stored timestamps back as postgres (no trigger writes them).
--
-- UUID legend (test-only, rolled back), prefix a0b10000-0000-4000-8000-:
--   users 0000000001NN: 01 admin A (Ada Admin), 02 producer A, 03 booked artist A,
--                       05 admin B, 06 second admin A (Ben Admin), 07 producer C (org C
--                       has Edit run of show off), 08 admin D (entitlement off),
--                       09 admin of the sample org, 10 admin A (deleted later)
--   orgs  00000000200N: 1 A, 2 B, 3 C, 4 D, 9 sample
--   shows 00000000300N (same N as the org)
--   dates 0000000040NN: 01 A today in Berlin (session_1 19:30), 02 to 05 A in 2099
--                       (05 has no sheet: the copy target), 06 B, 07 C, 08 D, 09 sample
--   sheets 0000000070NN: 01 on D01 (main), 02 on D02 (rehearsal), 03 on D03 (no callable
--                        rows), 04 on D04 (abandoned runs), 05 B, 06 C, 07 D, 09 sample
--   rows 0000000080NN: on sheet 01: 11 section, 12 item Opening 300, 13 note,
--                      14 item Untimed 120 (timed false), 15 item Song 240, 16 item
--                      Speech 180, 17 item Finale 60, 18 item Encore 90, 19 item Bows 30;
--                      on 02: 21 Only 100, 22 Two 50; on 03: 31 section, 32 note;
--                      on 04: 41, 42; 51 on B, 61 on C, 71 on D, 91 on the sample
BEGIN;
CREATE EXTENSION IF NOT EXISTS pgtap WITH SCHEMA extensions;
SELECT plan(221);

-- ── Fixtures (triggers off) ─────────────────────────────────────────────────
SET session_replication_role = replica;
INSERT INTO auth.users (id, aud, role, email, email_confirmed_at, raw_app_meta_data, raw_user_meta_data, created_at, updated_at) VALUES
  ('a0b10000-0000-4000-8000-000000000101','authenticated','authenticated','roslive-admin@example.com',now(),'{"provider":"email"}','{}',now(),now()),
  ('a0b10000-0000-4000-8000-000000000102','authenticated','authenticated','roslive-producer@example.com',now(),'{"provider":"email"}','{}',now(),now()),
  ('a0b10000-0000-4000-8000-000000000103','authenticated','authenticated','roslive-artist@example.com',now(),'{"provider":"email"}','{}',now(),now()),
  ('a0b10000-0000-4000-8000-000000000105','authenticated','authenticated','roslive-admin-b@example.com',now(),'{"provider":"email"}','{}',now(),now()),
  ('a0b10000-0000-4000-8000-000000000106','authenticated','authenticated','roslive-admin2@example.com',now(),'{"provider":"email"}','{}',now(),now()),
  ('a0b10000-0000-4000-8000-000000000107','authenticated','authenticated','roslive-producer-c@example.com',now(),'{"provider":"email"}','{}',now(),now()),
  ('a0b10000-0000-4000-8000-000000000108','authenticated','authenticated','roslive-admin-d@example.com',now(),'{"provider":"email"}','{}',now(),now()),
  ('a0b10000-0000-4000-8000-000000000109','authenticated','authenticated','roslive-sample@example.com',now(),'{"provider":"email"}','{}',now(),now()),
  ('a0b10000-0000-4000-8000-000000000110','authenticated','authenticated','roslive-gone@example.com',now(),'{"provider":"email"}','{}',now(),now());

INSERT INTO public.profiles (user_id, display_name) VALUES
  ('a0b10000-0000-4000-8000-000000000101','Ada Admin'),
  ('a0b10000-0000-4000-8000-000000000106','Ben Admin');

INSERT INTO public.organizations (id, name, slug) VALUES
  ('a0b10000-0000-4000-8000-000000002001','RoS Live Org A','roslive-org-a'),
  ('a0b10000-0000-4000-8000-000000002002','RoS Live Org B','roslive-org-b'),
  ('a0b10000-0000-4000-8000-000000002003','RoS Live Org C','roslive-org-c'),
  ('a0b10000-0000-4000-8000-000000002004','RoS Live Org D','roslive-org-d');

INSERT INTO public.org_memberships (org_id, user_id, role) VALUES
  ('a0b10000-0000-4000-8000-000000002001','a0b10000-0000-4000-8000-000000000101','admin'),
  ('a0b10000-0000-4000-8000-000000002001','a0b10000-0000-4000-8000-000000000102','producer'),
  ('a0b10000-0000-4000-8000-000000002001','a0b10000-0000-4000-8000-000000000103','artist'),
  ('a0b10000-0000-4000-8000-000000002001','a0b10000-0000-4000-8000-000000000106','admin'),
  ('a0b10000-0000-4000-8000-000000002001','a0b10000-0000-4000-8000-000000000110','admin'),
  ('a0b10000-0000-4000-8000-000000002002','a0b10000-0000-4000-8000-000000000105','admin'),
  ('a0b10000-0000-4000-8000-000000002003','a0b10000-0000-4000-8000-000000000107','producer'),
  ('a0b10000-0000-4000-8000-000000002004','a0b10000-0000-4000-8000-000000000108','admin');

-- Org D has no entitlement row: run_of_show defaults to off.
INSERT INTO public.org_entitlements (org_id, feature, enabled) VALUES
  ('a0b10000-0000-4000-8000-000000002001','run_of_show',true),
  ('a0b10000-0000-4000-8000-000000002002','run_of_show',true),
  ('a0b10000-0000-4000-8000-000000002003','run_of_show',true);
INSERT INTO public.org_capabilities (org_id, capability, enabled) VALUES
  ('a0b10000-0000-4000-8000-000000002003','producer_can_edit_run_of_show',false);

INSERT INTO public.shows (id, org_id, program) VALUES
  ('a0b10000-0000-4000-8000-000000003001','a0b10000-0000-4000-8000-000000002001','RoS Live Show A'),
  ('a0b10000-0000-4000-8000-000000003002','a0b10000-0000-4000-8000-000000002002','RoS Live Show B'),
  ('a0b10000-0000-4000-8000-000000003003','a0b10000-0000-4000-8000-000000002003','RoS Live Show C'),
  ('a0b10000-0000-4000-8000-000000003004','a0b10000-0000-4000-8000-000000002004','RoS Live Show D');

INSERT INTO public.show_dates (id, show_id, date, org_id, session_1, session_2) VALUES
  ('a0b10000-0000-4000-8000-000000004001','a0b10000-0000-4000-8000-000000003001',(now() AT TIME ZONE 'Europe/Berlin')::date,'a0b10000-0000-4000-8000-000000002001','19:30','21:00'),
  ('a0b10000-0000-4000-8000-000000004002','a0b10000-0000-4000-8000-000000003001','2099-05-01','a0b10000-0000-4000-8000-000000002001','19:00',null),
  ('a0b10000-0000-4000-8000-000000004003','a0b10000-0000-4000-8000-000000003001','2099-05-02','a0b10000-0000-4000-8000-000000002001','19:00',null),
  ('a0b10000-0000-4000-8000-000000004004','a0b10000-0000-4000-8000-000000003001','2099-05-03','a0b10000-0000-4000-8000-000000002001','19:00',null),
  ('a0b10000-0000-4000-8000-000000004005','a0b10000-0000-4000-8000-000000003001','2099-05-04','a0b10000-0000-4000-8000-000000002001','19:00',null),
  ('a0b10000-0000-4000-8000-000000004006','a0b10000-0000-4000-8000-000000003002','2099-05-01','a0b10000-0000-4000-8000-000000002002','19:00',null),
  ('a0b10000-0000-4000-8000-000000004007','a0b10000-0000-4000-8000-000000003003','2099-05-01','a0b10000-0000-4000-8000-000000002003','19:00',null),
  ('a0b10000-0000-4000-8000-000000004008','a0b10000-0000-4000-8000-000000003004','2099-05-01','a0b10000-0000-4000-8000-000000002004','19:00',null);

INSERT INTO public.artists (id, name, org_id, user_id) VALUES
  ('a0b10000-0000-4000-8000-000000005001','RoS Live Booked','a0b10000-0000-4000-8000-000000002001','a0b10000-0000-4000-8000-000000000103');
INSERT INTO public.bookings (id, show_date_id, artist_id, status, is_understudy, org_id) VALUES
  ('a0b10000-0000-4000-8000-000000006001','a0b10000-0000-4000-8000-000000004001','a0b10000-0000-4000-8000-000000005001','confirmed',false,'a0b10000-0000-4000-8000-000000002001');
SET session_replication_role = DEFAULT;

-- Sheets and rows as postgres with no JWT subject (the triggers derive org_id).
SELECT set_config('request.jwt.claims', '{}', true);
INSERT INTO public.run_of_show_sheets (id, show_date_id) VALUES
  ('a0b10000-0000-4000-8000-000000007001','a0b10000-0000-4000-8000-000000004001'),
  ('a0b10000-0000-4000-8000-000000007002','a0b10000-0000-4000-8000-000000004002'),
  ('a0b10000-0000-4000-8000-000000007003','a0b10000-0000-4000-8000-000000004003'),
  ('a0b10000-0000-4000-8000-000000007004','a0b10000-0000-4000-8000-000000004004'),
  ('a0b10000-0000-4000-8000-000000007005','a0b10000-0000-4000-8000-000000004006'),
  ('a0b10000-0000-4000-8000-000000007006','a0b10000-0000-4000-8000-000000004007'),
  ('a0b10000-0000-4000-8000-000000007007','a0b10000-0000-4000-8000-000000004008');
INSERT INTO public.run_of_show_rows (id, sheet_id, position, kind, title, duration_seconds, timed) VALUES
  ('a0b10000-0000-4000-8000-000000008011','a0b10000-0000-4000-8000-000000007001',0,'section','Act one',null,true),
  ('a0b10000-0000-4000-8000-000000008012','a0b10000-0000-4000-8000-000000007001',1,'item','Opening',300,true),
  ('a0b10000-0000-4000-8000-000000008013','a0b10000-0000-4000-8000-000000007001',2,'note','Doors close',null,true),
  ('a0b10000-0000-4000-8000-000000008014','a0b10000-0000-4000-8000-000000007001',3,'item','Untimed',120,false),
  ('a0b10000-0000-4000-8000-000000008015','a0b10000-0000-4000-8000-000000007001',4,'item','Song',240,true),
  ('a0b10000-0000-4000-8000-000000008016','a0b10000-0000-4000-8000-000000007001',5,'item','Speech',180,true),
  ('a0b10000-0000-4000-8000-000000008017','a0b10000-0000-4000-8000-000000007001',6,'item','Finale',60,true),
  ('a0b10000-0000-4000-8000-000000008018','a0b10000-0000-4000-8000-000000007001',7,'item','Encore',90,true),
  ('a0b10000-0000-4000-8000-000000008019','a0b10000-0000-4000-8000-000000007001',8,'item','Bows',30,true),
  ('a0b10000-0000-4000-8000-000000008021','a0b10000-0000-4000-8000-000000007002',0,'item','Only',100,true),
  ('a0b10000-0000-4000-8000-000000008022','a0b10000-0000-4000-8000-000000007002',1,'item','Two',50,true),
  ('a0b10000-0000-4000-8000-000000008031','a0b10000-0000-4000-8000-000000007003',0,'section','Just a section',null,true),
  ('a0b10000-0000-4000-8000-000000008032','a0b10000-0000-4000-8000-000000007003',1,'note','Just a note',null,true),
  ('a0b10000-0000-4000-8000-000000008041','a0b10000-0000-4000-8000-000000007004',0,'item','First',60,true),
  ('a0b10000-0000-4000-8000-000000008042','a0b10000-0000-4000-8000-000000007004',1,'item','Second',60,true),
  ('a0b10000-0000-4000-8000-000000008051','a0b10000-0000-4000-8000-000000007005',0,'item','Org B row',60,true),
  ('a0b10000-0000-4000-8000-000000008061','a0b10000-0000-4000-8000-000000007006',0,'item','Org C row',60,true),
  ('a0b10000-0000-4000-8000-000000008071','a0b10000-0000-4000-8000-000000007007',0,'item','Org D row',60,true);

-- Sample org fixtures need the write switch (the guard refuses them otherwise).
SELECT set_config('showflow.sample_write', 'on', true);
INSERT INTO public.organizations (id, name, slug, sample_kind, sample_lang) VALUES
  ('a0b10000-0000-4000-8000-000000002009','RoS Live Sample','roslive-sample-test','production','en');
INSERT INTO public.sample_state (org_id, artist_user_id, artist_name) VALUES
  ('a0b10000-0000-4000-8000-000000002009', null, 'Lena Hoffmann');
INSERT INTO public.org_memberships (org_id, user_id, role) VALUES
  ('a0b10000-0000-4000-8000-000000002009','a0b10000-0000-4000-8000-000000000109','admin');
INSERT INTO public.org_entitlements (org_id, feature, enabled) VALUES
  ('a0b10000-0000-4000-8000-000000002009','run_of_show',true);
INSERT INTO public.shows (id, org_id, program) VALUES
  ('a0b10000-0000-4000-8000-000000003009','a0b10000-0000-4000-8000-000000002009','RoS Live Sample Show');
INSERT INTO public.show_dates (id, show_id, date, org_id) VALUES
  ('a0b10000-0000-4000-8000-000000004009','a0b10000-0000-4000-8000-000000003009','2099-05-01','a0b10000-0000-4000-8000-000000002009');
INSERT INTO public.run_of_show_sheets (id, show_date_id) VALUES
  ('a0b10000-0000-4000-8000-000000007009','a0b10000-0000-4000-8000-000000004009');
INSERT INTO public.run_of_show_rows (id, sheet_id, position, kind, title, duration_seconds) VALUES
  ('a0b10000-0000-4000-8000-000000008091','a0b10000-0000-4000-8000-000000007009',0,'item','Sample row',60);
SELECT set_config('showflow.sample_write', 'off', true);

-- RPC results, written in the caller's role and read back as postgres.
CREATE TEMP TABLE ros_res (label text PRIMARY KEY, res jsonb) ON COMMIT DROP;
GRANT ALL ON ros_res TO authenticated, anon;

-- ── 1. Structure ────────────────────────────────────────────────────────────
SELECT has_table('public', 'run_of_show_live', 'run_of_show_live exists');
SELECT has_table('public', 'run_of_show_live_log', 'run_of_show_live_log exists');
SELECT has_column('public', 'run_of_show_sheets', 'live_notes_column', 'run_of_show_sheets.live_notes_column exists');
SELECT ok(
  (SELECT bool_and(relrowsecurity) FROM pg_class
    WHERE oid IN ('public.run_of_show_live'::regclass, 'public.run_of_show_live_log'::regclass)),
  'RLS is on for both tables');
SELECT is(
  (SELECT count(*)::int FROM pg_policies
    WHERE schemaname = 'public' AND tablename IN ('run_of_show_live', 'run_of_show_live_log')
      AND policyname = 'org_isolation' AND permissive = 'RESTRICTIVE'),
  2, 'both tables carry the RESTRICTIVE org_isolation policy');
SELECT is(
  (SELECT count(*)::int FROM pg_policies
    WHERE schemaname = 'public' AND tablename IN ('run_of_show_live', 'run_of_show_live_log')
      AND permissive = 'PERMISSIVE' AND cmd <> 'SELECT'),
  0, 'no permissive write policy on either table');
SELECT has_trigger('public', 'run_of_show_live', 'zz_sample_readonly_guard', 'run_of_show_live has the sample guard');
SELECT has_trigger('public', 'run_of_show_live_log', 'zz_sample_readonly_guard', 'run_of_show_live_log has the sample guard');
SELECT ok(
  EXISTS (SELECT 1 FROM pg_publication_tables
           WHERE pubname = 'supabase_realtime' AND schemaname = 'public' AND tablename = 'run_of_show_live'),
  'run_of_show_live is in supabase_realtime');
SELECT ok(
  NOT EXISTS (SELECT 1 FROM pg_publication_tables
               WHERE pubname = 'supabase_realtime' AND schemaname = 'public' AND tablename = 'run_of_show_live_log'),
  'run_of_show_live_log is not in supabase_realtime');
SELECT ok(
  NOT has_table_privilege('authenticated', 'public.run_of_show_live', 'INSERT')
  AND NOT has_table_privilege('authenticated', 'public.run_of_show_live', 'UPDATE')
  AND NOT has_table_privilege('authenticated', 'public.run_of_show_live', 'DELETE')
  AND NOT has_table_privilege('authenticated', 'public.run_of_show_live_log', 'INSERT')
  AND NOT has_table_privilege('authenticated', 'public.run_of_show_live_log', 'UPDATE')
  AND NOT has_table_privilege('authenticated', 'public.run_of_show_live_log', 'DELETE')
  AND NOT has_table_privilege('anon', 'public.run_of_show_live', 'INSERT')
  AND NOT has_table_privilege('anon', 'public.run_of_show_live_log', 'DELETE'),
  'authenticated and anon have no INSERT, UPDATE or DELETE on either table');
SELECT ok(
  has_table_privilege('authenticated', 'public.run_of_show_live', 'SELECT')
  AND has_table_privilege('authenticated', 'public.run_of_show_live_log', 'SELECT'),
  'authenticated may SELECT (RLS decides the rows)');
SELECT is(
  (SELECT count(*)::int FROM pg_proc
    WHERE oid IN ('public.run_of_show_live_state(uuid)'::regprocedure,
                  'public.run_of_show_is_live(uuid)'::regprocedure,
                  'public.start_run_of_show_live(uuid, smallint, boolean)'::regprocedure,
                  'public.step_run_of_show_live(uuid, int, text)'::regprocedure,
                  'public.pause_run_of_show_live(uuid, int)'::regprocedure,
                  'public.resume_run_of_show_live(uuid, int)'::regprocedure,
                  'public.end_run_of_show_live(uuid, int)'::regprocedure,
                  'public.take_over_run_of_show_live(uuid, int)'::regprocedure,
                  'public.set_run_of_show_live_notes_column(uuid, text)'::regprocedure)
      AND prosecdef
      AND has_function_privilege('authenticated', oid, 'execute')
      AND NOT has_function_privilege('anon', oid, 'execute')),
  9, 'the nine RPCs are SECURITY DEFINER, open to authenticated and closed to anon');
SELECT ok(
  NOT has_function_privilege('authenticated', 'public.run_of_show_live_json(uuid)', 'execute')
  AND NOT has_function_privilege('anon', 'public.run_of_show_live_json(uuid)', 'execute'),
  'the state helper is private');

-- ── 2. Who may call ─────────────────────────────────────────────────────────
-- Every mutating call, with %1$s for the sheet.
CREATE TEMP TABLE ros_calls (label text, q text) ON COMMIT DROP;
GRANT ALL ON ros_calls TO authenticated, anon;
INSERT INTO ros_calls VALUES
  ('start',  $q$ SELECT public.start_run_of_show_live('%1$s', 1::smallint, true) $q$),
  ('step',   $q$ SELECT public.step_run_of_show_live('%1$s', 0, 'next') $q$),
  ('pause',  $q$ SELECT public.pause_run_of_show_live('%1$s', 0) $q$),
  ('resume', $q$ SELECT public.resume_run_of_show_live('%1$s', 0) $q$),
  ('end',    $q$ SELECT public.end_run_of_show_live('%1$s', 0) $q$),
  ('take',   $q$ SELECT public.take_over_run_of_show_live('%1$s', 0) $q$),
  ('notes',  $q$ SELECT public.set_run_of_show_live_notes_column('%1$s', 'notes') $q$);
CREATE TEMP TABLE ros_reads (label text, q text) ON COMMIT DROP;
GRANT ALL ON ros_reads TO authenticated, anon;
INSERT INTO ros_reads VALUES
  ('state',   $q$ SELECT public.run_of_show_live_state('%1$s') $q$),
  ('is_live', $q$ SELECT public.run_of_show_is_live('%1$s') $q$);

-- A producer of org C, where Edit run of show is off: reads yes, writes no.
SELECT set_config('request.jwt.claims','{"sub":"a0b10000-0000-4000-8000-000000000107","role":"authenticated"}',true);
SET LOCAL ROLE authenticated;
SELECT is(public.run_of_show_live_state('a0b10000-0000-4000-8000-000000007006')->'state'->>'state', 'idle',
  'a producer without Edit run of show reads the state (idle)');
SELECT is(public.run_of_show_is_live('a0b10000-0000-4000-8000-000000007006'), false,
  'a producer without Edit run of show reads run_of_show_is_live');
SELECT throws_ok(format(c.q, 'a0b10000-0000-4000-8000-000000007006'), '42501', 'run_of_show_forbidden',
  'a producer without Edit run of show is refused: ' || c.label)
  FROM ros_calls c ORDER BY c.label;
RESET ROLE;
SELECT is((SELECT count(*)::int FROM public.run_of_show_live WHERE sheet_id = 'a0b10000-0000-4000-8000-000000007006'), 0,
  'the read did not insert a live row');

-- An admin of org B on org A's sheet.
SELECT set_config('request.jwt.claims','{"sub":"a0b10000-0000-4000-8000-000000000105","role":"authenticated"}',true);
SET LOCAL ROLE authenticated;
SELECT throws_ok(format(c.q, 'a0b10000-0000-4000-8000-000000007001'), '42501', 'run_of_show_forbidden',
  'another org''s admin is refused: ' || c.label)
  FROM (SELECT * FROM ros_calls UNION ALL SELECT * FROM ros_reads) c ORDER BY c.label;
RESET ROLE;

-- The booked artist of org A.
SELECT set_config('request.jwt.claims','{"sub":"a0b10000-0000-4000-8000-000000000103","role":"authenticated"}',true);
SET LOCAL ROLE authenticated;
SELECT throws_ok(format(c.q, 'a0b10000-0000-4000-8000-000000007001'), '42501', 'run_of_show_forbidden',
  'the booked artist is refused: ' || c.label)
  FROM (SELECT * FROM ros_calls UNION ALL SELECT * FROM ros_reads) c ORDER BY c.label;
RESET ROLE;

-- anon: no execute grant at all.
SELECT set_config('request.jwt.claims','{"role":"anon"}',true);
SET LOCAL ROLE anon;
SELECT throws_ok(format(c.q, 'a0b10000-0000-4000-8000-000000007001'), '42501', NULL,
  'anon is refused: ' || c.label)
  FROM (SELECT * FROM ros_calls UNION ALL SELECT * FROM ros_reads) c ORDER BY c.label;
RESET ROLE;

-- An admin of org D, where the entitlement is off.
SELECT set_config('request.jwt.claims','{"sub":"a0b10000-0000-4000-8000-000000000108","role":"authenticated"}',true);
SET LOCAL ROLE authenticated;
SELECT throws_ok(format(c.q, 'a0b10000-0000-4000-8000-000000007007'), '42501', 'run_of_show_forbidden',
  'entitlement off is refused: ' || c.label)
  FROM (SELECT * FROM ros_calls UNION ALL SELECT * FROM ros_reads) c ORDER BY c.label;
RESET ROLE;

-- An unknown sheet.
SELECT set_config('request.jwt.claims','{"sub":"a0b10000-0000-4000-8000-000000000101","role":"authenticated"}',true);
SET LOCAL ROLE authenticated;
SELECT throws_ok($$ SELECT public.start_run_of_show_live('a0b10000-0000-4000-8000-00000000ffff', 1::smallint, true) $$,
  '42501', 'run_of_show_forbidden', 'an unknown sheet is refused');
RESET ROLE;

-- ── 3. Start ────────────────────────────────────────────────────────────────
SELECT set_config('request.jwt.claims','{"sub":"a0b10000-0000-4000-8000-000000000101","role":"authenticated"}',true);
SET LOCAL ROLE authenticated;
SELECT is(public.run_of_show_live_state('a0b10000-0000-4000-8000-000000007001')->'state'->>'step_seq', '0',
  'idle default: step_seq 0');
INSERT INTO ros_res SELECT 'start', public.start_run_of_show_live('a0b10000-0000-4000-8000-000000007001', 1::smallint, true);
INSERT INTO ros_res SELECT 'start_again', public.start_run_of_show_live('a0b10000-0000-4000-8000-000000007001', 2::smallint, false);
INSERT INTO ros_res SELECT 'start_no_rows', public.start_run_of_show_live('a0b10000-0000-4000-8000-000000007003', 1::smallint, true);
INSERT INTO ros_res SELECT 'start_rehearsal', public.start_run_of_show_live('a0b10000-0000-4000-8000-000000007002', 1::smallint, false);
INSERT INTO ros_res SELECT 'read_admin', public.run_of_show_live_state('a0b10000-0000-4000-8000-000000007001');
SELECT ok(public.run_of_show_is_live('a0b10000-0000-4000-8000-000000007001'), 'run_of_show_is_live is true while live');
RESET ROLE;

SELECT is((SELECT res->>'ok' FROM ros_res WHERE label = 'start'), 'true', 'start: ok');
SELECT ok((SELECT res ? 'reason' AND res->'reason' = 'null'::jsonb FROM ros_res WHERE label = 'start'), 'start: reason is null');
SELECT is((SELECT res->'state'->>'state' FROM ros_res WHERE label = 'start'), 'live', 'start: state live');
SELECT is((SELECT res->'state'->>'step_seq' FROM ros_res WHERE label = 'start'), '1', 'start: step_seq 1');
SELECT is((SELECT res->'state'->>'current_row_id' FROM ros_res WHERE label = 'start'),
  'a0b10000-0000-4000-8000-000000008012', 'start: the current row is the first callable row (the section is skipped)');
SELECT ok((SELECT res->'state'->>'run_id' IS NOT NULL FROM ros_res WHERE label = 'start'), 'start: a run_id');
SELECT is((SELECT res->'state'->>'caller_user_id' FROM ros_res WHERE label = 'start'),
  'a0b10000-0000-4000-8000-000000000101', 'start: the caller is the user who pressed Go live');
SELECT is((SELECT res->'state'->>'caller_name' FROM ros_res WHERE label = 'start'), 'Ada Admin',
  'start: caller_name comes from profiles.display_name');
SELECT is((SELECT (res->'state'->>'planned_start_at')::timestamptz FROM ros_res WHERE label = 'start'),
  (((now() AT TIME ZONE 'Europe/Berlin')::date + time '19:30') AT TIME ZONE 'Europe/Berlin'),
  'start today: planned_start_at is session 1 on the show date in Europe/Berlin');
SELECT is((SELECT (res->'state'->>'show_started_at')::timestamptz FROM ros_res WHERE label = 'start'), now(),
  'start: show_started_at is now');
SELECT is((SELECT (res->'state'->>'current_started_at')::timestamptz FROM ros_res WHERE label = 'start'), now(),
  'start: current_started_at is now');
SELECT is((SELECT (res->'state'->>'last_activity_at')::timestamptz FROM ros_res WHERE label = 'start'), now(),
  'start: last_activity_at is now');
SELECT is((SELECT res->'state'->>'session' FROM ros_res WHERE label = 'start'), '1', 'start: session 1');
SELECT is((SELECT (res->>'server_now')::timestamptz FROM ros_res WHERE label = 'start'), now(), 'start: server_now');
SELECT is(
  (SELECT count(*)::int FROM public.run_of_show_live_log
    WHERE sheet_id = 'a0b10000-0000-4000-8000-000000007001'),
  1, 'start: one log row');
SELECT is(
  (SELECT row(row_id, title, planned_seconds, started_at, ended_at, paused_seconds, run_id)::text
     FROM public.run_of_show_live_log WHERE sheet_id = 'a0b10000-0000-4000-8000-000000007001'),
  row('a0b10000-0000-4000-8000-000000008012'::uuid, 'Opening'::text, 300, now(), null::timestamptz, 0,
      (SELECT (res->'state'->>'run_id')::uuid FROM ros_res WHERE label = 'start'))::text,
  'start: the open log row snapshots the title and planned seconds');
SELECT is((SELECT res->>'ok' || '/' || (res->>'reason') FROM ros_res WHERE label = 'start_again'), 'false/already_live',
  'start while live: already_live (the sequential stand-in for two concurrent starts)');
SELECT is((SELECT res->'state'->>'step_seq' FROM ros_res WHERE label = 'start_again'), '1',
  'start while live: the state is unchanged');
SELECT is((SELECT res->>'ok' || '/' || (res->>'reason') FROM ros_res WHERE label = 'start_no_rows'), 'false/no_rows',
  'start with no callable rows: no_rows');
SELECT is((SELECT res->'state'->>'state' FROM ros_res WHERE label = 'start_no_rows'), 'idle',
  'start with no callable rows: still idle');
SELECT is((SELECT (res->'state'->>'planned_start_at')::timestamptz FROM ros_res WHERE label = 'start_rehearsal'), now(),
  'start on another day: planned_start_at is the moment Go live was pressed');
SELECT is((SELECT res->'state'->>'keep_times' FROM ros_res WHERE label = 'start_rehearsal'), 'false',
  'start: keep_times is stored');
SELECT is((SELECT res->'state'->>'state' FROM ros_res WHERE label = 'read_admin'), 'live',
  'run_of_show_live_state reads the live row');

-- Who sees the tables.
SELECT set_config('request.jwt.claims','{"sub":"a0b10000-0000-4000-8000-000000000102","role":"authenticated"}',true);
SET LOCAL ROLE authenticated;
SELECT is((SELECT count(*)::int FROM public.run_of_show_live WHERE sheet_id = 'a0b10000-0000-4000-8000-000000007001'), 1,
  'the producer selects the live row');
SELECT is((SELECT count(*)::int FROM public.run_of_show_live_log WHERE sheet_id = 'a0b10000-0000-4000-8000-000000007001'), 1,
  'the producer selects the log');
SELECT is(public.run_of_show_live_state('a0b10000-0000-4000-8000-000000007001')->'state'->>'state', 'live',
  'the producer reads the state');
RESET ROLE;
SELECT set_config('request.jwt.claims','{"sub":"a0b10000-0000-4000-8000-000000000101","role":"authenticated"}',true);
SET LOCAL ROLE authenticated;
SELECT is((SELECT count(*)::int FROM public.run_of_show_live), 3, 'the admin selects the org''s live rows');
SELECT throws_ok($$ UPDATE public.run_of_show_live SET step_seq = 99 $$, '42501', NULL,
  'the admin cannot update the live row directly');
SELECT throws_ok($$ DELETE FROM public.run_of_show_live_log $$, '42501', NULL,
  'the admin cannot delete log rows directly');
RESET ROLE;
SELECT set_config('request.jwt.claims','{"sub":"a0b10000-0000-4000-8000-000000000103","role":"authenticated"}',true);
SET LOCAL ROLE authenticated;
SELECT is((SELECT count(*)::int FROM public.run_of_show_live), 0, 'the booked artist selects no live row');
SELECT is((SELECT count(*)::int FROM public.run_of_show_live_log), 0, 'the booked artist selects no log row');
RESET ROLE;
SELECT set_config('request.jwt.claims','{"sub":"a0b10000-0000-4000-8000-000000000105","role":"authenticated"}',true);
SET LOCAL ROLE authenticated;
SELECT is((SELECT count(*)::int FROM public.run_of_show_live), 0, 'another org''s admin selects no live row');
SELECT is((SELECT count(*)::int FROM public.run_of_show_live_log), 0, 'another org''s admin selects no log row');
RESET ROLE;
SELECT set_config('request.jwt.claims','{"role":"anon"}',true);
SET LOCAL ROLE anon;
SELECT throws_ok('SELECT count(*) FROM public.run_of_show_live', '42501', NULL,
  'anon has no SELECT on run_of_show_live');
SELECT throws_ok('SELECT count(*) FROM public.run_of_show_live_log', '42501', NULL,
  'anon has no SELECT on run_of_show_live_log');
RESET ROLE;

-- ── 4. Next and back ────────────────────────────────────────────────────────
-- A leftover paused_seconds proves the step resets it.
UPDATE public.run_of_show_live SET paused_seconds = 7 WHERE sheet_id = 'a0b10000-0000-4000-8000-000000007001';
SELECT set_config('request.jwt.claims','{"sub":"a0b10000-0000-4000-8000-000000000101","role":"authenticated"}',true);
SET LOCAL ROLE authenticated;
INSERT INTO ros_res SELECT 'next1', public.step_run_of_show_live('a0b10000-0000-4000-8000-000000007001', 1, 'next');
INSERT INTO ros_res SELECT 'next_stale', public.step_run_of_show_live('a0b10000-0000-4000-8000-000000007001', 1, 'next');
SELECT throws_ok($$ SELECT public.step_run_of_show_live('a0b10000-0000-4000-8000-000000007001', 2, 'sideways') $$,
  '22023', 'run_of_show_bad_direction', 'an unknown direction is refused');
RESET ROLE;
SELECT set_config('request.jwt.claims','{"sub":"a0b10000-0000-4000-8000-000000000106","role":"authenticated"}',true);
SET LOCAL ROLE authenticated;
INSERT INTO ros_res SELECT 'next_other', public.step_run_of_show_live('a0b10000-0000-4000-8000-000000007001', 2, 'next');
RESET ROLE;
SELECT set_config('request.jwt.claims','{"sub":"a0b10000-0000-4000-8000-000000000101","role":"authenticated"}',true);
SET LOCAL ROLE authenticated;
INSERT INTO ros_res SELECT 'back1', public.step_run_of_show_live('a0b10000-0000-4000-8000-000000007001', 2, 'back');
INSERT INTO ros_res SELECT 'back_first', public.step_run_of_show_live('a0b10000-0000-4000-8000-000000007001', 3, 'back');
INSERT INTO ros_res SELECT 'next2', public.step_run_of_show_live('a0b10000-0000-4000-8000-000000007001', 3, 'next');
RESET ROLE;

SELECT is((SELECT res->>'ok' FROM ros_res WHERE label = 'next1'), 'true', 'next: ok');
SELECT is((SELECT res->'state'->>'current_row_id' FROM ros_res WHERE label = 'next1'),
  'a0b10000-0000-4000-8000-000000008015', 'next skips the note and the untimed item');
SELECT is((SELECT res->'state'->>'step_seq' FROM ros_res WHERE label = 'next1'), '2', 'next bumps step_seq');
SELECT is((SELECT res->'state'->>'paused_seconds' FROM ros_res WHERE label = 'next1'), '0', 'next resets paused_seconds');
SELECT is((SELECT (res->'state'->>'current_started_at')::timestamptz FROM ros_res WHERE label = 'next1'), now(),
  'next resets current_started_at');
SELECT is((SELECT res->>'ok' || '/' || (res->>'reason') FROM ros_res WHERE label = 'next_stale'), 'false/stale',
  'next with the old step_seq: stale');
SELECT is((SELECT res->'state'->>'current_row_id' || '/' || (res->'state'->>'step_seq') FROM ros_res WHERE label = 'next_stale'),
  'a0b10000-0000-4000-8000-000000008015/2', 'stale returns the unchanged current state');
SELECT is((SELECT res->>'ok' || '/' || (res->>'reason') FROM ros_res WHERE label = 'next_other'), 'false/not_caller',
  'next by another editor: not_caller');
SELECT is((SELECT res->'state'->>'current_row_id' FROM ros_res WHERE label = 'back1'),
  'a0b10000-0000-4000-8000-000000008012', 'back skips the untimed item and the note');
SELECT is((SELECT res->>'ok' || '/' || (res->>'reason') FROM ros_res WHERE label = 'back_first'), 'false/no_back',
  'back on the first callable row: no_back');
SELECT is((SELECT res->'state'->>'step_seq' FROM ros_res WHERE label = 'back_first'), '3', 'no_back does not bump step_seq');
SELECT is((SELECT res->'state'->>'current_row_id' FROM ros_res WHERE label = 'next2'),
  'a0b10000-0000-4000-8000-000000008015', 'next again goes to Song');
SELECT is(
  (SELECT count(*)::int FROM public.run_of_show_live_log WHERE row_id = 'a0b10000-0000-4000-8000-000000008012'),
  2, 'back logs a new play of the previous row (Decision 5)');
SELECT is(
  (SELECT count(*)::int FROM public.run_of_show_live_log
    WHERE sheet_id = 'a0b10000-0000-4000-8000-000000007001' AND ended_at IS NULL),
  1, 'exactly one log row is open');
SELECT is(
  (SELECT row_id FROM public.run_of_show_live_log
    WHERE sheet_id = 'a0b10000-0000-4000-8000-000000007001' AND ended_at IS NULL),
  'a0b10000-0000-4000-8000-000000008015'::uuid, 'the open log row is the current row');
SELECT is(
  (SELECT count(*)::int FROM public.run_of_show_live_log
    WHERE sheet_id = 'a0b10000-0000-4000-8000-000000007001' AND ended_at = now()),
  3, 'each step closed the previous log row');

-- ── 5. Reorder while live (Review Focus 2) ──────────────────────────────────
SELECT set_config('request.jwt.claims','{"sub":"a0b10000-0000-4000-8000-000000000101","role":"authenticated"}',true);
SET LOCAL ROLE authenticated;
SELECT lives_ok(
  $$ SELECT public.reorder_run_of_show_rows('a0b10000-0000-4000-8000-000000007001', array[
       'a0b10000-0000-4000-8000-000000008011','a0b10000-0000-4000-8000-000000008012',
       'a0b10000-0000-4000-8000-000000008013','a0b10000-0000-4000-8000-000000008014',
       'a0b10000-0000-4000-8000-000000008015','a0b10000-0000-4000-8000-000000008017',
       'a0b10000-0000-4000-8000-000000008016','a0b10000-0000-4000-8000-000000008018',
       'a0b10000-0000-4000-8000-000000008019']::uuid[]) $$,
  'a reorder while live succeeds (Finale moves right after the current row)');
INSERT INTO ros_res SELECT 'next_reordered', public.step_run_of_show_live('a0b10000-0000-4000-8000-000000007001', 4, 'next');
INSERT INTO ros_res SELECT 'next_speech', public.step_run_of_show_live('a0b10000-0000-4000-8000-000000007001', 5, 'next');
RESET ROLE;
SELECT is((SELECT res->'state'->>'current_row_id' FROM ros_res WHERE label = 'next_reordered'),
  'a0b10000-0000-4000-8000-000000008017', 'next follows today''s order: Finale');
SELECT is((SELECT res->'state'->>'current_row_id' FROM ros_res WHERE label = 'next_speech'),
  'a0b10000-0000-4000-8000-000000008016', 'then Speech');

-- ── 6. The current row is deleted (Review Focus 1) ──────────────────────────
SELECT set_config('request.jwt.claims','{"sub":"a0b10000-0000-4000-8000-000000000101","role":"authenticated"}',true);
SET LOCAL ROLE authenticated;
DELETE FROM public.run_of_show_rows WHERE id = 'a0b10000-0000-4000-8000-000000008016';
INSERT INTO ros_res SELECT 'after_delete', public.run_of_show_live_state('a0b10000-0000-4000-8000-000000007001');
INSERT INTO ros_res SELECT 'next_from_null', public.step_run_of_show_live('a0b10000-0000-4000-8000-000000007001', 6, 'next');
DELETE FROM public.run_of_show_rows WHERE id = 'a0b10000-0000-4000-8000-000000008018';
INSERT INTO ros_res SELECT 'back_from_null', public.step_run_of_show_live('a0b10000-0000-4000-8000-000000007001', 7, 'back');
INSERT INTO ros_res SELECT 'next_bows', public.step_run_of_show_live('a0b10000-0000-4000-8000-000000007001', 8, 'next');
INSERT INTO ros_res SELECT 'next_last', public.step_run_of_show_live('a0b10000-0000-4000-8000-000000007001', 9, 'next');
RESET ROLE;
SELECT ok((SELECT res->'state'->'current_row_id' = 'null'::jsonb FROM ros_res WHERE label = 'after_delete'),
  'deleting the current row nulls current_row_id');
SELECT is((SELECT res->'state'->>'state' FROM ros_res WHERE label = 'after_delete'), 'live', 'the run stays live');
SELECT is((SELECT res->'state'->>'current_row_id' FROM ros_res WHERE label = 'next_from_null'),
  'a0b10000-0000-4000-8000-000000008018', 'next from no current row: the first callable row not played in this run');
SELECT is((SELECT res->'state'->>'current_row_id' FROM ros_res WHERE label = 'back_from_null'),
  'a0b10000-0000-4000-8000-000000008017', 'back from no current row: the last played row still on the sheet');
SELECT is((SELECT res->'state'->>'current_row_id' FROM ros_res WHERE label = 'next_bows'),
  'a0b10000-0000-4000-8000-000000008019', 'next goes on to Bows');
SELECT is((SELECT res->>'ok' || '/' || (res->>'reason') FROM ros_res WHERE label = 'next_last'), 'false/no_next',
  'next on the last callable row: no_next');
SELECT is((SELECT count(*)::int FROM public.run_of_show_live_log WHERE sheet_id = 'a0b10000-0000-4000-8000-000000007001' AND row_id IS NULL),
  2, 'log rows of deleted rows keep their title with row_id null');

-- ── 7. Pause and resume (Review Focus 5, Decision 9) ────────────────────────
SELECT set_config('request.jwt.claims','{"sub":"a0b10000-0000-4000-8000-000000000101","role":"authenticated"}',true);
SET LOCAL ROLE authenticated;
INSERT INTO ros_res SELECT 'resume_live', public.resume_run_of_show_live('a0b10000-0000-4000-8000-000000007001', 9);
INSERT INTO ros_res SELECT 'pause', public.pause_run_of_show_live('a0b10000-0000-4000-8000-000000007001', 9);
INSERT INTO ros_res SELECT 'pause_again', public.pause_run_of_show_live('a0b10000-0000-4000-8000-000000007001', 10);
SELECT ok(public.run_of_show_is_live('a0b10000-0000-4000-8000-000000007001'), 'run_of_show_is_live is true while paused');
RESET ROLE;
SELECT is((SELECT res->>'ok' || '/' || (res->>'reason') FROM ros_res WHERE label = 'resume_live'), 'false/not_live',
  'resume when not paused: not_live');
SELECT is((SELECT res->'state'->>'state' || '/' || (res->'state'->>'step_seq') FROM ros_res WHERE label = 'pause'), 'paused/10',
  'pause: state paused, step_seq bumped');
SELECT is((SELECT (res->'state'->>'paused_at')::timestamptz FROM ros_res WHERE label = 'pause'), now(), 'pause sets paused_at');
SELECT is((SELECT res->>'ok' || '/' || (res->>'reason') FROM ros_res WHERE label = 'pause_again'), 'false/not_live',
  'pause when paused: not_live');

UPDATE public.run_of_show_live SET paused_at = now() - interval '30 seconds'
 WHERE sheet_id = 'a0b10000-0000-4000-8000-000000007001';
SELECT set_config('request.jwt.claims','{"sub":"a0b10000-0000-4000-8000-000000000101","role":"authenticated"}',true);
SET LOCAL ROLE authenticated;
INSERT INTO ros_res SELECT 'resume', public.resume_run_of_show_live('a0b10000-0000-4000-8000-000000007001', 10);
RESET ROLE;
SELECT is((SELECT res->'state'->>'state' || '/' || (res->'state'->>'step_seq') FROM ros_res WHERE label = 'resume'), 'live/11',
  'resume: state live, step_seq bumped');
SELECT ok((SELECT res->'state'->'paused_at' = 'null'::jsonb FROM ros_res WHERE label = 'resume'), 'resume clears paused_at');
SELECT is((SELECT res->'state'->>'paused_seconds' FROM ros_res WHERE label = 'resume'), '30',
  'resume adds the paused span to the live row');
SELECT is(
  (SELECT paused_seconds FROM public.run_of_show_live_log
    WHERE sheet_id = 'a0b10000-0000-4000-8000-000000007001' AND ended_at IS NULL),
  30, 'resume adds the paused span to the open log row');

-- Back while paused: the closing row gets the span, the new row starts paused at zero.
SELECT set_config('request.jwt.claims','{"sub":"a0b10000-0000-4000-8000-000000000101","role":"authenticated"}',true);
SET LOCAL ROLE authenticated;
INSERT INTO ros_res SELECT 'pause2', public.pause_run_of_show_live('a0b10000-0000-4000-8000-000000007001', 11);
RESET ROLE;
UPDATE public.run_of_show_live SET paused_at = now() - interval '20 seconds'
 WHERE sheet_id = 'a0b10000-0000-4000-8000-000000007001';
SELECT set_config('request.jwt.claims','{"sub":"a0b10000-0000-4000-8000-000000000101","role":"authenticated"}',true);
SET LOCAL ROLE authenticated;
INSERT INTO ros_res SELECT 'back_paused', public.step_run_of_show_live('a0b10000-0000-4000-8000-000000007001', 12, 'back');
RESET ROLE;
SELECT is((SELECT res->'state'->>'state' || '/' || (res->'state'->>'current_row_id') FROM ros_res WHERE label = 'back_paused'),
  'paused/a0b10000-0000-4000-8000-000000008017', 'back while paused steps and stays paused');
SELECT is((SELECT (res->'state'->>'paused_at')::timestamptz FROM ros_res WHERE label = 'back_paused'), now(),
  'the new row starts paused now');
SELECT is((SELECT res->'state'->>'paused_seconds' FROM ros_res WHERE label = 'back_paused'), '0',
  'the new row starts at zero paused seconds');
SELECT is(
  (SELECT paused_seconds FROM public.run_of_show_live_log
    WHERE sheet_id = 'a0b10000-0000-4000-8000-000000007001' AND row_id = 'a0b10000-0000-4000-8000-000000008019'),
  50, 'the closing log row gets the paused span added (30 + 20)');

UPDATE public.run_of_show_live SET paused_at = now() - interval '10 seconds'
 WHERE sheet_id = 'a0b10000-0000-4000-8000-000000007001';
SELECT set_config('request.jwt.claims','{"sub":"a0b10000-0000-4000-8000-000000000101","role":"authenticated"}',true);
SET LOCAL ROLE authenticated;
INSERT INTO ros_res SELECT 'next_paused', public.step_run_of_show_live('a0b10000-0000-4000-8000-000000007001', 13, 'next');
RESET ROLE;
SELECT is((SELECT res->'state'->>'state' || '/' || (res->'state'->>'current_row_id') FROM ros_res WHERE label = 'next_paused'),
  'paused/a0b10000-0000-4000-8000-000000008019', 'next while paused steps and stays paused');
SELECT is(
  (SELECT paused_seconds FROM public.run_of_show_live_log
    WHERE sheet_id = 'a0b10000-0000-4000-8000-000000007001' AND row_id = 'a0b10000-0000-4000-8000-000000008017'
      AND ended_at IS NOT NULL ORDER BY started_at DESC, paused_seconds DESC LIMIT 1),
  10, 'next while paused adds the span to the closing log row');

-- End while paused.
UPDATE public.run_of_show_live SET paused_at = now() - interval '15 seconds'
 WHERE sheet_id = 'a0b10000-0000-4000-8000-000000007001';
SELECT set_config('request.jwt.claims','{"sub":"a0b10000-0000-4000-8000-000000000101","role":"authenticated"}',true);
SET LOCAL ROLE authenticated;
INSERT INTO ros_res SELECT 'end_paused', public.end_run_of_show_live('a0b10000-0000-4000-8000-000000007001', 14);
SELECT ok(NOT public.run_of_show_is_live('a0b10000-0000-4000-8000-000000007001'), 'run_of_show_is_live is false once ended');
RESET ROLE;
SELECT is((SELECT res->'state'->>'state' || '/' || (res->'state'->>'step_seq') FROM ros_res WHERE label = 'end_paused'), 'ended/15',
  'end: state ended, step_seq bumped');
SELECT is((SELECT (res->'state'->>'ended_at')::timestamptz FROM ros_res WHERE label = 'end_paused'), now(), 'end sets ended_at');
SELECT is(
  (SELECT count(*)::int FROM public.run_of_show_live_log
    WHERE sheet_id = 'a0b10000-0000-4000-8000-000000007001' AND ended_at IS NULL),
  0, 'end closes the open log row');
SELECT is(
  (SELECT paused_seconds FROM public.run_of_show_live_log
    WHERE sheet_id = 'a0b10000-0000-4000-8000-000000007001' AND row_id = 'a0b10000-0000-4000-8000-000000008019'
    ORDER BY paused_seconds LIMIT 1),
  15, 'end while paused adds the span to the closing log row');
SELECT is(
  (SELECT count(*)::int FROM public.run_of_show_live_log WHERE sheet_id = 'a0b10000-0000-4000-8000-000000007001'),
  11, 'a run that keeps its times keeps its log');

-- ── 8. Take over, end without keeping times, start again ────────────────────
SELECT set_config('request.jwt.claims','{"sub":"a0b10000-0000-4000-8000-000000000106","role":"authenticated"}',true);
SET LOCAL ROLE authenticated;
INSERT INTO ros_res SELECT 'take', public.take_over_run_of_show_live('a0b10000-0000-4000-8000-000000007002', 1);
RESET ROLE;
SELECT set_config('request.jwt.claims','{"sub":"a0b10000-0000-4000-8000-000000000101","role":"authenticated"}',true);
SET LOCAL ROLE authenticated;
INSERT INTO ros_res SELECT 'old_caller_stale', public.step_run_of_show_live('a0b10000-0000-4000-8000-000000007002', 1, 'next');
INSERT INTO ros_res SELECT 'old_caller_current', public.step_run_of_show_live('a0b10000-0000-4000-8000-000000007002', 2, 'next');
RESET ROLE;
SELECT set_config('request.jwt.claims','{"sub":"a0b10000-0000-4000-8000-000000000106","role":"authenticated"}',true);
SET LOCAL ROLE authenticated;
INSERT INTO ros_res SELECT 'new_caller_next', public.step_run_of_show_live('a0b10000-0000-4000-8000-000000007002', 2, 'next');
INSERT INTO ros_res SELECT 'end_rehearsal', public.end_run_of_show_live('a0b10000-0000-4000-8000-000000007002', 3);
INSERT INTO ros_res SELECT 'take_ended', public.take_over_run_of_show_live('a0b10000-0000-4000-8000-000000007002', 4);
INSERT INTO ros_res SELECT 'take_idle', public.take_over_run_of_show_live('a0b10000-0000-4000-8000-000000007003', 0);
INSERT INTO ros_res SELECT 'end_ended', public.end_run_of_show_live('a0b10000-0000-4000-8000-000000007002', 4);
INSERT INTO ros_res SELECT 'restart', public.start_run_of_show_live('a0b10000-0000-4000-8000-000000007002', 1::smallint, true);
RESET ROLE;
SELECT is((SELECT res->>'ok' FROM ros_res WHERE label = 'take'), 'true', 'take over: ok');
SELECT is((SELECT res->'state'->>'caller_user_id' || '/' || (res->'state'->>'caller_name') FROM ros_res WHERE label = 'take'),
  'a0b10000-0000-4000-8000-000000000106/Ben Admin', 'take over sets the new caller');
SELECT is((SELECT res->'state'->>'step_seq' FROM ros_res WHERE label = 'take'), '2', 'take over bumps step_seq');
SELECT is((SELECT res->>'reason' FROM ros_res WHERE label = 'old_caller_stale'), 'stale',
  'the previous caller''s next with the old seq: stale');
SELECT is((SELECT res->>'reason' FROM ros_res WHERE label = 'old_caller_current'), 'not_caller',
  'the previous caller''s next with the current seq: not_caller');
SELECT is((SELECT res->'state'->>'current_row_id' FROM ros_res WHERE label = 'new_caller_next'),
  'a0b10000-0000-4000-8000-000000008022', 'the new caller steps');
SELECT is((SELECT res->'state'->>'state' FROM ros_res WHERE label = 'end_rehearsal'), 'ended', 'the rehearsal ends');
SELECT is(
  (SELECT count(*)::int FROM public.run_of_show_live_log
    WHERE run_id = (SELECT (res->'state'->>'run_id')::uuid FROM ros_res WHERE label = 'start_rehearsal')),
  0, 'a run that does not keep its times deletes its log at end (Decision 6)');
SELECT is((SELECT res->>'ok' || '/' || (res->>'reason') FROM ros_res WHERE label = 'take_ended'), 'false/not_live',
  'take over when ended: not_live');
SELECT is((SELECT res->>'ok' || '/' || (res->>'reason') FROM ros_res WHERE label = 'take_idle'), 'false/not_live',
  'take over when idle: not_live');
SELECT is((SELECT res->>'ok' || '/' || (res->>'reason') FROM ros_res WHERE label = 'end_ended'), 'false/not_live',
  'end when ended: not_live');
SELECT is((SELECT res->>'ok' || '/' || (res->'state'->>'state') FROM ros_res WHERE label = 'restart'), 'true/live',
  'start from ended: live again');
SELECT isnt((SELECT res->'state'->>'run_id' FROM ros_res WHERE label = 'restart'),
  (SELECT res->'state'->>'run_id' FROM ros_res WHERE label = 'start_rehearsal'), 'start from ended: a new run_id');
SELECT is((SELECT res->'state'->>'step_seq' FROM ros_res WHERE label = 'restart'), '5',
  'start from ended keeps counting step_seq');
SELECT is((SELECT res->'state'->>'current_row_id' FROM ros_res WHERE label = 'restart'),
  'a0b10000-0000-4000-8000-000000008021', 'start from ended begins at the first callable row');

-- Deleting the caller's account nulls caller_user_id.
SELECT set_config('request.jwt.claims','{"sub":"a0b10000-0000-4000-8000-000000000110","role":"authenticated"}',true);
SET LOCAL ROLE authenticated;
INSERT INTO ros_res SELECT 'take_gone', public.take_over_run_of_show_live('a0b10000-0000-4000-8000-000000007002', 5);
RESET ROLE;
SELECT is((SELECT res->'state'->>'caller_user_id' FROM ros_res WHERE label = 'take_gone'),
  'a0b10000-0000-4000-8000-000000000110', 'the soon deleted user is the caller');
SELECT ok((SELECT res->'state'->'caller_name' = 'null'::jsonb FROM ros_res WHERE label = 'take_gone'),
  'a caller without a profile has caller_name null');
SELECT set_config('request.jwt.claims', '{}', true);
DELETE FROM auth.users WHERE id = 'a0b10000-0000-4000-8000-000000000110';
SELECT ok(
  (SELECT caller_user_id IS NULL AND state = 'live' FROM public.run_of_show_live
    WHERE sheet_id = 'a0b10000-0000-4000-8000-000000007002'),
  'deleting the caller''s auth user nulls caller_user_id and leaves the run live');
SELECT is(
  (SELECT last_activity_at FROM public.run_of_show_live WHERE sheet_id = 'a0b10000-0000-4000-8000-000000007002'),
  now(), 'the delete did not touch last_activity_at');

-- ── 9. Abandoned runs (Decision 11) ─────────────────────────────────────────
SELECT set_config('request.jwt.claims','{"sub":"a0b10000-0000-4000-8000-000000000101","role":"authenticated"}',true);
SET LOCAL ROLE authenticated;
INSERT INTO ros_res SELECT 'abandon1', public.start_run_of_show_live('a0b10000-0000-4000-8000-000000007004', 1::smallint, true);
RESET ROLE;
UPDATE public.run_of_show_live
   SET last_activity_at = now() - interval '13 hours',
       current_started_at = now() - interval '13 hours',
       show_started_at = now() - interval '13 hours'
 WHERE sheet_id = 'a0b10000-0000-4000-8000-000000007004';
UPDATE public.run_of_show_live_log SET started_at = now() - interval '13 hours'
 WHERE sheet_id = 'a0b10000-0000-4000-8000-000000007004';
SELECT set_config('request.jwt.claims','{"sub":"a0b10000-0000-4000-8000-000000000101","role":"authenticated"}',true);
SET LOCAL ROLE authenticated;
SELECT ok(NOT public.run_of_show_is_live('a0b10000-0000-4000-8000-000000007004'),
  'a run idle for 13 hours is not live');
INSERT INTO ros_res SELECT 'abandoned_step', public.step_run_of_show_live('a0b10000-0000-4000-8000-000000007004', 1, 'next');
INSERT INTO ros_res SELECT 'abandon2', public.start_run_of_show_live('a0b10000-0000-4000-8000-000000007004', 1::smallint, false);
RESET ROLE;
SELECT is((SELECT res->>'ok' || '/' || (res->>'reason') FROM ros_res WHERE label = 'abandoned_step'), 'false/not_live',
  'a step on an abandoned run: not_live');
SELECT is((SELECT res->>'ok' FROM ros_res WHERE label = 'abandon2'), 'true', 'start after an abandoned run succeeds');
SELECT isnt((SELECT res->'state'->>'run_id' FROM ros_res WHERE label = 'abandon2'),
  (SELECT res->'state'->>'run_id' FROM ros_res WHERE label = 'abandon1'), 'with a new run_id');
SELECT is(
  (SELECT ended_at FROM public.run_of_show_live_log
    WHERE run_id = (SELECT (res->'state'->>'run_id')::uuid FROM ros_res WHERE label = 'abandon1')),
  now() - interval '13 hours', 'the abandoned run''s open log row is closed at its last activity');

UPDATE public.run_of_show_live SET last_activity_at = now() - interval '13 hours'
 WHERE sheet_id = 'a0b10000-0000-4000-8000-000000007004';
SELECT set_config('request.jwt.claims','{"sub":"a0b10000-0000-4000-8000-000000000101","role":"authenticated"}',true);
SET LOCAL ROLE authenticated;
INSERT INTO ros_res SELECT 'abandon3', public.start_run_of_show_live('a0b10000-0000-4000-8000-000000007004', 1::smallint, true);
RESET ROLE;
SELECT is(
  (SELECT count(*)::int FROM public.run_of_show_live_log
    WHERE run_id = (SELECT (res->'state'->>'run_id')::uuid FROM ros_res WHERE label = 'abandon2')),
  0, 'an abandoned run that did not keep its times loses its log at the next Go live');
SELECT is(
  (SELECT count(*)::int FROM public.run_of_show_live_log
    WHERE run_id = (SELECT (res->'state'->>'run_id')::uuid FROM ros_res WHERE label = 'abandon1')),
  1, 'the earlier kept run keeps its log');

-- ── 10. Show while calling (live_notes_column) ──────────────────────────────
SELECT set_config('request.jwt.claims','{"sub":"a0b10000-0000-4000-8000-000000000101","role":"authenticated"}',true);
SET LOCAL ROLE authenticated;
SELECT lives_ok($$ SELECT public.set_run_of_show_live_notes_column('a0b10000-0000-4000-8000-000000007001', 'notes') $$,
  'a visible department column is accepted');
SELECT is((SELECT live_notes_column FROM public.run_of_show_sheets WHERE id = 'a0b10000-0000-4000-8000-000000007001'),
  'notes', 'live_notes_column is set');
SELECT throws_ok($$ SELECT public.set_run_of_show_live_notes_column('a0b10000-0000-4000-8000-000000007001', 'title') $$,
  '22023', 'run_of_show_unknown_column', 'a built-in key is refused');
SELECT throws_ok($$ SELECT public.set_run_of_show_live_notes_column('a0b10000-0000-4000-8000-000000007001', 'nope') $$,
  '22023', 'run_of_show_unknown_column', 'an unknown key is refused');
SELECT lives_ok($$ SELECT public.update_run_of_show_column('a0b10000-0000-4000-8000-000000007001', 'video', '{"visible":false}') $$,
  'hide the video column');
SELECT throws_ok($$ SELECT public.set_run_of_show_live_notes_column('a0b10000-0000-4000-8000-000000007001', 'video') $$,
  '22023', 'run_of_show_unknown_column', 'a hidden column is refused');
SELECT lives_ok($$ SELECT public.set_run_of_show_live_notes_column('a0b10000-0000-4000-8000-000000007001', null) $$,
  'null is accepted');
SELECT ok((SELECT live_notes_column IS NULL FROM public.run_of_show_sheets WHERE id = 'a0b10000-0000-4000-8000-000000007001'),
  'null clears live_notes_column');
SELECT lives_ok($$ SELECT public.set_run_of_show_live_notes_column('a0b10000-0000-4000-8000-000000007001', 'audio') $$,
  'pick the audio column');
SELECT lives_ok($$ SELECT public.update_run_of_show_column('a0b10000-0000-4000-8000-000000007001', 'audio', '{"visible":false}') $$,
  'hide the picked column');
SELECT is((SELECT live_notes_column FROM public.run_of_show_sheets WHERE id = 'a0b10000-0000-4000-8000-000000007001'),
  'audio', 'hiding the picked column keeps it');
SELECT lives_ok($$ SELECT public.remove_run_of_show_column('a0b10000-0000-4000-8000-000000007001', 'audio') $$,
  'remove the picked column');
SELECT ok((SELECT live_notes_column IS NULL FROM public.run_of_show_sheets WHERE id = 'a0b10000-0000-4000-8000-000000007001'),
  'removing the picked column nulls live_notes_column');

-- Copy carries the pick.
SELECT lives_ok($$ SELECT public.set_run_of_show_live_notes_column('a0b10000-0000-4000-8000-000000007001', 'light') $$,
  'pick the light column');
-- A1's built-in columns and column order ride along with B1's pick (both lanes' fields).
SELECT lives_ok($$ SELECT public.update_run_of_show_builtin_column('a0b10000-0000-4000-8000-000000007001', 'time', '{"label":"Clock"}') $$,
  'rename the Time built-in column on the source');
SELECT lives_ok($$ SELECT public.move_run_of_show_column('a0b10000-0000-4000-8000-000000007001', 'light', -1) $$,
  'move the light column on the source');
SELECT ok((SELECT builtin_columns <> '{}'::jsonb AND column_order <> '[]'::jsonb
             FROM public.run_of_show_sheets WHERE id = 'a0b10000-0000-4000-8000-000000007001'),
  'the source has built-in columns and a column order');
SELECT lives_ok($$ SELECT public.copy_run_of_show('a0b10000-0000-4000-8000-000000004005', 'a0b10000-0000-4000-8000-000000007001') $$,
  'copy the sheet to another date');
SELECT is((SELECT builtin_columns FROM public.run_of_show_sheets WHERE show_date_id = 'a0b10000-0000-4000-8000-000000004005'),
  (SELECT builtin_columns FROM public.run_of_show_sheets WHERE id = 'a0b10000-0000-4000-8000-000000007001'),
  'the copy carries builtin_columns');
SELECT is((SELECT column_order FROM public.run_of_show_sheets WHERE show_date_id = 'a0b10000-0000-4000-8000-000000004005'),
  (SELECT column_order FROM public.run_of_show_sheets WHERE id = 'a0b10000-0000-4000-8000-000000007001'),
  'the copy carries column_order');
SELECT is((SELECT live_notes_column FROM public.run_of_show_sheets WHERE show_date_id = 'a0b10000-0000-4000-8000-000000004005'),
  'light', 'the copy carries live_notes_column');
SELECT is((SELECT count(*)::int FROM public.run_of_show_rows r JOIN public.run_of_show_sheets s ON s.id = r.sheet_id
            WHERE s.show_date_id = 'a0b10000-0000-4000-8000-000000004005' AND NOT r.timed), 1,
  'the copy still carries timed');
SELECT lives_ok($$ SELECT public.set_run_of_show_live_notes_column('a0b10000-0000-4000-8000-000000007001', null) $$,
  'clear the pick on the source');
SELECT lives_ok($$ SELECT public.copy_run_of_show('a0b10000-0000-4000-8000-000000004005', 'a0b10000-0000-4000-8000-000000007001', true) $$,
  'copy again, replacing');
SELECT ok((SELECT live_notes_column IS NULL FROM public.run_of_show_sheets WHERE show_date_id = 'a0b10000-0000-4000-8000-000000004005'),
  'copying a source without a pick clears the target''s pick');
RESET ROLE;

-- ── 11. Sample org ──────────────────────────────────────────────────────────
SELECT set_config('request.jwt.claims','{"sub":"a0b10000-0000-4000-8000-000000000109","role":"authenticated"}',true);
SET LOCAL ROLE authenticated;
SELECT throws_ok($$ SELECT public.start_run_of_show_live('a0b10000-0000-4000-8000-000000007009', 1::smallint, true) $$,
  'P0001', 'sample_read_only', 'start in a sample org is refused by the sample guard');
SELECT throws_ok($$ SELECT public.set_run_of_show_live_notes_column('a0b10000-0000-4000-8000-000000007009', 'notes') $$,
  'P0001', 'sample_read_only', 'the notes column pick in a sample org is refused by the sample guard');
RESET ROLE;

-- ── 12. Version history (C1) ────────────────────────────────────────────────
-- Go live writes a before_live checkpoint after its locks; a refused start writes none.
SELECT is(
  (SELECT count(*)::int FROM public.run_of_show_versions
    WHERE sheet_id = 'a0b10000-0000-4000-8000-000000007001' AND kind = 'checkpoint' AND reason = 'before_live'),
  1, 'Go live writes one before_live checkpoint (the refused second start writes none)');
SELECT ok(
  (SELECT created_by = 'a0b10000-0000-4000-8000-000000000101' AND meta = '{}'::jsonb AND label IS NULL
          AND jsonb_array_length(snapshot->'rows') = 9
     FROM public.run_of_show_versions
    WHERE sheet_id = 'a0b10000-0000-4000-8000-000000007001' AND reason = 'before_live'),
  'the before_live checkpoint: by the caller, no meta, the sheet as it was at Go live');
SELECT is(
  (SELECT count(*)::int FROM public.run_of_show_versions WHERE sheet_id = 'a0b10000-0000-4000-8000-000000007003' AND reason = 'before_live'),
  0, 'a start refused with no_rows writes no checkpoint');
SELECT is(
  (SELECT count(*)::int FROM public.run_of_show_versions WHERE sheet_id = 'a0b10000-0000-4000-8000-000000007004' AND reason = 'before_live'),
  1, 'repeated Go lives on an unchanged sheet reuse one before_live checkpoint (history hardening dedupe), after an abandoned run too');

-- The snapshot carries live_notes_column when it is set, and only then (so a sheet with
-- no pick snapshots exactly as before B1).
SELECT ok(NOT (public.run_of_show_snapshot((SELECT id FROM public.run_of_show_sheets WHERE show_date_id = 'a0b10000-0000-4000-8000-000000004005')) ? 'live_notes_column'),
  'snapshot: no live_notes_column key while none is picked');
SELECT set_config('request.jwt.claims','{"sub":"a0b10000-0000-4000-8000-000000000101","role":"authenticated"}',true);
SET LOCAL ROLE authenticated;
SELECT lives_ok($$ SELECT public.set_run_of_show_live_notes_column(
    (SELECT id FROM public.run_of_show_sheets WHERE show_date_id = 'a0b10000-0000-4000-8000-000000004005'), 'notes') $$,
  'pick the notes column on the copy target');
INSERT INTO ros_res SELECT 'saved_notes', to_jsonb(public.save_run_of_show_version((SELECT id FROM public.run_of_show_sheets WHERE show_date_id = 'a0b10000-0000-4000-8000-000000004005'), 'With notes'));
SELECT lives_ok($$ SELECT public.set_run_of_show_live_notes_column(
    (SELECT id FROM public.run_of_show_sheets WHERE show_date_id = 'a0b10000-0000-4000-8000-000000004005'), null) $$,
  'clear the pick after saving the version');
RESET ROLE;
SELECT is((SELECT snapshot->>'live_notes_column' FROM public.run_of_show_versions
            WHERE id = (SELECT (res#>>'{}')::uuid FROM ros_res WHERE label = 'saved_notes')),
  'notes', 'snapshot: a saved version carries live_notes_column');

-- Restore brings it back.
SELECT set_config('request.jwt.claims','{"sub":"a0b10000-0000-4000-8000-000000000101","role":"authenticated"}',true);
SET LOCAL ROLE authenticated;
SELECT lives_ok($$ SELECT public.restore_run_of_show_version(
    (SELECT (res#>>'{}')::uuid FROM ros_res WHERE label = 'saved_notes')) $$,
  'restore the version saved with the pick');
RESET ROLE;
SELECT is((SELECT live_notes_column FROM public.run_of_show_sheets WHERE id = (SELECT id FROM public.run_of_show_sheets WHERE show_date_id = 'a0b10000-0000-4000-8000-000000004005')),
  'notes', 'restore brings live_notes_column back');

-- A restored key that is not among the restored columns becomes null (the sheet trigger).
INSERT INTO public.run_of_show_versions (sheet_id, kind, label, snapshot, created_by)
SELECT (SELECT id FROM public.run_of_show_sheets WHERE show_date_id = 'a0b10000-0000-4000-8000-000000004005'), 'named', 'Ghost pick',
       public.run_of_show_snapshot((SELECT id FROM public.run_of_show_sheets WHERE show_date_id = 'a0b10000-0000-4000-8000-000000004005')) || '{"live_notes_column":"ghost"}'::jsonb,
       'a0b10000-0000-4000-8000-000000000101';
SELECT set_config('request.jwt.claims','{"sub":"a0b10000-0000-4000-8000-000000000101","role":"authenticated"}',true);
SET LOCAL ROLE authenticated;
SELECT lives_ok($$ SELECT public.restore_run_of_show_version(
    (SELECT id FROM public.run_of_show_versions WHERE label = 'Ghost pick')) $$,
  'restore a version whose pick is not among its columns');
RESET ROLE;
SELECT ok((SELECT live_notes_column IS NULL FROM public.run_of_show_sheets WHERE id = (SELECT id FROM public.run_of_show_sheets WHERE show_date_id = 'a0b10000-0000-4000-8000-000000004005')),
  'restore: a pick that is not among the restored columns becomes null');

-- Restore is refused while the sheet is live (C1 asks run_of_show_is_live, real here).
SELECT set_config('request.jwt.claims','{"sub":"a0b10000-0000-4000-8000-000000000101","role":"authenticated"}',true);
SET LOCAL ROLE authenticated;
SELECT ok(public.run_of_show_is_live('a0b10000-0000-4000-8000-000000007002'), 'sheet 02 is live');
UPDATE public.run_of_show_rows SET title = 'Only, changed' WHERE id = 'a0b10000-0000-4000-8000-000000008021';
SELECT throws_ok($$ SELECT public.restore_run_of_show_version(
    (SELECT id FROM public.run_of_show_versions
      WHERE sheet_id = 'a0b10000-0000-4000-8000-000000007002' AND reason = 'before_live'
      ORDER BY created_at DESC, id DESC LIMIT 1)) $$,
  'P0001', 'run_of_show_live', 'restore while live is refused');
RESET ROLE;

-- Picking the notes column is a column change for the session hook.
SELECT ok(
  (SELECT pg_get_triggerdef(t.oid) LIKE '%UPDATE OF columns, builtin_columns, column_order, live_notes_column%'
     FROM pg_trigger t
    WHERE t.tgname = 'trg_run_of_show_history' AND t.tgrelid = 'public.run_of_show_sheets'::regclass),
  'trg_run_of_show_history fires on live_notes_column');
SELECT is(
  (SELECT count(*)::int FROM public.run_of_show_versions WHERE sheet_id = 'a0b10000-0000-4000-8000-000000007003'),
  0, 'sheet 03 has no history yet');
SELECT set_config('request.jwt.claims','{"sub":"a0b10000-0000-4000-8000-000000000101","role":"authenticated"}',true);
SET LOCAL ROLE authenticated;
SELECT lives_ok($$ SELECT public.set_run_of_show_live_notes_column('a0b10000-0000-4000-8000-000000007003', 'notes') $$,
  'pick the notes column on sheet 03');
RESET ROLE;
SELECT ok(
  (SELECT kind = 'session' AND NOT (snapshot ? 'live_notes_column')
     FROM public.run_of_show_versions WHERE sheet_id = 'a0b10000-0000-4000-8000-000000007003'),
  'picking the notes column opens a session holding the sheet before the pick');

-- Templates (C2/C3): copy_run_of_show_from_template sets columns only, so the notes
-- column survives when its key is among the template's columns and the trigger nulls it
-- otherwise. Sheet 03 has the notes column picked (above).
SELECT set_config('request.jwt.claims','{"sub":"a0b10000-0000-4000-8000-000000000101","role":"authenticated"}',true);
SET LOCAL ROLE authenticated;
INSERT INTO ros_res (label, res)
  SELECT 'tpl', to_jsonb(public.save_run_of_show_template('a0b10000-0000-4000-8000-000000007003', 'Live notes tpl'));
SELECT public.copy_run_of_show_from_template('a0b10000-0000-4000-8000-000000004003',
  (SELECT (res#>>'{}')::uuid FROM ros_res WHERE label = 'tpl'), true);
RESET ROLE;
SELECT is((SELECT live_notes_column FROM public.run_of_show_sheets WHERE id = 'a0b10000-0000-4000-8000-000000007003'),
  'notes', 'a template with the notes column keeps live_notes_column');
UPDATE public.run_of_show_templates SET columns = '[]'::jsonb
 WHERE id = (SELECT (res#>>'{}')::uuid FROM ros_res WHERE label = 'tpl');
SET LOCAL ROLE authenticated;
SELECT public.copy_run_of_show_from_template('a0b10000-0000-4000-8000-000000004003',
  (SELECT (res#>>'{}')::uuid FROM ros_res WHERE label = 'tpl'), true);
RESET ROLE;
SELECT is((SELECT live_notes_column FROM public.run_of_show_sheets WHERE id = 'a0b10000-0000-4000-8000-000000007003'),
  NULL, 'a template without the notes column nulls live_notes_column');

-- export_my_data: the live states whose caller is the user, and no one else's. Called as
-- the table owner with the user's claims: export_my_data is SECURITY DEFINER and reads
-- auth.uid() from them, and this keeps the temp tables readable.
CREATE TEMP TABLE ros_called ON COMMIT DROP AS
  SELECT sheet_id FROM public.run_of_show_live
   WHERE caller_user_id = 'a0b10000-0000-4000-8000-000000000101';
SELECT set_config('request.jwt.claims','{"sub":"a0b10000-0000-4000-8000-000000000101","role":"authenticated"}',true);
SELECT ok(
  (SELECT count(*) FROM ros_called) > 0
  AND (SELECT array_agg(e->>'sheet_id' ORDER BY e->>'sheet_id')
         FROM jsonb_array_elements(public.export_my_data()->'run_of_show_live') e)
      = (SELECT array_agg(sheet_id::text ORDER BY sheet_id::text) FROM ros_called),
  'export_my_data lists exactly the live states the user is the caller of');
SELECT set_config('request.jwt.claims','{"sub":"a0b10000-0000-4000-8000-000000000102","role":"authenticated"}',true);
SELECT is(
  (SELECT count(*)::int FROM jsonb_array_elements(public.export_my_data()->'run_of_show_live') e
    WHERE (e->>'sheet_id')::uuid IN (SELECT sheet_id FROM ros_called)),
  0, 'another user''s export does not list those live states');

SELECT * FROM finish();
ROLLBACK;
