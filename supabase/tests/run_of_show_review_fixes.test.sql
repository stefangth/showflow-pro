-- Run of show review fixes (20261215150153_run_of_show_review_fixes.sql) on top of the
-- foundation (20261215132624, covered by run_of_show_rls.test.sql):
--   * I1  no direct sheet DELETE; clear_run_of_show empties a sheet
--   * I3  every write RPC refuses (42501, data unchanged) an admin of another org, a
--         producer with producer_can_edit_run_of_show off, and a producer with the
--         run_of_show entitlement off; soft_booked artists read, cancelled ones do not
--   * M1  set_run_of_show_row_artists ignores NULL ids
--   * M2  the touch triggers refuse a non-editor insert before any lock or row count
--   * M3  share links are not in the realtime publication
--   * M4  set_run_of_show_row_duration (items only)
--   * M5  sheet column guards (created_by, show_date_id, copied_from_sheet_id)
--
-- UUID legend (test-only, rolled back), prefix a05f0000-0000-4000-8000-:
--   users 0000000001NN: 01 admin A, 02 producer A, 03 confirmed artist, 04 soft_booked
--                       artist, 05 admin B
--   orgs  00000000200N: 1 A, 2 B
--   shows 00000000300N, dates 00000000400N, artists 00000000500N, bookings 00000000600N,
--   sheets 00000000700N, rows 0000000080NN
BEGIN;
CREATE EXTENSION IF NOT EXISTS pgtap WITH SCHEMA extensions;
SELECT plan(55);

-- ── Fixtures (triggers off) ─────────────────────────────────────────────────
SET session_replication_role = replica;
INSERT INTO auth.users (id, aud, role, email, email_confirmed_at, raw_app_meta_data, raw_user_meta_data, created_at, updated_at) VALUES
  ('a05f0000-0000-4000-8000-000000000101','authenticated','authenticated','rosfix-admin@example.com',now(),'{"provider":"email"}','{}',now(),now()),
  ('a05f0000-0000-4000-8000-000000000102','authenticated','authenticated','rosfix-producer@example.com',now(),'{"provider":"email"}','{}',now(),now()),
  ('a05f0000-0000-4000-8000-000000000103','authenticated','authenticated','rosfix-confirmed@example.com',now(),'{"provider":"email"}','{}',now(),now()),
  ('a05f0000-0000-4000-8000-000000000104','authenticated','authenticated','rosfix-soft@example.com',now(),'{"provider":"email"}','{}',now(),now()),
  ('a05f0000-0000-4000-8000-000000000105','authenticated','authenticated','rosfix-admin-b@example.com',now(),'{"provider":"email"}','{}',now(),now());

INSERT INTO public.organizations (id, name, slug) VALUES
  ('a05f0000-0000-4000-8000-000000002001','RoS Fix Org A','rosfix-org-a'),
  ('a05f0000-0000-4000-8000-000000002002','RoS Fix Org B','rosfix-org-b');

INSERT INTO public.org_memberships (org_id, user_id, role) VALUES
  ('a05f0000-0000-4000-8000-000000002001','a05f0000-0000-4000-8000-000000000101','admin'),
  ('a05f0000-0000-4000-8000-000000002001','a05f0000-0000-4000-8000-000000000102','producer'),
  ('a05f0000-0000-4000-8000-000000002001','a05f0000-0000-4000-8000-000000000103','artist'),
  ('a05f0000-0000-4000-8000-000000002001','a05f0000-0000-4000-8000-000000000104','artist'),
  ('a05f0000-0000-4000-8000-000000002002','a05f0000-0000-4000-8000-000000000105','admin');

INSERT INTO public.org_entitlements (org_id, feature, enabled) VALUES
  ('a05f0000-0000-4000-8000-000000002001','run_of_show',true),
  ('a05f0000-0000-4000-8000-000000002002','run_of_show',true);

INSERT INTO public.shows (id, org_id, program) VALUES
  ('a05f0000-0000-4000-8000-000000003001','a05f0000-0000-4000-8000-000000002001','RoS Fix Show'),
  ('a05f0000-0000-4000-8000-000000003002','a05f0000-0000-4000-8000-000000002002','RoS Fix Show B');

