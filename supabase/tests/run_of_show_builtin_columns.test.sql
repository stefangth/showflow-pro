-- Run of show A1: built-in columns (the run_of_show_builtin_columns migration; plan
-- docs/superpowers/plans/2026-12-16-run-of-show-builtin-columns.md, Task 1):
--   * run_of_show_sheets.builtin_columns ({}) and column_order ([]), their shape checks
--     and the one-visible check (Artists never counts)
--   * run_of_show_columns_valid refuses the four built-in keys as department keys
--   * update_run_of_show_builtin_column: rename (trimmed), reset, width, empty entry removed
--   * move_run_of_show_column over the effective order (built-in and department keys)
--   * remove_run_of_show_column prunes column_order
--   * copy_run_of_show carries builtin_columns, column_order and timed
--   * ensure_run_of_show_sheet and validate_run_of_show_setting with both setting shapes
--   * 42501 for a viewer without the edit right, another org, a booked artist and anon
--
-- UUID legend (test-only, rolled back), prefix a1c00000-0000-4000-8000-:
--   users 0000000001NN: 01 admin A, 02 producer A, 03 booked artist A, 05 producer B
--   orgs  00000000200N: 1 A, 2 B
--   shows 00000000300N: 1 A, 2 B
--   dates 0000000040NN: 01 A (sheet S1, rows; artist 03 booked), 02 A (sheet S2),
--                       03 A (no sheet; the copy target), 04 B (sheet S4),
--                       05 A (sheet S5, one-visible cases), 06..09 A (no sheet; ensure)
--   artist 000000005001, booking 000000006001, sheets 0000000070NN (= date),
--   rows 0000000080NN on S1: 11 section, 12 item (not timed), 13 item
BEGIN;
CREATE EXTENSION IF NOT EXISTS pgtap WITH SCHEMA extensions;
SELECT plan(106);

-- ── Fixtures (triggers off) ─────────────────────────────────────────────────
SET session_replication_role = replica;
INSERT INTO auth.users (id, aud, role, email, email_confirmed_at, raw_app_meta_data, raw_user_meta_data, created_at, updated_at) VALUES
  ('a1c00000-0000-4000-8000-000000000101','authenticated','authenticated','rosbuiltin-admin@example.com',now(),'{"provider":"email"}','{}',now(),now()),
  ('a1c00000-0000-4000-8000-000000000102','authenticated','authenticated','rosbuiltin-producer@example.com',now(),'{"provider":"email"}','{}',now(),now()),
  ('a1c00000-0000-4000-8000-000000000103','authenticated','authenticated','rosbuiltin-artist@example.com',now(),'{"provider":"email"}','{}',now(),now()),
  ('a1c00000-0000-4000-8000-000000000105','authenticated','authenticated','rosbuiltin-producer-b@example.com',now(),'{"provider":"email"}','{}',now(),now());

INSERT INTO public.organizations (id, name, slug) VALUES
  ('a1c00000-0000-4000-8000-000000002001','RoS Builtin Org A','rosbuiltin-org-a'),
  ('a1c00000-0000-4000-8000-000000002002','RoS Builtin Org B','rosbuiltin-org-b');

INSERT INTO public.org_memberships (org_id, user_id, role) VALUES
  ('a1c00000-0000-4000-8000-000000002001','a1c00000-0000-4000-8000-000000000101','admin'),
  ('a1c00000-0000-4000-8000-000000002001','a1c00000-0000-4000-8000-000000000102','producer'),
  ('a1c00000-0000-4000-8000-000000002001','a1c00000-0000-4000-8000-000000000103','artist'),
  ('a1c00000-0000-4000-8000-000000002002','a1c00000-0000-4000-8000-000000000105','producer');

INSERT INTO public.org_entitlements (org_id, feature, enabled) VALUES
  ('a1c00000-0000-4000-8000-000000002001','run_of_show',true),
  ('a1c00000-0000-4000-8000-000000002002','run_of_show',true);

INSERT INTO public.shows (id, org_id, program) VALUES
  ('a1c00000-0000-4000-8000-000000003001','a1c00000-0000-4000-8000-000000002001','RoS Builtin Show'),
  ('a1c00000-0000-4000-8000-000000003002','a1c00000-0000-4000-8000-000000002002','RoS Builtin Show B');

