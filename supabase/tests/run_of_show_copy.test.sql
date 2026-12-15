-- copy_run_of_show (20261215190000_run_of_show_copy.sql):
--   * closed to anon, open to authenticated and service_role, SECURITY INVOKER
--   * copies columns, rows (position, kind, title, duration, cells) and artist links onto a
--     date without a sheet, or onto an existing empty sheet (same sheet id back)
--   * refuses a sheet with rows unless p_replace (run_of_show_not_empty, nothing changed);
--     a replace leaves only the copied rows, positions 0..n-1, and none of the old links
--   * refuses a source of another show, another org, the target's own sheet or an unknown
--     sheet (run_of_show_copy_source_invalid, nothing written, no sheet created)
--   * 42501 for a producer without the capability, a booked artist, an unknown date and an
--     org with the entitlement off
--   * the source sheet, its rows and its links are untouched by a copy
--
-- UUID legend (test-only, rolled back), prefix a05f0000-0000-4000-8000-:
--   users 0000000001NN: 01 admin A, 02 producer A, 03 booked artist, 04 admin B
--   orgs  00000000200N: 1 A, 2 B
--   shows 00000000300N: 1 A main, 2 A other show, 3 B
--   dates 00000000400N: 1 source, 2 no sheet, 3 empty sheet, 4 rows+links, 5 other show,
--         6 other org, 7 no sheet (refused source), 8 producer off, 9 booked artist,
--         10 entitlement off, 11 producer with right
--   artists 00000000500N, bookings 00000000600N
--   sheets 00000000700N: 1 source, 2 empty target (date 3), 3 target with rows (date 4),
--         4 other show (date 5), 5 other org (date 6)
--   rows 0000000080NN, links 0000000090NN
BEGIN;
CREATE EXTENSION IF NOT EXISTS pgtap WITH SCHEMA extensions;
SELECT plan(36);

-- ── Fixtures (triggers off) ─────────────────────────────────────────────────
SET session_replication_role = replica;
INSERT INTO auth.users (id, aud, role, email, email_confirmed_at, raw_app_meta_data, raw_user_meta_data, created_at, updated_at) VALUES
  ('a05f0000-0000-4000-8000-000000000101','authenticated','authenticated','roscopy-admin@example.com',now(),'{"provider":"email"}','{}',now(),now()),
  ('a05f0000-0000-4000-8000-000000000102','authenticated','authenticated','roscopy-producer@example.com',now(),'{"provider":"email"}','{}',now(),now()),
  ('a05f0000-0000-4000-8000-000000000103','authenticated','authenticated','roscopy-artist@example.com',now(),'{"provider":"email"}','{}',now(),now()),
  ('a05f0000-0000-4000-8000-000000000104','authenticated','authenticated','roscopy-admin-b@example.com',now(),'{"provider":"email"}','{}',now(),now());

INSERT INTO public.organizations (id, name, slug) VALUES
  ('a05f0000-0000-4000-8000-000000002001','RoS Copy Org A','roscopy-org-a'),
  ('a05f0000-0000-4000-8000-000000002002','RoS Copy Org B','roscopy-org-b');

INSERT INTO public.org_memberships (org_id, user_id, role) VALUES
  ('a05f0000-0000-4000-8000-000000002001','a05f0000-0000-4000-8000-000000000101','admin'),
  ('a05f0000-0000-4000-8000-000000002001','a05f0000-0000-4000-8000-000000000102','producer'),
  ('a05f0000-0000-4000-8000-000000002001','a05f0000-0000-4000-8000-000000000103','artist'),
  ('a05f0000-0000-4000-8000-000000002002','a05f0000-0000-4000-8000-000000000104','admin');

INSERT INTO public.org_entitlements (org_id, feature, enabled) VALUES
  ('a05f0000-0000-4000-8000-000000002001','run_of_show',true),
  ('a05f0000-0000-4000-8000-000000002002','run_of_show',true);

INSERT INTO public.org_capabilities (org_id, capability, enabled)
VALUES ('a05f0000-0000-4000-8000-000000002001','producer_can_edit_run_of_show',true);

INSERT INTO public.shows (id, org_id, program) VALUES
  ('a05f0000-0000-4000-8000-000000003001','a05f0000-0000-4000-8000-000000002001','RoS Copy Show'),
  ('a05f0000-0000-4000-8000-000000003002','a05f0000-0000-4000-8000-000000002001','RoS Copy Other Show'),
  ('a05f0000-0000-4000-8000-000000003003','a05f0000-0000-4000-8000-000000002002','RoS Copy Org B Show');