INSERT INTO public.show_dates (id, show_id, date, org_id) VALUES
  ('a05f0000-0000-4000-8000-000000004001','a05f0000-0000-4000-8000-000000003001','2099-04-01','a05f0000-0000-4000-8000-000000002001'),
  ('a05f0000-0000-4000-8000-000000004002','a05f0000-0000-4000-8000-000000003001','2099-04-02','a05f0000-0000-4000-8000-000000002001'),
  ('a05f0000-0000-4000-8000-000000004003','a05f0000-0000-4000-8000-000000003001','2099-04-03','a05f0000-0000-4000-8000-000000002001'),
  ('a05f0000-0000-4000-8000-000000004004','a05f0000-0000-4000-8000-000000003001','2099-04-04','a05f0000-0000-4000-8000-000000002001'),
  ('a05f0000-0000-4000-8000-000000004005','a05f0000-0000-4000-8000-000000003002','2099-04-05','a05f0000-0000-4000-8000-000000002002'),
  ('a05f0000-0000-4000-8000-000000004006','a05f0000-0000-4000-8000-000000003001','2099-04-06','a05f0000-0000-4000-8000-000000002001');

INSERT INTO public.artists (id, name, org_id, user_id) VALUES
  ('a05f0000-0000-4000-8000-000000005001','Confirmed Artist','a05f0000-0000-4000-8000-000000002001','a05f0000-0000-4000-8000-000000000103'),
  ('a05f0000-0000-4000-8000-000000005002','Soft Artist','a05f0000-0000-4000-8000-000000002001','a05f0000-0000-4000-8000-000000000104'),
  ('a05f0000-0000-4000-8000-000000005003','Third Artist','a05f0000-0000-4000-8000-000000002001',null),
  ('a05f0000-0000-4000-8000-000000005004','Fourth Artist','a05f0000-0000-4000-8000-000000002001',null);

INSERT INTO public.bookings (id, show_date_id, artist_id, status, is_understudy, org_id) VALUES
  ('a05f0000-0000-4000-8000-000000006001','a05f0000-0000-4000-8000-000000004001','a05f0000-0000-4000-8000-000000005001','confirmed',false,'a05f0000-0000-4000-8000-000000002001'),
  ('a05f0000-0000-4000-8000-000000006002','a05f0000-0000-4000-8000-000000004001','a05f0000-0000-4000-8000-000000005002','soft_booked',false,'a05f0000-0000-4000-8000-000000002001');
SET session_replication_role = DEFAULT;

-- Run of show data, as postgres with no JWT subject (triggers on: org_id is derived).
SELECT set_config('request.jwt.claims', '{}', true);
INSERT INTO public.run_of_show_sheets (id, show_date_id) VALUES
  ('a05f0000-0000-4000-8000-000000007001','a05f0000-0000-4000-8000-000000004001'),
  ('a05f0000-0000-4000-8000-000000007002','a05f0000-0000-4000-8000-000000004002'),
  ('a05f0000-0000-4000-8000-000000007003','a05f0000-0000-4000-8000-000000004003'),
  ('a05f0000-0000-4000-8000-000000007005','a05f0000-0000-4000-8000-000000004005');
INSERT INTO public.run_of_show_rows (id, sheet_id, position, kind, title, duration_seconds) VALUES
  ('a05f0000-0000-4000-8000-000000008001','a05f0000-0000-4000-8000-000000007001',0,'item','Doors',300),
  ('a05f0000-0000-4000-8000-000000008002','a05f0000-0000-4000-8000-000000007001',1,'section','Act one',null),
  ('a05f0000-0000-4000-8000-000000008003','a05f0000-0000-4000-8000-000000007001',2,'item','Opening',600),
  ('a05f0000-0000-4000-8000-000000008031','a05f0000-0000-4000-8000-000000007003',0,'item','To clear',60),
  ('a05f0000-0000-4000-8000-000000008032','a05f0000-0000-4000-8000-000000007003',1,'note','To clear too',null);
INSERT INTO public.run_of_show_rows (sheet_id, position, kind, title, duration_seconds)
SELECT 'a05f0000-0000-4000-8000-000000007002', g, 'item', 'Row ' || g, 60 FROM generate_series(0, 299) g;
INSERT INTO public.run_of_show_row_artists (row_id, artist_id) VALUES
  ('a05f0000-0000-4000-8000-000000008001','a05f0000-0000-4000-8000-000000005001'),
  ('a05f0000-0000-4000-8000-000000008031','a05f0000-0000-4000-8000-000000005003');