INSERT INTO public.show_dates (id, show_id, date, venue, status, org_id) VALUES
  ('a1c00000-0000-4000-8000-000000004001','a1c00000-0000-4000-8000-000000003001','2026-02-10','Tempodrom','open','a1c00000-0000-4000-8000-000000002001'),
  ('a1c00000-0000-4000-8000-000000004002','a1c00000-0000-4000-8000-000000003001','2026-02-11','Tempodrom','open','a1c00000-0000-4000-8000-000000002001'),
  ('a1c00000-0000-4000-8000-000000004003','a1c00000-0000-4000-8000-000000003001','2026-02-12','Tempodrom','open','a1c00000-0000-4000-8000-000000002001'),
  ('a1c00000-0000-4000-8000-000000004004','a1c00000-0000-4000-8000-000000003002','2026-02-10','Arena','open','a1c00000-0000-4000-8000-000000002002'),
  ('a1c00000-0000-4000-8000-000000004005','a1c00000-0000-4000-8000-000000003001','2026-02-13','Tempodrom','open','a1c00000-0000-4000-8000-000000002001'),
  ('a1c00000-0000-4000-8000-000000004006','a1c00000-0000-4000-8000-000000003001','2026-02-14','Tempodrom','open','a1c00000-0000-4000-8000-000000002001'),
  ('a1c00000-0000-4000-8000-000000004007','a1c00000-0000-4000-8000-000000003001','2026-02-15','Tempodrom','open','a1c00000-0000-4000-8000-000000002001'),
  ('a1c00000-0000-4000-8000-000000004008','a1c00000-0000-4000-8000-000000003001','2026-02-16','Tempodrom','open','a1c00000-0000-4000-8000-000000002001'),
  ('a1c00000-0000-4000-8000-000000004009','a1c00000-0000-4000-8000-000000003001','2026-02-17','Tempodrom','open','a1c00000-0000-4000-8000-000000002001');

INSERT INTO public.artists (id, name, org_id, user_id) VALUES
  ('a1c00000-0000-4000-8000-000000005001','Booked Artist','a1c00000-0000-4000-8000-000000002001','a1c00000-0000-4000-8000-000000000103');
INSERT INTO public.bookings (id, show_date_id, artist_id, status, is_understudy, org_id) VALUES
  ('a1c00000-0000-4000-8000-000000006001','a1c00000-0000-4000-8000-000000004001','a1c00000-0000-4000-8000-000000005001','confirmed',false,'a1c00000-0000-4000-8000-000000002001');
SET session_replication_role = DEFAULT;

-- Sheets and rows as postgres with no JWT subject (the triggers derive org_id).
SELECT set_config('request.jwt.claims', '{}', true);
INSERT INTO public.run_of_show_sheets (id, show_date_id) VALUES
  ('a1c00000-0000-4000-8000-000000007001','a1c00000-0000-4000-8000-000000004001'),
  ('a1c00000-0000-4000-8000-000000007002','a1c00000-0000-4000-8000-000000004002'),
  ('a1c00000-0000-4000-8000-000000007004','a1c00000-0000-4000-8000-000000004004'),
  ('a1c00000-0000-4000-8000-000000007005','a1c00000-0000-4000-8000-000000004005');
INSERT INTO public.run_of_show_rows (id, sheet_id, position, kind, title, duration_seconds, timed, cells) VALUES
  ('a1c00000-0000-4000-8000-000000008011','a1c00000-0000-4000-8000-000000007001',0,'section','Act one',null,true,'{}'),
  ('a1c00000-0000-4000-8000-000000008012','a1c00000-0000-4000-8000-000000007001',1,'item','Opening',300,false,'{"video":"Loop A","audio":"Mic 1"}'),
  ('a1c00000-0000-4000-8000-000000008013','a1c00000-0000-4000-8000-000000007001',2,'item','Finale',60,true,'{}');

-- ── 1. Structure ────────────────────────────────────────────────────────────
SELECT col_not_null('public', 'run_of_show_sheets', 'builtin_columns', 'builtin_columns is NOT NULL');
SELECT col_not_null('public', 'run_of_show_sheets', 'column_order', 'column_order is NOT NULL');
SELECT ok(
  (SELECT builtin_columns = '{}'::jsonb AND column_order = '[]'::jsonb
     FROM public.run_of_show_sheets WHERE id = 'a1c00000-0000-4000-8000-000000007001'),
  'builtin_columns defaults to {} and column_order to []');
SELECT ok(
  NOT has_function_privilege('anon', 'public.update_run_of_show_builtin_column(uuid, text, jsonb)', 'execute')
  AND has_function_privilege('authenticated', 'public.update_run_of_show_builtin_column(uuid, text, jsonb)', 'execute')
  AND has_function_privilege('service_role', 'public.update_run_of_show_builtin_column(uuid, text, jsonb)', 'execute')
  AND NOT has_function_privilege('anon', 'public.move_run_of_show_column(uuid, text, int)', 'execute')
  AND NOT has_function_privilege('anon', 'public.remove_run_of_show_column(uuid, text)', 'execute')
  AND NOT has_function_privilege('anon', 'public.copy_run_of_show(uuid, uuid, boolean)', 'execute')
  AND NOT has_function_privilege('anon', 'public.ensure_run_of_show_sheet(uuid, text)', 'execute'),
  'the new and redefined RPCs are closed to anon and open to authenticated');
SELECT is(
  (SELECT count(*)::int FROM pg_proc
    WHERE oid IN ('public.update_run_of_show_builtin_column(uuid, text, jsonb)'::regprocedure,
                  'public.move_run_of_show_column(uuid, text, int)'::regprocedure,
                  'public.remove_run_of_show_column(uuid, text)'::regprocedure,
                  'public.copy_run_of_show(uuid, uuid, boolean)'::regprocedure,
                  'public.ensure_run_of_show_sheet(uuid, text)'::regprocedure)
      AND NOT prosecdef),
  5, 'the new and redefined RPCs are SECURITY INVOKER');