INSERT INTO public.show_dates (id, show_id, date, org_id) VALUES
  ('a05f0000-0000-4000-8000-000000004001','a05f0000-0000-4000-8000-000000003001','2099-06-01','a05f0000-0000-4000-8000-000000002001'),
  ('a05f0000-0000-4000-8000-000000004002','a05f0000-0000-4000-8000-000000003001','2099-06-02','a05f0000-0000-4000-8000-000000002001'),
  ('a05f0000-0000-4000-8000-000000004003','a05f0000-0000-4000-8000-000000003001','2099-06-03','a05f0000-0000-4000-8000-000000002001'),
  ('a05f0000-0000-4000-8000-000000004004','a05f0000-0000-4000-8000-000000003001','2099-06-04','a05f0000-0000-4000-8000-000000002001'),
  ('a05f0000-0000-4000-8000-000000004005','a05f0000-0000-4000-8000-000000003002','2099-06-05','a05f0000-0000-4000-8000-000000002001'),
  ('a05f0000-0000-4000-8000-000000004006','a05f0000-0000-4000-8000-000000003003','2099-06-06','a05f0000-0000-4000-8000-000000002002'),
  ('a05f0000-0000-4000-8000-000000004007','a05f0000-0000-4000-8000-000000003001','2099-06-07','a05f0000-0000-4000-8000-000000002001'),
  ('a05f0000-0000-4000-8000-000000004008','a05f0000-0000-4000-8000-000000003001','2099-06-08','a05f0000-0000-4000-8000-000000002001'),
  ('a05f0000-0000-4000-8000-000000004009','a05f0000-0000-4000-8000-000000003001','2099-06-09','a05f0000-0000-4000-8000-000000002001'),
  ('a05f0000-0000-4000-8000-000000004010','a05f0000-0000-4000-8000-000000003001','2099-06-10','a05f0000-0000-4000-8000-000000002001'),
  ('a05f0000-0000-4000-8000-000000004011','a05f0000-0000-4000-8000-000000003001','2099-06-11','a05f0000-0000-4000-8000-000000002001');

INSERT INTO public.artists (id, name, org_id, user_id) VALUES
  ('a05f0000-0000-4000-8000-000000005001','Booked Artist','a05f0000-0000-4000-8000-000000002001','a05f0000-0000-4000-8000-000000000103'),
  ('a05f0000-0000-4000-8000-000000005002','Second Artist','a05f0000-0000-4000-8000-000000002001',null),
  ('a05f0000-0000-4000-8000-000000005003','Third Artist','a05f0000-0000-4000-8000-000000002001',null);

INSERT INTO public.bookings (id, show_date_id, artist_id, status, is_understudy, org_id) VALUES
  ('a05f0000-0000-4000-8000-000000006001','a05f0000-0000-4000-8000-000000004009','a05f0000-0000-4000-8000-000000005001','confirmed',false,'a05f0000-0000-4000-8000-000000002001');

-- The source sheet has a custom fifth column so a copy of the columns is visible.
INSERT INTO public.run_of_show_sheets (id, org_id, show_date_id, columns) VALUES
  ('a05f0000-0000-4000-8000-000000007001','a05f0000-0000-4000-8000-000000002001','a05f0000-0000-4000-8000-000000004001',
   '[{"key":"audio","label":"Sound","width":200,"visible":true},
     {"key":"light","label":"Light","width":160,"visible":false},
     {"key":"col_abcd1234","label":"Pyro","width":120,"visible":true}]'::jsonb);
INSERT INTO public.run_of_show_sheets (id, org_id, show_date_id) VALUES
  ('a05f0000-0000-4000-8000-000000007002','a05f0000-0000-4000-8000-000000002001','a05f0000-0000-4000-8000-000000004003'),
  ('a05f0000-0000-4000-8000-000000007003','a05f0000-0000-4000-8000-000000002001','a05f0000-0000-4000-8000-000000004004'),
  ('a05f0000-0000-4000-8000-000000007004','a05f0000-0000-4000-8000-000000002001','a05f0000-0000-4000-8000-000000004005'),
  ('a05f0000-0000-4000-8000-000000007005','a05f0000-0000-4000-8000-000000002002','a05f0000-0000-4000-8000-000000004006');