-- Fingerprint of everything org A's run of show holds (read as postgres).
CREATE FUNCTION pg_temp.ros_fp() RETURNS text LANGUAGE sql AS $$
  SELECT md5(
    coalesce((SELECT string_agg(concat_ws('|', id, show_date_id, columns, copied_from_sheet_id, created_by, updated_at), ',' ORDER BY id)
                FROM public.run_of_show_sheets WHERE org_id = 'a05f0000-0000-4000-8000-000000002001'), '')
    || '#' ||
    coalesce((SELECT string_agg(concat_ws('|', id, sheet_id, position, kind, title, duration_seconds, cells), ',' ORDER BY id)
                FROM public.run_of_show_rows WHERE org_id = 'a05f0000-0000-4000-8000-000000002001'), '')
    || '#' ||
    coalesce((SELECT string_agg(concat_ws('|', row_id, artist_id), ',' ORDER BY row_id, artist_id)
                FROM public.run_of_show_row_artists WHERE org_id = 'a05f0000-0000-4000-8000-000000002001'), ''))
$$;
CREATE TEMP TABLE ros_fp0 AS SELECT pg_temp.ros_fp() AS v;

-- Every write RPC, aimed at org A's sheet 7001.
CREATE TEMP TABLE ros_calls (n int, name text, q text);
INSERT INTO ros_calls VALUES
  (1, 'set_run_of_show_row_kind',
      $q$ SELECT public.set_run_of_show_row_kind('a05f0000-0000-4000-8000-000000008001','note',null) $q$),
  (2, 'update_run_of_show_column',
      $q$ SELECT public.update_run_of_show_column('a05f0000-0000-4000-8000-000000007001','audio','{"label":"X"}') $q$),
  (3, 'set_run_of_show_columns',
      $q$ SELECT public.set_run_of_show_columns('a05f0000-0000-4000-8000-000000007001','[]') $q$),
  (4, 'set_run_of_show_row_artists',
      $q$ SELECT public.set_run_of_show_row_artists('a05f0000-0000-4000-8000-000000008001',
            ARRAY['a05f0000-0000-4000-8000-000000005003']::uuid[]) $q$),
  (5, 'insert_run_of_show_row',
      $q$ SELECT public.insert_run_of_show_row('a05f0000-0000-4000-8000-000000007001',null,'note',null) $q$),
  (6, 'reorder_run_of_show_rows',
      $q$ SELECT public.reorder_run_of_show_rows('a05f0000-0000-4000-8000-000000007001',
            ARRAY['a05f0000-0000-4000-8000-000000008003','a05f0000-0000-4000-8000-000000008002',
                  'a05f0000-0000-4000-8000-000000008001']::uuid[]) $q$),
  (7, 'clear_run_of_show',
      $q$ SELECT public.clear_run_of_show('a05f0000-0000-4000-8000-000000007001') $q$),
  (8, 'set_run_of_show_row_duration',
      $q$ SELECT public.set_run_of_show_row_duration('a05f0000-0000-4000-8000-000000008001',10) $q$);
GRANT SELECT ON ros_calls TO authenticated;

-- ── 1. Structure ────────────────────────────────────────────────────────────
SELECT is(
  (SELECT count(*)::int FROM pg_publication_tables
    WHERE pubname = 'supabase_realtime' AND schemaname = 'public' AND tablename = 'run_of_show_share_links'),
  0, 'share links (live tokens) are not in the supabase_realtime publication');
SELECT is(
  (SELECT count(*)::int FROM pg_publication_tables
    WHERE pubname = 'supabase_realtime' AND schemaname = 'public'
      AND tablename IN ('run_of_show_sheets','run_of_show_rows','run_of_show_row_artists')),
  3, 'sheets, rows and row artists stay in the supabase_realtime publication');
SELECT is(
  (SELECT count(*)::int FROM pg_policies
    WHERE schemaname = 'public' AND tablename = 'run_of_show_sheets' AND cmd IN ('DELETE', 'ALL')
      AND permissive = 'PERMISSIVE'),
  0, 'no permissive policy lets anyone delete a sheet directly');
