-- Run of show editor support (20261215154053_run_of_show_editor.sql):
--   * ensure_run_of_show_sheet: idempotent, localized default columns, never rewrites an
--     existing sheet, refuses (42501, nothing created) whoever the sheet INSERT policy
--     refuses (producer without the right, booked artist, other org, entitlement off)
--   * set_run_of_show_row_artists keeps its behavior for NULL input and NULL elements
--   * add/move/remove_run_of_show_column: one column per call, server-side key, the
--     12-column limit, hidden neighbours skipped, only the removed key stripped from
--     cells, a column added after a stale read survives, 42501 without the right
--
-- UUID legend (test-only, rolled back), prefix a05e0000-0000-4000-8000-:
--   users 0000000001NN: 01 admin A, 02 producer A, 03 booked artist, 04 admin B
--   orgs  00000000200N: 1 A, 2 B
--   shows 00000000300N, dates 00000000400N, artists 00000000500N, bookings 00000000600N
BEGIN;
CREATE EXTENSION IF NOT EXISTS pgtap WITH SCHEMA extensions;
SELECT plan(36);

-- ── Fixtures (triggers off) ─────────────────────────────────────────────────
SET session_replication_role = replica;
INSERT INTO auth.users (id, aud, role, email, email_confirmed_at, raw_app_meta_data, raw_user_meta_data, created_at, updated_at) VALUES
  ('a05e0000-0000-4000-8000-000000000101','authenticated','authenticated','roseditor-admin@example.com',now(),'{"provider":"email"}','{}',now(),now()),
  ('a05e0000-0000-4000-8000-000000000102','authenticated','authenticated','roseditor-producer@example.com',now(),'{"provider":"email"}','{}',now(),now()),
  ('a05e0000-0000-4000-8000-000000000103','authenticated','authenticated','roseditor-artist@example.com',now(),'{"provider":"email"}','{}',now(),now()),
  ('a05e0000-0000-4000-8000-000000000104','authenticated','authenticated','roseditor-admin-b@example.com',now(),'{"provider":"email"}','{}',now(),now());

INSERT INTO public.organizations (id, name, slug) VALUES
  ('a05e0000-0000-4000-8000-000000002001','RoS Editor Org A','roseditor-org-a'),
  ('a05e0000-0000-4000-8000-000000002002','RoS Editor Org B','roseditor-org-b');

INSERT INTO public.org_memberships (org_id, user_id, role) VALUES
  ('a05e0000-0000-4000-8000-000000002001','a05e0000-0000-4000-8000-000000000101','admin'),
  ('a05e0000-0000-4000-8000-000000002001','a05e0000-0000-4000-8000-000000000102','producer'),
  ('a05e0000-0000-4000-8000-000000002001','a05e0000-0000-4000-8000-000000000103','artist'),
  ('a05e0000-0000-4000-8000-000000002002','a05e0000-0000-4000-8000-000000000104','admin');

INSERT INTO public.org_entitlements (org_id, feature, enabled) VALUES
  ('a05e0000-0000-4000-8000-000000002001','run_of_show',true),
  ('a05e0000-0000-4000-8000-000000002002','run_of_show',true);

INSERT INTO public.shows (id, org_id, program) VALUES
  ('a05e0000-0000-4000-8000-000000003001','a05e0000-0000-4000-8000-000000002001','RoS Editor Show');

-- 4001 admin twice, 4002 de, 4003 en then rename, 4004 unknown lang, 4005 producer ok,
-- 4006 producer off, 4007 booked artist, 4008 other org admin, 4009 entitlement off.
INSERT INTO public.show_dates (id, show_id, date, org_id) VALUES
  ('a05e0000-0000-4000-8000-000000004001','a05e0000-0000-4000-8000-000000003001','2099-05-01','a05e0000-0000-4000-8000-000000002001'),
  ('a05e0000-0000-4000-8000-000000004002','a05e0000-0000-4000-8000-000000003001','2099-05-02','a05e0000-0000-4000-8000-000000002001'),
  ('a05e0000-0000-4000-8000-000000004003','a05e0000-0000-4000-8000-000000003001','2099-05-03','a05e0000-0000-4000-8000-000000002001'),
  ('a05e0000-0000-4000-8000-000000004004','a05e0000-0000-4000-8000-000000003001','2099-05-04','a05e0000-0000-4000-8000-000000002001'),
  ('a05e0000-0000-4000-8000-000000004005','a05e0000-0000-4000-8000-000000003001','2099-05-05','a05e0000-0000-4000-8000-000000002001'),
  ('a05e0000-0000-4000-8000-000000004006','a05e0000-0000-4000-8000-000000003001','2099-05-06','a05e0000-0000-4000-8000-000000002001'),
  ('a05e0000-0000-4000-8000-000000004007','a05e0000-0000-4000-8000-000000003001','2099-05-07','a05e0000-0000-4000-8000-000000002001'),
  ('a05e0000-0000-4000-8000-000000004008','a05e0000-0000-4000-8000-000000003001','2099-05-08','a05e0000-0000-4000-8000-000000002001'),
  ('a05e0000-0000-4000-8000-000000004009','a05e0000-0000-4000-8000-000000003001','2099-05-09','a05e0000-0000-4000-8000-000000002001');