SELECT ok(
  (SELECT bool_and(provolatile = 'i') FROM pg_proc
    WHERE oid IN ('public.run_of_show_builtin_columns_valid(jsonb)'::regprocedure,
                  'public.run_of_show_column_order_valid(jsonb)'::regprocedure,
                  'public.run_of_show_has_visible_column(jsonb, jsonb)'::regprocedure,
                  'public.run_of_show_columns_valid(jsonb)'::regprocedure)),
  'the four validators are immutable');
SELECT ok(
  NOT EXISTS (
    SELECT 1 FROM public.run_of_show_sheets s, jsonb_array_elements(s.columns) c
     WHERE c->>'key' IN ('time', 'duration', 'title', 'artists')),
  'no stored department column uses a built-in key');

-- ── 2. Builtin shape ────────────────────────────────────────────────────────
SELECT ok(public.run_of_show_builtin_columns_valid('{}'), 'builtin shape: {} is valid');
SELECT ok(public.run_of_show_builtin_columns_valid(
  '{"time":{"width":80},"duration":{"visible":false},"title":{"label":"Cue","width":480},"artists":{}}'),
  'builtin shape: the four keys with widths 80 and 480 are valid');
SELECT ok(NOT public.run_of_show_builtin_columns_valid('[]'), 'builtin shape: an array is refused');
SELECT ok(NOT public.run_of_show_builtin_columns_valid('{"notes":{"label":"N"}}'), 'builtin shape: unknown key is refused');
SELECT ok(NOT public.run_of_show_builtin_columns_valid('{"title":{"color":"red"}}'), 'builtin shape: unknown field is refused');
SELECT ok(NOT public.run_of_show_builtin_columns_valid('{"title":"Cue"}'), 'builtin shape: a non-object entry is refused');
SELECT ok(NOT public.run_of_show_builtin_columns_valid('{"title":{"label":"   "}}'), 'builtin shape: blank label is refused');
SELECT ok(NOT public.run_of_show_builtin_columns_valid(jsonb_build_object('title', jsonb_build_object('label', repeat('x', 101)))),
  'builtin shape: a 101 character label is refused');
SELECT ok(NOT public.run_of_show_builtin_columns_valid('{"title":{"label":5}}'), 'builtin shape: a numeric label is refused');
SELECT ok(NOT public.run_of_show_builtin_columns_valid('{"title":{"width":79}}'), 'builtin shape: width 79 is refused');
SELECT ok(NOT public.run_of_show_builtin_columns_valid('{"title":{"width":481}}'), 'builtin shape: width 481 is refused');
SELECT ok(NOT public.run_of_show_builtin_columns_valid('{"title":{"width":"200"}}'), 'builtin shape: a string width is refused');
SELECT ok(NOT public.run_of_show_builtin_columns_valid('{"title":{"visible":"yes"}}'), 'builtin shape: a non-boolean visible is refused');
SELECT throws_like(
  $$ UPDATE public.run_of_show_sheets SET builtin_columns = '{"title":{"width":79}}'
      WHERE id = 'a1c00000-0000-4000-8000-000000007002' $$,
  '%run_of_show_sheets_builtin_shape%', 'builtin shape: the table constraint refuses a bad value');

SELECT ok(public.run_of_show_column_order_valid('[]'), 'column order: [] is valid');
SELECT ok(public.run_of_show_column_order_valid('["notes","title","ghost"]'), 'column order: distinct strings are valid');
SELECT ok(NOT public.run_of_show_column_order_valid('{}'), 'column order: an object is refused');
SELECT ok(NOT public.run_of_show_column_order_valid('["title","title"]'), 'column order: a duplicate is refused');
SELECT ok(NOT public.run_of_show_column_order_valid('["", "title"]'), 'column order: an empty string is refused');
SELECT ok(NOT public.run_of_show_column_order_valid(to_jsonb(ARRAY[repeat('k', 65)])), 'column order: a 65 character key is refused');
SELECT ok(NOT public.run_of_show_column_order_valid('[1]'), 'column order: a number is refused');
SELECT ok(NOT public.run_of_show_column_order_valid(
  (SELECT jsonb_agg('k' || i) FROM generate_series(1, 17) i)), 'column order: 17 entries are refused');
SELECT throws_like(
  $$ UPDATE public.run_of_show_sheets SET column_order = '["title","title"]'
      WHERE id = 'a1c00000-0000-4000-8000-000000007002' $$,
  '%run_of_show_sheets_column_order_shape%', 'column order: the table constraint refuses a bad value');

-- ── 3. Reserved department keys ─────────────────────────────────────────────
SELECT ok(NOT public.run_of_show_columns_valid('[{"key":"title","label":"Title","width":160,"visible":true}]'),
  'department key "title" is refused by run_of_show_columns_valid');
SELECT ok(NOT public.run_of_show_columns_valid('[{"key":"artists","label":"A","width":160,"visible":true}]'),
  'department key "artists" is refused by run_of_show_columns_valid');
SELECT ok(public.run_of_show_columns_valid('[{"key":"cue","label":"Cue","width":160,"visible":true}]'),
  'an ordinary department key is still valid');