INSERT INTO public.run_of_show_rows (id, org_id, sheet_id, position, kind, title, duration_seconds, cells) VALUES
  ('a05f0000-0000-4000-8000-000000008001','a05f0000-0000-4000-8000-000000002001','a05f0000-0000-4000-8000-000000007001',0,'section','Act 1',null,'{}'),
  ('a05f0000-0000-4000-8000-000000008002','a05f0000-0000-4000-8000-000000002001','a05f0000-0000-4000-8000-000000007001',1,'item','Opening',600,'{"audio":"cue 1","col_abcd1234":"3 shots"}'),
  ('a05f0000-0000-4000-8000-000000008003','a05f0000-0000-4000-8000-000000002001','a05f0000-0000-4000-8000-000000007001',2,'note','Check the stage',null,'{"audio":"mute"}'),
  -- target 7003 already holds two rows, one with a link (replace case)
  ('a05f0000-0000-4000-8000-000000008011','a05f0000-0000-4000-8000-000000002001','a05f0000-0000-4000-8000-000000007003',0,'item','Old one',60,'{}'),
  ('a05f0000-0000-4000-8000-000000008012','a05f0000-0000-4000-8000-000000002001','a05f0000-0000-4000-8000-000000007003',1,'item','Old two',60,'{}'),
  -- sheets of another show and another org, copied from only by crafted requests
  ('a05f0000-0000-4000-8000-000000008021','a05f0000-0000-4000-8000-000000002001','a05f0000-0000-4000-8000-000000007004',0,'item','Other show row',60,'{}'),
  ('a05f0000-0000-4000-8000-000000008031','a05f0000-0000-4000-8000-000000002002','a05f0000-0000-4000-8000-000000007005',0,'item','Other org row',60,'{}');

INSERT INTO public.run_of_show_row_artists (id, org_id, row_id, artist_id) VALUES
  ('a05f0000-0000-4000-8000-000000009001','a05f0000-0000-4000-8000-000000002001','a05f0000-0000-4000-8000-000000008002','a05f0000-0000-4000-8000-000000005001'),
  ('a05f0000-0000-4000-8000-000000009002','a05f0000-0000-4000-8000-000000002001','a05f0000-0000-4000-8000-000000008002','a05f0000-0000-4000-8000-000000005002'),
  ('a05f0000-0000-4000-8000-000000009003','a05f0000-0000-4000-8000-000000002001','a05f0000-0000-4000-8000-000000008003','a05f0000-0000-4000-8000-000000005003'),
  ('a05f0000-0000-4000-8000-000000009011','a05f0000-0000-4000-8000-000000002001','a05f0000-0000-4000-8000-000000008011','a05f0000-0000-4000-8000-000000005001');
SET session_replication_role = DEFAULT;

-- Snapshot of the source (rows, links, sheet) for the "unchanged" check at the end.
CREATE TEMP TABLE ros_snap (label text, v text);
CREATE TEMP TABLE ros_ids (n int, id uuid);
GRANT ALL ON ros_ids TO authenticated;
INSERT INTO ros_snap VALUES ('before', (
  SELECT md5(
    (SELECT s.columns::text || coalesce(s.copied_from_sheet_id::text, '') FROM public.run_of_show_sheets s WHERE s.id = 'a05f0000-0000-4000-8000-000000007001')
    || (SELECT coalesce(string_agg(r.id::text || r.position || r.kind || r.title || coalesce(r.duration_seconds::text, '-') || r.cells::text, ',' ORDER BY r.id), '')
          FROM public.run_of_show_rows r WHERE r.sheet_id = 'a05f0000-0000-4000-8000-000000007001')
    || (SELECT coalesce(string_agg(ra.id::text || ra.row_id::text || ra.artist_id::text, ',' ORDER BY ra.id), '')
          FROM public.run_of_show_row_artists ra JOIN public.run_of_show_rows r ON r.id = ra.row_id
         WHERE r.sheet_id = 'a05f0000-0000-4000-8000-000000007001'))));

-- ── 1. Structure ────────────────────────────────────────────────────────────
SELECT ok(
  NOT has_function_privilege('anon', 'public.copy_run_of_show(uuid, uuid, boolean)', 'execute')
  AND has_function_privilege('authenticated', 'public.copy_run_of_show(uuid, uuid, boolean)', 'execute')
  AND has_function_privilege('service_role', 'public.copy_run_of_show(uuid, uuid, boolean)', 'execute'),
  'copy_run_of_show is closed to anon and open to authenticated and service_role');
SELECT is(
  (SELECT prosecdef FROM pg_proc WHERE oid = 'public.copy_run_of_show(uuid, uuid, boolean)'::regprocedure),
  false, 'copy_run_of_show is SECURITY INVOKER');