INSERT INTO public.artists (id, name, org_id, user_id) VALUES
  ('a05e0000-0000-4000-8000-000000005001','Booked Artist','a05e0000-0000-4000-8000-000000002001','a05e0000-0000-4000-8000-000000000103'),
  ('a05e0000-0000-4000-8000-000000005002','Second Artist','a05e0000-0000-4000-8000-000000002001',null),
  ('a05e0000-0000-4000-8000-000000005003','Third Artist','a05e0000-0000-4000-8000-000000002001',null);

INSERT INTO public.bookings (id, show_date_id, artist_id, status, is_understudy, org_id) VALUES
  ('a05e0000-0000-4000-8000-000000006001','a05e0000-0000-4000-8000-000000004007','a05e0000-0000-4000-8000-000000005001','confirmed',false,'a05e0000-0000-4000-8000-000000002001');
SET session_replication_role = DEFAULT;

-- The producer right is on for the whole file until the producer-off case.
SET session_replication_role = replica;
INSERT INTO public.org_capabilities (org_id, capability, enabled)
VALUES ('a05e0000-0000-4000-8000-000000002001','producer_can_edit_run_of_show',true);
SET session_replication_role = DEFAULT;

-- ── 1. Structure ────────────────────────────────────────────────────────────
SELECT ok(
  NOT has_function_privilege('anon', 'public.ensure_run_of_show_sheet(uuid, text)', 'execute')
  AND has_function_privilege('authenticated', 'public.ensure_run_of_show_sheet(uuid, text)', 'execute')
  AND has_function_privilege('service_role', 'public.ensure_run_of_show_sheet(uuid, text)', 'execute'),
  'ensure_run_of_show_sheet is closed to anon and open to authenticated and service_role');
SELECT is(
  (SELECT prosecdef FROM pg_proc WHERE oid = 'public.ensure_run_of_show_sheet(uuid, text)'::regprocedure),
  false, 'ensure_run_of_show_sheet is SECURITY INVOKER');

-- ── 2. Admin: idempotent, localized defaults ────────────────────────────────
SELECT set_config('request.jwt.claims','{"sub":"a05e0000-0000-4000-8000-000000000101","role":"authenticated"}',true);
SET LOCAL ROLE authenticated;
CREATE TEMP TABLE ros_ids (n int, id uuid);
GRANT ALL ON ros_ids TO authenticated;
INSERT INTO ros_ids VALUES
  (1, public.ensure_run_of_show_sheet('a05e0000-0000-4000-8000-000000004001')),
  (2, public.ensure_run_of_show_sheet('a05e0000-0000-4000-8000-000000004001'));
SELECT is((SELECT id FROM ros_ids WHERE n = 2), (SELECT id FROM ros_ids WHERE n = 1),
  'two calls on the same date return the same sheet id');
SELECT is(
  (SELECT count(*)::int FROM public.run_of_show_sheets WHERE show_date_id = 'a05e0000-0000-4000-8000-000000004001'),
  1, 'exactly one sheet exists for the date');

SELECT public.ensure_run_of_show_sheet('a05e0000-0000-4000-8000-000000004002', 'de');
SELECT is(
  (SELECT array_agg(c->>'label' ORDER BY o) FROM public.run_of_show_sheets s,
     jsonb_array_elements(s.columns) WITH ORDINALITY AS t(c, o)
    WHERE s.show_date_id = 'a05e0000-0000-4000-8000-000000004002'),
  ARRAY['Ton','Licht','Video','Notizen'], 'de gives the German labels');
SELECT is(
  (SELECT array_agg(c->>'key' ORDER BY o) FROM public.run_of_show_sheets s,
     jsonb_array_elements(s.columns) WITH ORDINALITY AS t(c, o)
    WHERE s.show_date_id = 'a05e0000-0000-4000-8000-000000004002'),
  ARRAY['audio','light','video','notes'], 'de keeps the keys audio, light, video, notes');