SELECT throws_like(
  $$ UPDATE public.run_of_show_sheets
        SET columns = '[{"key":"duration","label":"D","width":160,"visible":true}]'
      WHERE id = 'a1c00000-0000-4000-8000-000000007002' $$,
  '%run_of_show_sheets_columns_shape%', 'the sheet refuses a department column keyed "duration"');

-- ── 4. update_run_of_show_builtin_column ────────────────────────────────────
SELECT set_config('request.jwt.claims','{"sub":"a1c00000-0000-4000-8000-000000000101","role":"authenticated"}',true);
SET LOCAL ROLE authenticated;
SELECT lives_ok(
  $$ SELECT public.update_run_of_show_builtin_column('a1c00000-0000-4000-8000-000000007001', 'title', '{"label":"  Cue  ","color":"red"}') $$,
  'update builtin: an admin renames Title');
SELECT is(
  (SELECT builtin_columns FROM public.run_of_show_sheets WHERE id = 'a1c00000-0000-4000-8000-000000007001'),
  '{"title":{"label":"Cue"}}'::jsonb, 'update builtin: rename is stored trimmed, unknown patch fields dropped');
SELECT lives_ok(
  $$ SELECT public.update_run_of_show_builtin_column('a1c00000-0000-4000-8000-000000007001', 'title', '{"width":320}') $$,
  'update builtin: an admin resizes Title');
SELECT is(
  (SELECT builtin_columns->'title' FROM public.run_of_show_sheets WHERE id = 'a1c00000-0000-4000-8000-000000007001'),
  '{"label":"Cue","width":320}'::jsonb, 'update builtin: width saved next to the label');
SELECT lives_ok(
  $$ SELECT public.update_run_of_show_builtin_column('a1c00000-0000-4000-8000-000000007001', 'title', '{"label":null}') $$,
  'update builtin: reset to default name');
SELECT is(
  (SELECT builtin_columns->'title' FROM public.run_of_show_sheets WHERE id = 'a1c00000-0000-4000-8000-000000007001'),
  '{"width":320}'::jsonb, 'update builtin: reset with null label removes it');
SELECT lives_ok(
  $$ SELECT public.update_run_of_show_builtin_column('a1c00000-0000-4000-8000-000000007001', 'title', '{"label":"Act","width":null}') $$,
  'update builtin: label set and width reset in one patch');
SELECT lives_ok(
  $$ SELECT public.update_run_of_show_builtin_column('a1c00000-0000-4000-8000-000000007001', 'title', '{"label":"   "}') $$,
  'update builtin: a blank label resets too');
SELECT is(
  (SELECT builtin_columns FROM public.run_of_show_sheets WHERE id = 'a1c00000-0000-4000-8000-000000007001'),
  '{}'::jsonb, 'update builtin: empty entry removed from the map');
SELECT throws_ok(
  $$ SELECT public.update_run_of_show_builtin_column('a1c00000-0000-4000-8000-000000007001', 'audio', '{"label":"X"}') $$,
  '22023', 'run_of_show_unknown_column', 'update builtin: unknown key gives run_of_show_unknown_column');
SELECT throws_ok(
  $$ SELECT public.update_run_of_show_builtin_column('a1c00000-0000-4000-8000-000000007001', null, '{"label":"X"}') $$,
  '22023', 'run_of_show_unknown_column', 'update builtin: a NULL key gives run_of_show_unknown_column');
SELECT throws_like(
  $$ SELECT public.update_run_of_show_builtin_column('a1c00000-0000-4000-8000-000000007001', 'time', '{"width":79}') $$,
  '%run_of_show_sheets_builtin_shape%', 'update builtin: width 79 surfaces the shape constraint');

-- ── 5. One visible ──────────────────────────────────────────────────────────
-- S5: hide every department column and Time and Length; Title is the last one.
SELECT lives_ok(
  $$ SELECT public.update_run_of_show_column('a1c00000-0000-4000-8000-000000007005', k, '{"visible":false}')
       FROM unnest(ARRAY['audio','light','video','notes']) k $$,
  'one visible: every department column hidden');
SELECT lives_ok(
  $$ SELECT public.update_run_of_show_builtin_column('a1c00000-0000-4000-8000-000000007005', k, '{"visible":false}')
       FROM unnest(ARRAY['time','duration']) k $$,
  'one visible: Time and Length hidden');
SELECT throws_like(
  $$ SELECT public.update_run_of_show_builtin_column('a1c00000-0000-4000-8000-000000007005', 'title', '{"visible":false}') $$,
  '%run_of_show_sheets_one_visible%', 'one visible: hiding title with every department column hidden fails');
SELECT lives_ok(
  $$ SELECT public.update_run_of_show_builtin_column('a1c00000-0000-4000-8000-000000007005', 'artists', '{"visible":false}') $$,
  'one visible: hiding artists never counts');
SELECT lives_ok(
  $$ SELECT public.update_run_of_show_column('a1c00000-0000-4000-8000-000000007005', 'notes', '{"visible":true}') $$,
  'one visible: Notes shown again');