-- ── 2. Admin copies onto a date without a sheet ─────────────────────────────
SELECT set_config('request.jwt.claims','{"sub":"a05f0000-0000-4000-8000-000000000101","role":"authenticated"}',true);
SET LOCAL ROLE authenticated;
INSERT INTO ros_ids VALUES
  (1, public.copy_run_of_show('a05f0000-0000-4000-8000-000000004002', 'a05f0000-0000-4000-8000-000000007001'));
SELECT is((SELECT id FROM ros_ids WHERE n = 1),
  (SELECT id FROM public.run_of_show_sheets WHERE show_date_id = 'a05f0000-0000-4000-8000-000000004002'),
  'a date without a sheet gets one and its id is returned');
SELECT is(
  (SELECT columns FROM public.run_of_show_sheets WHERE show_date_id = 'a05f0000-0000-4000-8000-000000004002'),
  (SELECT columns FROM public.run_of_show_sheets WHERE id = 'a05f0000-0000-4000-8000-000000007001'),
  'the columns equal the source columns');
SELECT is(
  (SELECT copied_from_sheet_id FROM public.run_of_show_sheets WHERE id = (SELECT id FROM ros_ids WHERE n = 1)),
  'a05f0000-0000-4000-8000-000000007001'::uuid, 'copied_from_sheet_id points at the source');
SELECT is(
  (SELECT count(*)::int FROM public.run_of_show_rows WHERE sheet_id = (SELECT id FROM ros_ids WHERE n = 1)),
  3, 'all three rows are copied');
SELECT is(
  (SELECT array_agg(ARRAY[position::text, kind, title, coalesce(duration_seconds::text, '-'), cells::text] ORDER BY position)
     FROM public.run_of_show_rows WHERE sheet_id = (SELECT id FROM ros_ids WHERE n = 1)),
  (SELECT array_agg(ARRAY[position::text, kind, title, coalesce(duration_seconds::text, '-'), cells::text] ORDER BY position)
     FROM public.run_of_show_rows WHERE sheet_id = 'a05f0000-0000-4000-8000-000000007001'),
  'positions, kinds, titles, durations and cells equal the source');
SELECT is(
  (SELECT count(*)::int FROM public.run_of_show_rows
    WHERE sheet_id = (SELECT id FROM ros_ids WHERE n = 1)
      AND id IN (SELECT id FROM public.run_of_show_rows WHERE sheet_id = 'a05f0000-0000-4000-8000-000000007001')),
  0, 'the copied rows are new rows');
SELECT is(
  (SELECT count(*)::int FROM public.run_of_show_row_artists ra JOIN public.run_of_show_rows r ON r.id = ra.row_id
    WHERE r.sheet_id = (SELECT id FROM ros_ids WHERE n = 1)),
  3, 'the link count equals the source link count');
SELECT is(
  (SELECT array_agg(r.position::text || ':' || ra.artist_id::text ORDER BY r.position, ra.artist_id)
     FROM public.run_of_show_row_artists ra JOIN public.run_of_show_rows r ON r.id = ra.row_id
    WHERE r.sheet_id = (SELECT id FROM ros_ids WHERE n = 1)),
  (SELECT array_agg(r.position::text || ':' || ra.artist_id::text ORDER BY r.position, ra.artist_id)
     FROM public.run_of_show_row_artists ra JOIN public.run_of_show_rows r ON r.id = ra.row_id
    WHERE r.sheet_id = 'a05f0000-0000-4000-8000-000000007001'),
  'each copied row links the same artists as its source row');

-- ── 3. Existing empty sheet: same sheet id ──────────────────────────────────
INSERT INTO ros_ids VALUES
  (2, public.copy_run_of_show('a05f0000-0000-4000-8000-000000004003', 'a05f0000-0000-4000-8000-000000007001'));
SELECT is((SELECT id FROM ros_ids WHERE n = 2), 'a05f0000-0000-4000-8000-000000007002'::uuid,
  'an existing empty sheet is filled and keeps its id');
SELECT is(
  (SELECT count(*)::int FROM public.run_of_show_rows WHERE sheet_id = 'a05f0000-0000-4000-8000-000000007002'),
  3, 'the existing empty sheet now has the rows');
SELECT is(
  (SELECT columns FROM public.run_of_show_sheets WHERE id = 'a05f0000-0000-4000-8000-000000007002'),
  (SELECT columns FROM public.run_of_show_sheets WHERE id = 'a05f0000-0000-4000-8000-000000007001'),
  'the existing empty sheet takes the source columns');