SELECT public.ensure_run_of_show_sheet('a05e0000-0000-4000-8000-000000004003', 'en');
SELECT is(
  (SELECT array_agg(c->>'label' ORDER BY o) FROM public.run_of_show_sheets s,
     jsonb_array_elements(s.columns) WITH ORDINALITY AS t(c, o)
    WHERE s.show_date_id = 'a05e0000-0000-4000-8000-000000004003'),
  ARRAY['Audio','Light','Video','Notes'], 'en gives the English labels');

SELECT public.ensure_run_of_show_sheet('a05e0000-0000-4000-8000-000000004004', 'fr');
SELECT is(
  (SELECT array_agg(c->>'label' ORDER BY o) FROM public.run_of_show_sheets s,
     jsonb_array_elements(s.columns) WITH ORDINALITY AS t(c, o)
    WHERE s.show_date_id = 'a05e0000-0000-4000-8000-000000004004'),
  ARRAY['Audio','Light','Video','Notes'], 'an unknown language gives the English labels');

-- An existing sheet keeps its columns.
SELECT public.update_run_of_show_column(
  (SELECT id FROM public.run_of_show_sheets WHERE show_date_id = 'a05e0000-0000-4000-8000-000000004003'),
  'audio', '{"label":"Sound"}');
SELECT public.ensure_run_of_show_sheet('a05e0000-0000-4000-8000-000000004003', 'de');
SELECT is(
  (SELECT s.columns->0->>'label' FROM public.run_of_show_sheets s
    WHERE s.show_date_id = 'a05e0000-0000-4000-8000-000000004003'),
  'Sound', 'a second call never rewrites the columns of an existing sheet');
RESET ROLE;

-- ── 3. Producer with the right succeeds; without it, refused ────────────────
SELECT set_config('request.jwt.claims','{"sub":"a05e0000-0000-4000-8000-000000000102","role":"authenticated"}',true);
SET LOCAL ROLE authenticated;
SELECT lives_ok(
  $$ SELECT public.ensure_run_of_show_sheet('a05e0000-0000-4000-8000-000000004005') $$,
  'a producer with producer_can_edit_run_of_show creates the sheet');
RESET ROLE;

SET session_replication_role = replica;
UPDATE public.org_capabilities SET enabled = false
 WHERE org_id = 'a05e0000-0000-4000-8000-000000002001' AND capability = 'producer_can_edit_run_of_show';
SET session_replication_role = DEFAULT;
SET LOCAL ROLE authenticated;
SELECT throws_ok(
  $$ SELECT public.ensure_run_of_show_sheet('a05e0000-0000-4000-8000-000000004006') $$,
  '42501', 'run_of_show_forbidden', 'a producer without the right gets 42501');
SELECT throws_ok(
  $$ SELECT public.ensure_run_of_show_sheet('a05e0000-0000-4000-8000-000000004001') $$,
  '42501', 'run_of_show_forbidden', 'a producer without the right gets 42501 even for an existing sheet');
RESET ROLE;

-- ── 4. Booked artist and other org: refused ─────────────────────────────────
SELECT set_config('request.jwt.claims','{"sub":"a05e0000-0000-4000-8000-000000000103","role":"authenticated"}',true);
SET LOCAL ROLE authenticated;
SELECT throws_ok(
  $$ SELECT public.ensure_run_of_show_sheet('a05e0000-0000-4000-8000-000000004007') $$,
  '42501', 'run_of_show_forbidden', 'a booked artist gets 42501');
RESET ROLE;

SELECT set_config('request.jwt.claims','{"sub":"a05e0000-0000-4000-8000-000000000104","role":"authenticated"}',true);
SET LOCAL ROLE authenticated;
SELECT throws_ok(
  $$ SELECT public.ensure_run_of_show_sheet('a05e0000-0000-4000-8000-000000004008') $$,
  '42501', 'run_of_show_forbidden', 'a member of another org gets 42501');
SELECT throws_ok(
  $$ SELECT public.ensure_run_of_show_sheet('a05e0000-0000-4000-8000-000000009999') $$,
  '42501', 'run_of_show_forbidden', 'an unknown date gets 42501');
RESET ROLE;

-- ── 5. Entitlement off: no new path ────────────────────────────────────────
SET session_replication_role = replica;
UPDATE public.org_entitlements SET enabled = false
 WHERE org_id = 'a05e0000-0000-4000-8000-000000002001' AND feature = 'run_of_show';