SELECT lives_ok(
  $$ SELECT public.update_run_of_show_builtin_column('a1c00000-0000-4000-8000-000000007005', 'title', '{"visible":false}') $$,
  'one visible: Title can be hidden while Notes is visible');
SELECT throws_like(
  $$ SELECT public.update_run_of_show_column('a1c00000-0000-4000-8000-000000007005', 'notes', '{"visible":false}') $$,
  '%run_of_show_sheets_one_visible%', 'one visible: hiding the last department column fails too');
SELECT throws_like(
  $$ SELECT public.remove_run_of_show_column('a1c00000-0000-4000-8000-000000007005', 'notes') $$,
  '%run_of_show_sheets_one_visible%', 'one visible: removing the last visible column fails');
SELECT ok(
  NOT public.run_of_show_has_visible_column('[]',
    '{"time":{"visible":false},"duration":{"visible":false},"title":{"visible":false},"artists":{"visible":true}}'),
  'one visible: a visible Artists alone is not enough');
RESET ROLE;

-- ── 6. move_run_of_show_column ──────────────────────────────────────────────
SELECT set_config('request.jwt.claims','{"sub":"a1c00000-0000-4000-8000-000000000101","role":"authenticated"}',true);
SET LOCAL ROLE authenticated;
SELECT lives_ok(
  $$ SELECT public.move_run_of_show_column('a1c00000-0000-4000-8000-000000007001', 'artists', 1) $$,
  'move: Artists moves right');
SELECT is(
  (SELECT column_order FROM public.run_of_show_sheets WHERE id = 'a1c00000-0000-4000-8000-000000007001'),
  '["time","duration","title","audio","artists","light","video","notes"]'::jsonb,
  'move: built-in key moves past a department column and the full order is written');
SELECT lives_ok(
  $$ SELECT public.update_run_of_show_column('a1c00000-0000-4000-8000-000000007001', 'light', '{"visible":false}') $$,
  'move: Light hidden');
SELECT lives_ok(
  $$ SELECT public.move_run_of_show_column('a1c00000-0000-4000-8000-000000007001', 'artists', 1) $$,
  'move: Artists moves right again');
SELECT is(
  (SELECT column_order FROM public.run_of_show_sheets WHERE id = 'a1c00000-0000-4000-8000-000000007001'),
  '["time","duration","title","audio","video","light","artists","notes"]'::jsonb,
  'move: hidden neighbour skipped (department)');
SELECT lives_ok(
  $$ SELECT public.update_run_of_show_builtin_column('a1c00000-0000-4000-8000-000000007001', 'duration', '{"visible":false}') $$,
  'move: Length hidden');
SELECT lives_ok(
  $$ SELECT public.move_run_of_show_column('a1c00000-0000-4000-8000-000000007001', 'title', -1) $$,
  'move: Title moves left');
SELECT is(
  (SELECT column_order FROM public.run_of_show_sheets WHERE id = 'a1c00000-0000-4000-8000-000000007001'),
  '["title","duration","time","audio","video","light","artists","notes"]'::jsonb,
  'move: hidden neighbour skipped (built-in)');
SELECT lives_ok(
  $$ SELECT public.move_run_of_show_column('a1c00000-0000-4000-8000-000000007001', 'title', -1) $$,
  'move: Title left at the left end');
SELECT lives_ok(
  $$ SELECT public.move_run_of_show_column('a1c00000-0000-4000-8000-000000007001', 'notes', 1) $$,
  'move: Notes right at the right end');
SELECT is(
  (SELECT column_order FROM public.run_of_show_sheets WHERE id = 'a1c00000-0000-4000-8000-000000007001'),
  '["title","duration","time","audio","video","light","artists","notes"]'::jsonb,
  'move: no-op at the ends');
SELECT is(
  (SELECT array_agg(c->>'key' ORDER BY o) FROM public.run_of_show_sheets s,
          jsonb_array_elements(s.columns) WITH ORDINALITY t(c, o)
    WHERE s.id = 'a1c00000-0000-4000-8000-000000007001'),
  ARRAY['audio','light','video','notes'], 'move: the columns array order is left alone');
SELECT throws_ok(
  $$ SELECT public.move_run_of_show_column('a1c00000-0000-4000-8000-000000007001', 'ghost', 1) $$,
  '22023', 'run_of_show_unknown_column', 'move: an unknown key gives run_of_show_unknown_column');
SELECT throws_ok(
  $$ SELECT public.move_run_of_show_column('a1c00000-0000-4000-8000-000000007001', 'title', 2) $$,
  '22023', 'run_of_show_bad_columns', 'move: a bad direction gives run_of_show_bad_columns');
RESET ROLE;

-- Without booking_flow the editor still shows Artists to staff, so a move swaps with it.
INSERT INTO public.org_entitlements (org_id, feature, enabled)
VALUES ('a1c00000-0000-4000-8000-000000002001','booking_flow',false)
ON CONFLICT (org_id, feature) DO UPDATE SET enabled = false;
SELECT set_config('request.jwt.claims','{"sub":"a1c00000-0000-4000-8000-000000000101","role":"authenticated"}',true);
SET LOCAL ROLE authenticated;
SELECT public.move_run_of_show_column('a1c00000-0000-4000-8000-000000007001', 'notes', -1);
SELECT is(
  (SELECT column_order FROM public.run_of_show_sheets WHERE id = 'a1c00000-0000-4000-8000-000000007001'),
  '["title","duration","time","audio","video","light","notes","artists"]'::jsonb,
  'move: without booking_flow Artists still counts as a visible neighbour');