-- ── 4. Sheet with rows: refused unless p_replace ────────────────────────────
SELECT throws_ok(
  $$ SELECT public.copy_run_of_show('a05f0000-0000-4000-8000-000000004004', 'a05f0000-0000-4000-8000-000000007001') $$,
  '22023', 'run_of_show_not_empty', 'a sheet with rows is not overwritten by default');
SELECT throws_ok(
  $$ SELECT public.copy_run_of_show('a05f0000-0000-4000-8000-000000004004', 'a05f0000-0000-4000-8000-000000007001', false) $$,
  '22023', 'run_of_show_not_empty', 'p_replace false is the same as the default');
SELECT is(
  (SELECT array_agg(title ORDER BY position) FROM public.run_of_show_rows WHERE sheet_id = 'a05f0000-0000-4000-8000-000000007003'),
  ARRAY['Old one','Old two'], 'a refused copy leaves the rows as they were');
SELECT is(
  (SELECT count(*)::int FROM public.run_of_show_row_artists WHERE id = 'a05f0000-0000-4000-8000-000000009011'),
  1, 'a refused copy leaves the links as they were');

-- ── 5. Replace ──────────────────────────────────────────────────────────────
SELECT lives_ok(
  $$ SELECT public.copy_run_of_show('a05f0000-0000-4000-8000-000000004004', 'a05f0000-0000-4000-8000-000000007001', true) $$,
  'p_replace true copies onto a sheet with rows');
SELECT is(
  (SELECT array_agg(title ORDER BY position) FROM public.run_of_show_rows WHERE sheet_id = 'a05f0000-0000-4000-8000-000000007003'),
  ARRAY['Act 1','Opening','Check the stage'], 'only the copied rows remain');
SELECT is(
  (SELECT array_agg(position ORDER BY position) FROM public.run_of_show_rows WHERE sheet_id = 'a05f0000-0000-4000-8000-000000007003'),
  ARRAY[0,1,2], 'positions run 0..n-1 without gaps');
SELECT is(
  (SELECT count(*)::int FROM public.run_of_show_rows WHERE id IN
    ('a05f0000-0000-4000-8000-000000008011','a05f0000-0000-4000-8000-000000008012')),
  0, 'the old rows are gone');
SELECT is(
  (SELECT count(*)::int FROM public.run_of_show_row_artists WHERE id = 'a05f0000-0000-4000-8000-000000009011'),
  0, 'the old link is gone');
SELECT is(
  (SELECT count(*)::int FROM public.run_of_show_row_artists ra JOIN public.run_of_show_rows r ON r.id = ra.row_id
    WHERE r.sheet_id = 'a05f0000-0000-4000-8000-000000007003'),
  3, 'the sheet holds exactly the copied links');

-- ── 6. Invalid sources: nothing written ─────────────────────────────────────
SELECT throws_ok(
  $$ SELECT public.copy_run_of_show('a05f0000-0000-4000-8000-000000004007', 'a05f0000-0000-4000-8000-000000007004') $$,
  '22023', 'run_of_show_copy_source_invalid', 'a source of another show is refused');
SELECT throws_ok(
  $$ SELECT public.copy_run_of_show('a05f0000-0000-4000-8000-000000004007', 'a05f0000-0000-4000-8000-000000007005') $$,
  '22023', 'run_of_show_copy_source_invalid', 'a source of another org is refused');
SELECT throws_ok(
  $$ SELECT public.copy_run_of_show('a05f0000-0000-4000-8000-000000004007', 'a05f0000-0000-4000-8000-00000000f999') $$,
  '22023', 'run_of_show_copy_source_invalid', 'an unknown source sheet is refused');
SELECT throws_ok(
  $$ SELECT public.copy_run_of_show('a05f0000-0000-4000-8000-000000004003', 'a05f0000-0000-4000-8000-000000007002', true) $$,
  '22023', 'run_of_show_copy_source_invalid', 'copying a date onto itself is refused, even with p_replace');
SELECT is(
  (SELECT count(*)::int FROM public.run_of_show_sheets WHERE show_date_id = 'a05f0000-0000-4000-8000-000000004007'),
  0, 'a refused source creates no sheet');
SELECT is(
  (SELECT count(*)::int FROM public.run_of_show_rows WHERE sheet_id = 'a05f0000-0000-4000-8000-000000007002'),
  3, 'a refused self copy leaves the sheet as it was');
RESET ROLE;