SELECT ok(
  NOT has_function_privilege('anon', 'public.can_edit_run_of_show(uuid)', 'execute')
  AND NOT has_function_privilege('anon', 'public.clear_run_of_show(uuid)', 'execute')
  AND NOT has_function_privilege('anon', 'public.set_run_of_show_row_duration(uuid, integer)', 'execute')
  AND has_function_privilege('authenticated', 'public.clear_run_of_show(uuid)', 'execute')
  AND has_function_privilege('authenticated', 'public.set_run_of_show_row_duration(uuid, integer)', 'execute'),
  'the new functions are closed to anon and open to authenticated');
SELECT ok(
  (SELECT strpos(prosrc, 'from public.run_of_show_rows r') > 0
      AND strpos(prosrc, 'from public.run_of_show_rows r') < strpos(prosrc, 'from public.run_of_show_row_artists ra')
      AND strpos(prosrc, 'from public.run_of_show_row_artists ra') < strpos(prosrc, 'from public.run_of_show_sheets s')
     FROM pg_proc WHERE oid = 'public.clear_run_of_show(uuid)'::regprocedure),
  'clear_run_of_show locks rows, then their links, then the sheet');

-- ── 2. Booked artist reads (I3) ─────────────────────────────────────────────
SELECT set_config('request.jwt.claims','{"sub":"a05f0000-0000-4000-8000-000000000104","role":"authenticated"}',true);
SET LOCAL ROLE authenticated;
SELECT is((SELECT count(*)::int FROM public.run_of_show_sheets), 1,
  'a soft_booked artist reads the sheet of their date');
SELECT is((SELECT count(*)::int FROM public.run_of_show_rows), 3,
  'a soft_booked artist reads its rows');
RESET ROLE;

SET session_replication_role = replica;
UPDATE public.bookings SET status = 'cancelled' WHERE id = 'a05f0000-0000-4000-8000-000000006002';
SET session_replication_role = DEFAULT;

SET LOCAL ROLE authenticated;
SELECT is(
  (SELECT count(*)::int FROM public.run_of_show_sheets) + (SELECT count(*)::int FROM public.run_of_show_rows)
  + (SELECT count(*)::int FROM public.run_of_show_row_artists),
  0, 'once the booking is cancelled the artist reads nothing');
RESET ROLE;

-- ── 3. Write RPCs refuse non-editors and change nothing (I3) ────────────────
-- (a) an admin of org B on org A ids.
SELECT set_config('request.jwt.claims','{"sub":"a05f0000-0000-4000-8000-000000000105","role":"authenticated"}',true);
SET LOCAL ROLE authenticated;
SELECT throws_ok(q, '42501', NULL, 'org B admin: ' || name || ' refused') FROM ros_calls ORDER BY n;
RESET ROLE;
SELECT is(pg_temp.ros_fp(), (SELECT v FROM ros_fp0), 'org B admin: org A run of show unchanged');

-- (b) a producer with producer_can_edit_run_of_show off.
SET session_replication_role = replica;
INSERT INTO public.org_capabilities (org_id, capability, enabled)
VALUES ('a05f0000-0000-4000-8000-000000002001','producer_can_edit_run_of_show',false);
SET session_replication_role = DEFAULT;
SELECT set_config('request.jwt.claims','{"sub":"a05f0000-0000-4000-8000-000000000102","role":"authenticated"}',true);
SET LOCAL ROLE authenticated;
SELECT throws_ok(q, '42501', NULL, 'capability off: ' || name || ' refused') FROM ros_calls ORDER BY n;
RESET ROLE;
SELECT is(pg_temp.ros_fp(), (SELECT v FROM ros_fp0), 'capability off: org A run of show unchanged');
SET session_replication_role = replica;
DELETE FROM public.org_capabilities
 WHERE org_id = 'a05f0000-0000-4000-8000-000000002001' AND capability = 'producer_can_edit_run_of_show';
SET session_replication_role = DEFAULT;

-- (c) a producer with the run_of_show entitlement off.
SET session_replication_role = replica;
UPDATE public.org_entitlements SET enabled = false
 WHERE org_id = 'a05f0000-0000-4000-8000-000000002001' AND feature = 'run_of_show';
SET session_replication_role = DEFAULT;
SET LOCAL ROLE authenticated;
SELECT throws_ok(q, '42501', NULL, 'entitlement off: ' || name || ' refused') FROM ros_calls ORDER BY n;
RESET ROLE;
SELECT is(pg_temp.ros_fp(), (SELECT v FROM ros_fp0), 'entitlement off: org A run of show unchanged');
SET session_replication_role = replica;
UPDATE public.org_entitlements SET enabled = true
 WHERE org_id = 'a05f0000-0000-4000-8000-000000002001' AND feature = 'run_of_show';