RESET ROLE;
UPDATE public.org_entitlements SET enabled = true
 WHERE org_id = 'a1c00000-0000-4000-8000-000000002001' AND feature = 'booking_flow';

-- S2: stored order with an unknown key and missing keys.
UPDATE public.run_of_show_sheets SET column_order = '["ghost","notes","title","artists"]'
 WHERE id = 'a1c00000-0000-4000-8000-000000007002';
SELECT set_config('request.jwt.claims','{"sub":"a1c00000-0000-4000-8000-000000000101","role":"authenticated"}',true);
SET LOCAL ROLE authenticated;
SELECT lives_ok(
  $$ SELECT public.move_run_of_show_column('a1c00000-0000-4000-8000-000000007002', 'title', 1) $$,
  'move: Title moves right on a sheet with a partial order');
SELECT is(
  (SELECT column_order FROM public.run_of_show_sheets WHERE id = 'a1c00000-0000-4000-8000-000000007002'),
  '["notes","time","duration","artists","title","audio","light","video"]'::jsonb,
  'move: column_order with an unknown key and a missing key still moves correctly');
RESET ROLE;

-- ── 7. remove_run_of_show_column ────────────────────────────────────────────
SELECT set_config('request.jwt.claims','{"sub":"a1c00000-0000-4000-8000-000000000101","role":"authenticated"}',true);
SET LOCAL ROLE authenticated;
SELECT lives_ok(
  $$ SELECT public.remove_run_of_show_column('a1c00000-0000-4000-8000-000000007001', 'video') $$,
  'remove: Video removed');
SELECT is(
  (SELECT column_order FROM public.run_of_show_sheets WHERE id = 'a1c00000-0000-4000-8000-000000007001'),
  '["title","duration","time","audio","light","notes","artists"]'::jsonb,
  'remove prunes the key from column_order');
SELECT is(
  (SELECT cells FROM public.run_of_show_rows WHERE id = 'a1c00000-0000-4000-8000-000000008012'),
  '{"audio":"Mic 1"}'::jsonb, 'remove: the cell key is still stripped');
RESET ROLE;

-- ── 8. copy_run_of_show ─────────────────────────────────────────────────────
SELECT set_config('request.jwt.claims','{"sub":"a1c00000-0000-4000-8000-000000000101","role":"authenticated"}',true);
SET LOCAL ROLE authenticated;
SELECT lives_ok(
  $$ SELECT public.update_run_of_show_builtin_column('a1c00000-0000-4000-8000-000000007001', 'title', '{"label":"Cue","width":300}') $$,
  'copy: Title renamed on the source');
SELECT lives_ok(
  $$ SELECT public.copy_run_of_show('a1c00000-0000-4000-8000-000000004003', 'a1c00000-0000-4000-8000-000000007001') $$,
  'copy: an admin copies S1 onto D3');
SELECT ok(
  (SELECT t.builtin_columns = s.builtin_columns AND t.column_order = s.column_order AND t.columns = s.columns
          AND t.builtin_columns = '{"duration":{"visible":false},"title":{"label":"Cue","width":300}}'::jsonb
     FROM public.run_of_show_sheets t, public.run_of_show_sheets s
    WHERE t.show_date_id = 'a1c00000-0000-4000-8000-000000004003'
      AND s.id = 'a1c00000-0000-4000-8000-000000007001'),
  'copy carries builtin_columns, column_order and timed (sheet fields)');
SELECT is(
  (SELECT array_agg(r.timed ORDER BY r.position) FROM public.run_of_show_rows r
     JOIN public.run_of_show_sheets t ON t.id = r.sheet_id
    WHERE t.show_date_id = 'a1c00000-0000-4000-8000-000000004003'),
  ARRAY[true, false, true], 'copy carries builtin_columns, column_order and timed (rows)');
RESET ROLE;

-- ── 9. ensure_run_of_show_sheet and the setting ─────────────────────────────
INSERT INTO public.app_settings (org_id, key, value) VALUES
  ('a1c00000-0000-4000-8000-000000002001', 'run_of_show_columns',
   '{"columns":[{"key":"cue","label":"Cue","width":160,"visible":true}],"builtin":{"title":{"label":"Act","visible":true},"time":{"visible":false}}}');
SELECT set_config('request.jwt.claims','{"sub":"a1c00000-0000-4000-8000-000000000101","role":"authenticated"}',true);
SET LOCAL ROLE authenticated;
SELECT lives_ok(
  $$ SELECT public.ensure_run_of_show_sheet('a1c00000-0000-4000-8000-000000004006') $$,
  'ensure: object setting creates D6');