SET session_replication_role = DEFAULT;
SELECT set_config('request.jwt.claims','{"sub":"a05e0000-0000-4000-8000-000000000101","role":"authenticated"}',true);
SET LOCAL ROLE authenticated;
SELECT throws_ok(
  $$ SELECT public.ensure_run_of_show_sheet('a05e0000-0000-4000-8000-000000004009') $$,
  '42501', 'run_of_show_forbidden', 'an admin gets 42501 while the run_of_show entitlement is off');
RESET ROLE;
SET session_replication_role = replica;
UPDATE public.org_entitlements SET enabled = true
 WHERE org_id = 'a05e0000-0000-4000-8000-000000002001' AND feature = 'run_of_show';
SET session_replication_role = DEFAULT;

SELECT is(
  (SELECT count(*)::int FROM public.run_of_show_sheets
    WHERE show_date_id IN ('a05e0000-0000-4000-8000-000000004006','a05e0000-0000-4000-8000-000000004007',
                           'a05e0000-0000-4000-8000-000000004008','a05e0000-0000-4000-8000-000000004009')),
  0, 'no refused call created a sheet');

-- ── 6. set_run_of_show_row_artists regression (NULL input and elements) ─────
SELECT set_config('request.jwt.claims','{"sub":"a05e0000-0000-4000-8000-000000000101","role":"authenticated"}',true);
SET LOCAL ROLE authenticated;
CREATE TEMP TABLE ros_row (id uuid);
GRANT ALL ON ros_row TO authenticated;
INSERT INTO ros_row
  SELECT public.insert_run_of_show_row((SELECT id FROM ros_ids WHERE n = 1), null, 'item', 60);
SELECT public.set_run_of_show_row_artists((SELECT id FROM ros_row),
  ARRAY['a05e0000-0000-4000-8000-000000005001','a05e0000-0000-4000-8000-000000005002']::uuid[]);
SELECT public.set_run_of_show_row_artists((SELECT id FROM ros_row),
  ARRAY['a05e0000-0000-4000-8000-000000005003', NULL]::uuid[]);
SELECT is(
  (SELECT array_agg(artist_id ORDER BY artist_id) FROM public.run_of_show_row_artists WHERE row_id = (SELECT id FROM ros_row)),
  ARRAY['a05e0000-0000-4000-8000-000000005003']::uuid[],
  'a list with a NULL element leaves exactly the non-NULL ids');
SELECT public.set_run_of_show_row_artists((SELECT id FROM ros_row), NULL);
SELECT is(
  (SELECT count(*)::int FROM public.run_of_show_row_artists WHERE row_id = (SELECT id FROM ros_row)),
  0, 'a NULL list clears the links');
SELECT public.set_run_of_show_row_artists((SELECT id FROM ros_row),
  ARRAY['a05e0000-0000-4000-8000-000000005001','a05e0000-0000-4000-8000-000000005001']::uuid[]);
SELECT is(
  (SELECT count(*)::int FROM public.run_of_show_row_artists WHERE row_id = (SELECT id FROM ros_row)),
  1, 'duplicate ids collapse to one link');
RESET ROLE;

-- ── 7. Single-column RPCs ───────────────────────────────────────────────────
SELECT ok(
  NOT has_function_privilege('anon', 'public.add_run_of_show_column(uuid, text)', 'execute')
  AND NOT has_function_privilege('anon', 'public.move_run_of_show_column(uuid, text, integer)', 'execute')
  AND NOT has_function_privilege('anon', 'public.remove_run_of_show_column(uuid, text)', 'execute')
  AND has_function_privilege('authenticated', 'public.add_run_of_show_column(uuid, text)', 'execute')
  AND has_function_privilege('authenticated', 'public.move_run_of_show_column(uuid, text, integer)', 'execute')
  AND has_function_privilege('authenticated', 'public.remove_run_of_show_column(uuid, text)', 'execute')
  AND has_function_privilege('service_role', 'public.add_run_of_show_column(uuid, text)', 'execute')
  AND has_function_privilege('service_role', 'public.move_run_of_show_column(uuid, text, integer)', 'execute')
  AND has_function_privilege('service_role', 'public.remove_run_of_show_column(uuid, text)', 'execute'),
  'the single-column RPCs are closed to anon and open to authenticated and service_role');