SET session_replication_role = DEFAULT;

-- A booked artist reads the sheet but cannot clear it.
SELECT set_config('request.jwt.claims','{"sub":"a05f0000-0000-4000-8000-000000000103","role":"authenticated"}',true);
SET LOCAL ROLE authenticated;
SELECT throws_ok(
  $$ SELECT public.clear_run_of_show('a05f0000-0000-4000-8000-000000007001') $$,
  '42501', NULL, 'a booked artist cannot clear the sheet they read');
RESET ROLE;

-- ── 4. Touch triggers refuse a non-editor insert first (M2) ─────────────────
SELECT set_config('request.jwt.claims','{"sub":"a05f0000-0000-4000-8000-000000000105","role":"authenticated"}',true);
SET LOCAL ROLE authenticated;
SELECT throws_ok(
  $$ INSERT INTO public.run_of_show_rows (sheet_id, position, kind, title, duration_seconds)
     VALUES ('a05f0000-0000-4000-8000-000000007002',300,'item','Foreign',60) $$,
  '42501', 'run_of_show_forbidden',
  'org B admin inserting into org A''s full sheet gets 42501, not the 300-row limit');
SELECT throws_ok(
  $$ INSERT INTO public.run_of_show_row_artists (row_id, artist_id)
     VALUES ('a05f0000-0000-4000-8000-000000008001','a05f0000-0000-4000-8000-000000005004') $$,
  '42501', 'run_of_show_forbidden', 'org B admin cannot link an artist on org A''s row');
RESET ROLE;
SELECT set_config('request.jwt.claims','{"sub":"a05f0000-0000-4000-8000-000000000101","role":"authenticated"}',true);
SET LOCAL ROLE authenticated;
SELECT throws_ok(
  $$ INSERT INTO public.run_of_show_rows (sheet_id, position, kind, title, duration_seconds)
     VALUES ('a05f0000-0000-4000-8000-000000007002',300,'item','One too many',60) $$,
  '23514', 'run_of_show_row_limit', 'an editor still meets the 300-row limit');
RESET ROLE;

-- ── 5. set_run_of_show_row_artists ignores NULL ids (M1) ────────────────────
SELECT set_config('request.jwt.claims','{"sub":"a05f0000-0000-4000-8000-000000000102","role":"authenticated"}',true);
SET LOCAL ROLE authenticated;
SELECT public.set_run_of_show_row_artists('a05f0000-0000-4000-8000-000000008002',
  ARRAY['a05f0000-0000-4000-8000-000000005001','a05f0000-0000-4000-8000-000000005002']::uuid[]);
SELECT public.set_run_of_show_row_artists('a05f0000-0000-4000-8000-000000008002',
  ARRAY['a05f0000-0000-4000-8000-000000005003', NULL]::uuid[]);
SELECT is(
  (SELECT array_agg(artist_id ORDER BY artist_id) FROM public.run_of_show_row_artists
    WHERE row_id = 'a05f0000-0000-4000-8000-000000008002'),
  ARRAY['a05f0000-0000-4000-8000-000000005003']::uuid[],
  'set_run_of_show_row_artists from [a,b] to [c,NULL] leaves exactly [c]');

-- ── 6. set_run_of_show_row_duration (M4) ────────────────────────────────────
SELECT throws_ok(
  $$ SELECT public.set_run_of_show_row_duration('a05f0000-0000-4000-8000-000000008002',60) $$,
  '22023', 'run_of_show_duration_not_item', 'a duration on a section raises 22023');
SELECT throws_ok(
  $$ SELECT public.set_run_of_show_row_duration('a05f0000-0000-4000-8000-000000008001',null) $$,
  '22023', 'run_of_show_duration_required', 'a null duration on an item raises 22023');
SELECT public.set_run_of_show_row_duration('a05f0000-0000-4000-8000-000000008001',42);
SELECT is((SELECT duration_seconds FROM public.run_of_show_rows WHERE id = 'a05f0000-0000-4000-8000-000000008001'),
  42, 'a duration on an item persists');