SELECT ok(
  (SELECT builtin_columns = '{"title":{"label":"Act","visible":true},"time":{"visible":false}}'::jsonb
          AND columns = '[{"key":"cue","label":"Cue","width":160,"visible":true}]'::jsonb
          AND column_order = '[]'::jsonb
     FROM public.run_of_show_sheets WHERE show_date_id = 'a1c00000-0000-4000-8000-000000004006'),
  'ensure: setting object with builtin seeds builtin_columns');
RESET ROLE;
UPDATE public.app_settings SET value = '[{"key":"cue","label":"Cue","width":160,"visible":true}]'
 WHERE org_id = 'a1c00000-0000-4000-8000-000000002001' AND key = 'run_of_show_columns';
SELECT set_config('request.jwt.claims','{"sub":"a1c00000-0000-4000-8000-000000000101","role":"authenticated"}',true);
SET LOCAL ROLE authenticated;
SELECT lives_ok(
  $$ SELECT public.ensure_run_of_show_sheet('a1c00000-0000-4000-8000-000000004007') $$,
  'ensure: legacy array setting creates D7');
SELECT ok(
  (SELECT builtin_columns = '{}'::jsonb
          AND columns = '[{"key":"cue","label":"Cue","width":160,"visible":true}]'::jsonb
     FROM public.run_of_show_sheets
    WHERE show_date_id = 'a1c00000-0000-4000-8000-000000004007'),
  'ensure: legacy array still works');
RESET ROLE;
-- Values the guard refuses, stored with triggers off: ensure must still fall back to {}.
SET session_replication_role = replica;
UPDATE public.app_settings
   SET value = '{"columns":[{"key":"cue","label":"Cue","width":160,"visible":false}],"builtin":{"time":{"visible":false},"duration":{"visible":false},"title":{"visible":false}}}'
 WHERE org_id = 'a1c00000-0000-4000-8000-000000002001' AND key = 'run_of_show_columns';
SET session_replication_role = DEFAULT;
SELECT set_config('request.jwt.claims','{"sub":"a1c00000-0000-4000-8000-000000000101","role":"authenticated"}',true);
SET LOCAL ROLE authenticated;
SELECT lives_ok(
  $$ SELECT public.ensure_run_of_show_sheet('a1c00000-0000-4000-8000-000000004008') $$,
  'ensure: all hidden pair setting creates D8');
SELECT ok(
  (SELECT builtin_columns = '{}'::jsonb
          AND columns = '[{"key":"cue","label":"Cue","width":160,"visible":false}]'::jsonb
     FROM public.run_of_show_sheets
    WHERE show_date_id = 'a1c00000-0000-4000-8000-000000004008'),
  'ensure: bad builtin gives {} (nothing visible with the columns)');
RESET ROLE;
SET session_replication_role = replica;
UPDATE public.app_settings
   SET value = '{"builtin":{"notes":{"label":"N"}}}'
 WHERE org_id = 'a1c00000-0000-4000-8000-000000002001' AND key = 'run_of_show_columns';
SET session_replication_role = DEFAULT;
SELECT set_config('request.jwt.claims','{"sub":"a1c00000-0000-4000-8000-000000000101","role":"authenticated"}',true);
SET LOCAL ROLE authenticated;
SELECT lives_ok(
  $$ SELECT public.ensure_run_of_show_sheet('a1c00000-0000-4000-8000-000000004009') $$,
  'ensure: unknown built-in key setting creates D9');
SELECT ok(
  (SELECT builtin_columns = '{}'::jsonb AND jsonb_array_length(columns) = 4
     FROM public.run_of_show_sheets
    WHERE show_date_id = 'a1c00000-0000-4000-8000-000000004009'),
  'ensure: bad builtin gives {} (unknown key) and missing columns use the defaults');
RESET ROLE;
DELETE FROM public.app_settings WHERE org_id = 'a1c00000-0000-4000-8000-000000002001' AND key = 'run_of_show_columns';

-- ── 10. Setting guard ───────────────────────────────────────────────────────
CREATE TEMP TABLE rosb_guard_cases (value text, good boolean, label text);
INSERT INTO rosb_guard_cases VALUES
  ('{"columns":[{"key":"cue","label":"Cue","width":160,"visible":true}],"builtin":{"title":{"label":"Act"}}}', true, 'an object with both keys'),
  ('{"columns":[],"builtin":{}}', true, 'an object with no department columns'),
  ('{"columns":[{"key":"cue","label":"Cue","width":160,"visible":false}],"builtin":{"time":{"visible":false},"duration":{"visible":false},"title":{"visible":true},"artists":{"visible":false}}}', true, 'only Title visible'),
  ('[{"key":"cue","label":"Cue","width":160,"visible":true}]', true, 'the legacy array'),
  ('{"columns":[],"builtin":{"title":{"width":200}}}', false, 'an object with width in builtin'),
  ('{"columns":[],"builtin":{},"extra":1}', false, 'an unknown top key'),
  ('{"columns":[{"key":"cue","label":"Cue","width":160,"visible":false}],"builtin":{"time":{"visible":false},"duration":{"visible":false},"title":{"visible":false}}}', false, 'an all hidden pair'),
  ('{"columns":[],"builtin":{"notes":{"label":"N"}}}', false, 'an unknown built-in key'),
  ('{"columns":[{"key":"title","label":"T","width":160,"visible":true}],"builtin":{}}', false, 'a department column keyed title'),
  ('{"columns":[{"key":"cue","label":"  ","width":160,"visible":true}],"builtin":{}}', false, 'a blank department label'),
  ('{"columns":"x","builtin":{}}', false, 'columns not an array');