-- ── 7. Producer: with the right succeeds, without it 42501 ──────────────────
SELECT set_config('request.jwt.claims','{"sub":"a05f0000-0000-4000-8000-000000000102","role":"authenticated"}',true);
SET LOCAL ROLE authenticated;
SELECT lives_ok(
  $$ SELECT public.copy_run_of_show('a05f0000-0000-4000-8000-000000004011', 'a05f0000-0000-4000-8000-000000007001') $$,
  'a producer with producer_can_edit_run_of_show copies');
RESET ROLE;

SET session_replication_role = replica;
UPDATE public.org_capabilities SET enabled = false
 WHERE org_id = 'a05f0000-0000-4000-8000-000000002001' AND capability = 'producer_can_edit_run_of_show';
SET session_replication_role = DEFAULT;
SET LOCAL ROLE authenticated;
SELECT throws_ok(
  $$ SELECT public.copy_run_of_show('a05f0000-0000-4000-8000-000000004008', 'a05f0000-0000-4000-8000-000000007001') $$,
  '42501', 'run_of_show_forbidden', 'a producer without the right gets 42501');
RESET ROLE;

-- ── 8. Booked artist, unknown date, entitlement off ─────────────────────────
SELECT set_config('request.jwt.claims','{"sub":"a05f0000-0000-4000-8000-000000000103","role":"authenticated"}',true);
SET LOCAL ROLE authenticated;
SELECT throws_ok(
  $$ SELECT public.copy_run_of_show('a05f0000-0000-4000-8000-000000004009', 'a05f0000-0000-4000-8000-000000007001') $$,
  '42501', 'run_of_show_forbidden', 'a booked artist gets 42501');
RESET ROLE;

SELECT set_config('request.jwt.claims','{"sub":"a05f0000-0000-4000-8000-000000000101","role":"authenticated"}',true);
SET LOCAL ROLE authenticated;
SELECT throws_ok(
  $$ SELECT public.copy_run_of_show('a05f0000-0000-4000-8000-00000000f998', 'a05f0000-0000-4000-8000-000000007001') $$,
  '42501', 'run_of_show_forbidden', 'an unknown target date gets 42501');
RESET ROLE;

SET session_replication_role = replica;
UPDATE public.org_entitlements SET enabled = false
 WHERE org_id = 'a05f0000-0000-4000-8000-000000002001' AND feature = 'run_of_show';
SET session_replication_role = DEFAULT;
SET LOCAL ROLE authenticated;
SELECT throws_ok(
  $$ SELECT public.copy_run_of_show('a05f0000-0000-4000-8000-000000004010', 'a05f0000-0000-4000-8000-000000007001') $$,
  '42501', 'run_of_show_forbidden', 'an admin gets 42501 while the run_of_show entitlement is off');
RESET ROLE;
SET session_replication_role = replica;
UPDATE public.org_entitlements SET enabled = true
 WHERE org_id = 'a05f0000-0000-4000-8000-000000002001' AND feature = 'run_of_show';
SET session_replication_role = DEFAULT;

SELECT is(
  (SELECT count(*)::int FROM public.run_of_show_sheets
    WHERE show_date_id IN ('a05f0000-0000-4000-8000-000000004008','a05f0000-0000-4000-8000-000000004009',
                           'a05f0000-0000-4000-8000-000000004010')),
  0, 'no refused call created a sheet');

-- ── 9. The source is untouched ──────────────────────────────────────────────
SELECT is(
  (SELECT md5(
    (SELECT s.columns::text || coalesce(s.copied_from_sheet_id::text, '') FROM public.run_of_show_sheets s WHERE s.id = 'a05f0000-0000-4000-8000-000000007001')
    || (SELECT coalesce(string_agg(r.id::text || r.position || r.kind || r.title || coalesce(r.duration_seconds::text, '-') || r.cells::text, ',' ORDER BY r.id), '')
          FROM public.run_of_show_rows r WHERE r.sheet_id = 'a05f0000-0000-4000-8000-000000007001')
    || (SELECT coalesce(string_agg(ra.id::text || ra.row_id::text || ra.artist_id::text, ',' ORDER BY ra.id), '')
          FROM public.run_of_show_row_artists ra JOIN public.run_of_show_rows r ON r.id = ra.row_id
         WHERE r.sheet_id = 'a05f0000-0000-4000-8000-000000007001'))),
  (SELECT v FROM ros_snap WHERE label = 'before'),
  'the source sheet, rows and links are unchanged after all copies');

SELECT * FROM finish();
ROLLBACK;