SELECT is(
  (SELECT count(*)::int FROM pg_proc
    WHERE oid IN ('public.add_run_of_show_column(uuid, text)'::regprocedure,
                  'public.move_run_of_show_column(uuid, text, integer)'::regprocedure,
                  'public.remove_run_of_show_column(uuid, text)'::regprocedure)
      AND NOT prosecdef),
  3, 'the single-column RPCs are SECURITY INVOKER');
SELECT ok(
  (SELECT strpos(prosrc, 'from public.run_of_show_rows') > 0
      AND strpos(prosrc, 'from public.run_of_show_rows') < strpos(prosrc, 'from public.run_of_show_sheets')
     FROM pg_proc WHERE oid = 'public.remove_run_of_show_column(uuid, text)'::regprocedure),
  'remove_run_of_show_column locks the rows before the sheet');

SELECT set_config('request.jwt.claims','{"sub":"a05e0000-0000-4000-8000-000000000101","role":"authenticated"}',true);
SET LOCAL ROLE authenticated;
CREATE TEMP TABLE ros_col (n int, k text);
GRANT ALL ON ros_col TO authenticated;

-- add (sheet of 4004: audio, light, video, notes)
INSERT INTO ros_col VALUES (1, public.add_run_of_show_column(
  (SELECT id FROM public.run_of_show_sheets WHERE show_date_id = 'a05e0000-0000-4000-8000-000000004004'), '  Props  '));
SELECT ok((SELECT k FROM ros_col WHERE n = 1) ~ '^col_[a-z0-9]{8}$',
  'add_run_of_show_column returns a col_ key of 8 lowercase alphanumerics');
SELECT is(
  (SELECT s.columns->-1 FROM public.run_of_show_sheets s
    WHERE s.show_date_id = 'a05e0000-0000-4000-8000-000000004004'),
  jsonb_build_object('key', (SELECT k FROM ros_col WHERE n = 1), 'label', 'Props', 'width', 160, 'visible', true),
  'the new column is appended, visible, 160 wide, with the trimmed label');
SELECT throws_ok(
  $$ SELECT public.add_run_of_show_column(
       (SELECT id FROM public.run_of_show_sheets WHERE show_date_id = 'a05e0000-0000-4000-8000-000000004004'), '   ') $$,
  '22023', 'run_of_show_bad_columns', 'a blank label is refused');
DO $$
BEGIN
  FOR i IN 1..7 LOOP
    PERFORM public.add_run_of_show_column(
      (SELECT id FROM public.run_of_show_sheets WHERE show_date_id = 'a05e0000-0000-4000-8000-000000004004'),
      'Extra ' || i);
  END LOOP;
END $$;
SELECT throws_ok(
  $$ SELECT public.add_run_of_show_column(
       (SELECT id FROM public.run_of_show_sheets WHERE show_date_id = 'a05e0000-0000-4000-8000-000000004004'), 'Thirteenth') $$,
  '23514', NULL, 'adding a 13th column is refused');

-- move (sheet of 4002: audio, light, video, notes), light hidden
SELECT public.update_run_of_show_column(
  (SELECT id FROM public.run_of_show_sheets WHERE show_date_id = 'a05e0000-0000-4000-8000-000000004002'),
  'light', '{"visible":false}');
SELECT public.move_run_of_show_column(
  (SELECT id FROM public.run_of_show_sheets WHERE show_date_id = 'a05e0000-0000-4000-8000-000000004002'),
  'video', -1);
-- Since 20261216200000 a move writes the whole display order to column_order (built-ins
-- included) and leaves the columns array alone.
SELECT is(
  (SELECT array_agg(k ORDER BY o) FROM public.run_of_show_sheets s,
     jsonb_array_elements_text(s.column_order) WITH ORDINALITY AS t(k, o)
    WHERE s.show_date_id = 'a05e0000-0000-4000-8000-000000004002'),
  ARRAY['time','duration','title','artists','video','light','audio','notes'],
  'move skips a hidden neighbour and swaps with the next visible one');
SELECT public.move_run_of_show_column(
  (SELECT id FROM public.run_of_show_sheets WHERE show_date_id = 'a05e0000-0000-4000-8000-000000004002'),
  'video', -1);
SELECT is(
  (SELECT array_agg(k ORDER BY o) FROM public.run_of_show_sheets s,
     jsonb_array_elements_text(s.column_order) WITH ORDINALITY AS t(k, o)
    WHERE s.show_date_id = 'a05e0000-0000-4000-8000-000000004002'),
  ARRAY['time','duration','title','video','artists','light','audio','notes'],
  'a department column moves past a built-in neighbour');