SELECT CASE WHEN c.good
  THEN lives_ok(
    format($q$ INSERT INTO public.app_settings (org_id, key, value)
               VALUES ('a1c00000-0000-4000-8000-000000002002', 'run_of_show_columns', %L::jsonb)
               ON CONFLICT (org_id, key) DO UPDATE SET value = excluded.value $q$, c.value),
    format('setting guard: accepts %s', c.label))
  ELSE throws_ok(
    format($q$ INSERT INTO public.app_settings (org_id, key, value)
               VALUES ('a1c00000-0000-4000-8000-000000002002', 'run_of_show_columns', %L::jsonb)
               ON CONFLICT (org_id, key) DO UPDATE SET value = excluded.value $q$, c.value),
    '22023', 'run_of_show_setting_invalid',
    format('setting guard: refuses %s', c.label))
  END
FROM rosb_guard_cases c;
DELETE FROM public.app_settings WHERE org_id = 'a1c00000-0000-4000-8000-000000002002';

-- ── 11. Access ──────────────────────────────────────────────────────────────
-- A producer without Edit run of show (the viewer without the edit right).
SET session_replication_role = replica;
INSERT INTO public.org_capabilities (org_id, capability, enabled)
VALUES ('a1c00000-0000-4000-8000-000000002001','producer_can_edit_run_of_show',false);
SET session_replication_role = DEFAULT;
SELECT set_config('request.jwt.claims','{"sub":"a1c00000-0000-4000-8000-000000000102","role":"authenticated"}',true);
SET LOCAL ROLE authenticated;
SELECT throws_ok(
  $$ SELECT public.update_run_of_show_builtin_column('a1c00000-0000-4000-8000-000000007001', 'title', '{"label":"X"}') $$,
  '42501', 'run_of_show_forbidden', 'a producer without Edit run of show gets 42501 on update');
SELECT throws_ok(
  $$ SELECT public.move_run_of_show_column('a1c00000-0000-4000-8000-000000007001', 'title', 1) $$,
  '42501', 'run_of_show_forbidden', 'a producer without Edit run of show gets 42501 on move');
RESET ROLE;

SELECT set_config('request.jwt.claims','{"sub":"a1c00000-0000-4000-8000-000000000105","role":"authenticated"}',true);
SET LOCAL ROLE authenticated;
SELECT throws_ok(
  $$ SELECT public.update_run_of_show_builtin_column('a1c00000-0000-4000-8000-000000007001', 'title', '{"label":"X"}') $$,
  '42501', 'run_of_show_forbidden', 'a producer of another org gets 42501 on update');
SELECT throws_ok(
  $$ SELECT public.move_run_of_show_column('a1c00000-0000-4000-8000-000000007001', 'title', 1) $$,
  '42501', 'run_of_show_forbidden', 'a producer of another org gets 42501 on move');
RESET ROLE;

SELECT set_config('request.jwt.claims','{"sub":"a1c00000-0000-4000-8000-000000000103","role":"authenticated"}',true);
SET LOCAL ROLE authenticated;
SELECT throws_ok(
  $$ SELECT public.update_run_of_show_builtin_column('a1c00000-0000-4000-8000-000000007001', 'title', '{"label":"X"}') $$,
  '42501', 'run_of_show_forbidden', 'artist (booked) cannot call update_run_of_show_builtin_column');
RESET ROLE;

SELECT set_config('request.jwt.claims','{"role":"anon"}',true);
SET LOCAL ROLE anon;
SELECT throws_ok(
  $$ SELECT public.update_run_of_show_builtin_column('a1c00000-0000-4000-8000-000000007001', 'title', '{"label":"X"}') $$,
  '42501', NULL, 'anon cannot call update_run_of_show_builtin_column');
RESET ROLE;

SELECT is(
  (SELECT builtin_columns->'title' FROM public.run_of_show_sheets WHERE id = 'a1c00000-0000-4000-8000-000000007001'),
  '{"label":"Cue","width":300}'::jsonb, 'nothing the refused callers sent was stored');

-- Tripwire for the lanes that each redefine copy_run_of_show (A1 here, B1 live show):
-- a new sheet column must be carried (or deliberately left out) by copy_run_of_show.
-- If this fails, update copy_run_of_show first, then add the column to this list.
-- copied_from_template_id (C2) is deliberately not carried: trg_run_of_show_sheet_provenance
-- clears it when copy_run_of_show sets copied_from_sheet_id.
SELECT columns_are('public', 'run_of_show_sheets', ARRAY[
  'builtin_columns', 'column_order', 'columns', 'copied_from_sheet_id', 'copied_from_template_id', 'created_at',
  'created_by', 'id', 'live_notes_column', 'org_id', 'show_date_id', 'updated_at'],
  'run_of_show_sheets columns are the ones copy_run_of_show was written for');

SELECT * FROM finish();
ROLLBACK;