-- ── 7. Sheet column guards (M5), as the producer ────────────────────────────
SELECT throws_ok(
  $$ UPDATE public.run_of_show_sheets SET show_date_id = 'a05f0000-0000-4000-8000-000000004004'
      WHERE id = 'a05f0000-0000-4000-8000-000000007001' $$,
  '22023', 'run_of_show_sheet_date_locked', 'moving a sheet to another date of the same org raises');
SELECT throws_ok(
  $$ UPDATE public.run_of_show_sheets SET created_by = 'a05f0000-0000-4000-8000-000000000101'
      WHERE id = 'a05f0000-0000-4000-8000-000000007001' $$,
  '22023', 'run_of_show_sheet_creator_locked', 'changing a sheet''s creator raises');
SELECT throws_ok(
  $$ UPDATE public.run_of_show_sheets SET copied_from_sheet_id = 'a05f0000-0000-4000-8000-000000007005'
      WHERE id = 'a05f0000-0000-4000-8000-000000007001' $$,
  '22023', 'run_of_show_copy_source_other_org', 'a copy source in another org raises');
SELECT lives_ok(
  $$ INSERT INTO public.run_of_show_sheets (id, show_date_id, created_by, copied_from_sheet_id)
     VALUES ('a05f0000-0000-4000-8000-000000007006','a05f0000-0000-4000-8000-000000004006',
             'a05f0000-0000-4000-8000-000000000101','a05f0000-0000-4000-8000-000000007001') $$,
  'a sheet copied from a sheet of the same org is inserted');
RESET ROLE;
SELECT is(
  (SELECT created_by::text FROM public.run_of_show_sheets WHERE id = 'a05f0000-0000-4000-8000-000000007006'),
  'a05f0000-0000-4000-8000-000000000102', 'created_by is the inserting user, whatever the client sent');

-- ── 8. No direct sheet delete; clear_run_of_show (I1) ───────────────────────
SELECT set_config('request.jwt.claims','{"sub":"a05f0000-0000-4000-8000-000000000101","role":"authenticated"}',true);
SET LOCAL ROLE authenticated;
DELETE FROM public.run_of_show_sheets WHERE id = 'a05f0000-0000-4000-8000-000000007003';
RESET ROLE;
SELECT is(
  (SELECT count(*)::int FROM public.run_of_show_rows WHERE sheet_id = 'a05f0000-0000-4000-8000-000000007003')
  + (SELECT count(*)::int FROM public.run_of_show_sheets WHERE id = 'a05f0000-0000-4000-8000-000000007003'),
  3, 'an admin DELETE of a sheet removes nothing (no delete policy)');

-- now() is constant in this transaction: back-date the sheet so the bump is visible.
SET session_replication_role = replica;
UPDATE public.run_of_show_sheets SET updated_at = '2000-01-01' WHERE id = 'a05f0000-0000-4000-8000-000000007003';
SET session_replication_role = DEFAULT;
SET LOCAL ROLE authenticated;
SELECT is(public.clear_run_of_show('a05f0000-0000-4000-8000-000000007003'), 2,
  'clear_run_of_show returns the number of rows removed');
RESET ROLE;
SELECT is(
  (SELECT count(*)::int FROM public.run_of_show_rows WHERE sheet_id = 'a05f0000-0000-4000-8000-000000007003')
  + (SELECT count(*)::int FROM public.run_of_show_row_artists WHERE row_id = 'a05f0000-0000-4000-8000-000000008031'),
  0, 'clear_run_of_show empties the rows and their artist links');
SELECT is((SELECT count(*)::int FROM public.run_of_show_sheets WHERE id = 'a05f0000-0000-4000-8000-000000007003'), 1,
  'clear_run_of_show keeps the sheet');
SELECT ok((SELECT updated_at > '2000-01-02' FROM public.run_of_show_sheets WHERE id = 'a05f0000-0000-4000-8000-000000007003'),
  'clear_run_of_show bumps the sheet updated_at');

SET LOCAL ROLE authenticated;
SELECT lives_ok(
  $$ DELETE FROM public.show_dates WHERE id = 'a05f0000-0000-4000-8000-000000004003' $$,
  'after clearing, the show date can be deleted');
RESET ROLE;
SELECT ok(NOT EXISTS (SELECT 1 FROM public.run_of_show_sheets WHERE id = 'a05f0000-0000-4000-8000-000000007003'),
  'the cleared sheet cascades with its date');

SELECT * FROM finish();
ROLLBACK;