SELECT throws_ok(
  $$ SELECT public.move_run_of_show_column(
       (SELECT id FROM public.run_of_show_sheets WHERE show_date_id = 'a05e0000-0000-4000-8000-000000004002'), 'nope', 1) $$,
  '22023', 'run_of_show_unknown_column', 'move with an unknown key raises');

-- remove: a row with audio and notes text; the client reads the list, then another
-- editor adds a column and types into it, then the client removes audio.
CREATE TEMP TABLE ros_stale (cols jsonb);
GRANT ALL ON ros_stale TO authenticated;
CREATE TEMP TABLE ros_row2 (id uuid);
GRANT ALL ON ros_row2 TO authenticated;
INSERT INTO ros_row2 SELECT public.insert_run_of_show_row(
  (SELECT id FROM public.run_of_show_sheets WHERE show_date_id = 'a05e0000-0000-4000-8000-000000004002'), null, 'item', 60);
SELECT public.set_run_of_show_cell((SELECT id FROM ros_row2), 'audio', 'A1');
SELECT public.set_run_of_show_cell((SELECT id FROM ros_row2), 'notes', 'N1');
INSERT INTO ros_stale SELECT columns FROM public.run_of_show_sheets
 WHERE show_date_id = 'a05e0000-0000-4000-8000-000000004002';
INSERT INTO ros_col VALUES (2, public.add_run_of_show_column(
  (SELECT id FROM public.run_of_show_sheets WHERE show_date_id = 'a05e0000-0000-4000-8000-000000004002'), 'Props'));
SELECT public.set_run_of_show_cell((SELECT id FROM ros_row2), (SELECT k FROM ros_col WHERE n = 2), 'B1');
SELECT public.remove_run_of_show_column(
  (SELECT id FROM public.run_of_show_sheets WHERE show_date_id = 'a05e0000-0000-4000-8000-000000004002'), 'audio');
SELECT is(
  (SELECT cells FROM public.run_of_show_rows WHERE id = (SELECT id FROM ros_row2)),
  jsonb_build_object('notes', 'N1', (SELECT k FROM ros_col WHERE n = 2), 'B1'),
  'remove strips only the removed key from cells and keeps the other keys');
SELECT ok(
  NOT EXISTS (SELECT 1 FROM ros_stale, jsonb_array_elements(cols) c WHERE c->>'key' = (SELECT k FROM ros_col WHERE n = 2))
  AND (SELECT array_agg(c->>'key' ORDER BY o) FROM public.run_of_show_sheets s,
         jsonb_array_elements(s.columns) WITH ORDINALITY AS t(c, o)
        WHERE s.show_date_id = 'a05e0000-0000-4000-8000-000000004002')
      = ARRAY['light','video','notes', (SELECT k FROM ros_col WHERE n = 2)],
  'removing a column keeps a column added after the client last read the list');
SELECT throws_ok(
  $$ SELECT public.remove_run_of_show_column(
       (SELECT id FROM public.run_of_show_sheets WHERE show_date_id = 'a05e0000-0000-4000-8000-000000004002'), 'audio') $$,
  '22023', 'run_of_show_unknown_column', 'remove with an unknown key raises');
RESET ROLE;

-- Producer without the right (turned off in section 3): 42501 on all three.
SELECT set_config('request.jwt.claims','{"sub":"a05e0000-0000-4000-8000-000000000102","role":"authenticated"}',true);
SET LOCAL ROLE authenticated;
SELECT throws_ok(
  $$ SELECT public.add_run_of_show_column(
       (SELECT id FROM public.run_of_show_sheets WHERE show_date_id = 'a05e0000-0000-4000-8000-000000004002'), 'X') $$,
  '42501', 'run_of_show_forbidden', 'a producer without the right cannot add a column');
SELECT throws_ok(
  $$ SELECT public.move_run_of_show_column(
       (SELECT id FROM public.run_of_show_sheets WHERE show_date_id = 'a05e0000-0000-4000-8000-000000004002'), 'notes', -1) $$,
  '42501', 'run_of_show_forbidden', 'a producer without the right cannot move a column');
SELECT throws_ok(
  $$ SELECT public.remove_run_of_show_column(
       (SELECT id FROM public.run_of_show_sheets WHERE show_date_id = 'a05e0000-0000-4000-8000-000000004002'), 'notes') $$,
  '42501', 'run_of_show_forbidden', 'a producer without the right cannot remove a column');
RESET ROLE;

SELECT * FROM finish();
ROLLBACK;
