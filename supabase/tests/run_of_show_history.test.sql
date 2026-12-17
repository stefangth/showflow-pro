-- Run of show C1: version history, Task 1 (the run_of_show_history migration; plan
-- docs/superpowers/plans/2026-12-16-run-of-show-history.md):
--   * run_of_show_versions, run_of_show_version_editors, run_of_show_version_artists
--   * the session hook (run_of_show_open_session) from the row, row artist and sheet
--     triggers: the snapshot is the sheet before the first edit, also for a plain
--     UPDATE of a title, a row DELETE and a column rename
--   * one session per sheet while edits are less than 10 minutes apart, everyone listed;
--     a later edit ends it (summary filled) and opens a new one
--   * no JWT subject opens nothing
--   * run_of_show_snapshot_diff on hand-made snapshots
--   * run_of_show_write_point ends the session and pauses the hook for the sheet
--   * RLS: only editors read; nobody writes directly
--
-- UUID legend (test-only, rolled back), prefix c1a00000-0000-4000-8000-:
--   users 0000000001NN: 01 admin A, 02 admin B (same org), 03 producer without the
--                       right, 04 booked artist, 05 admin of org 2
--   orgs  00000000200N: 1 the org, 2 the second org
--   shows 00000000300N, dates 0000000040NN: 01, 02, 03 (org 1), 04 (org 2)
--   artist 000000005001, booking 000000006001, sheets 0000000070NN (= date),
--   rows 0000000080NN: 11..13 on S1, 21..22 on S2, 31 on S3
BEGIN;
CREATE EXTENSION IF NOT EXISTS pgtap WITH SCHEMA extensions;
SELECT plan(54);

-- ── Fixtures (triggers off) ─────────────────────────────────────────────────
SET session_replication_role = replica;
INSERT INTO auth.users (id, aud, role, email, email_confirmed_at, raw_app_meta_data, raw_user_meta_data, created_at, updated_at) VALUES
  ('c1a00000-0000-4000-8000-000000000101','authenticated','authenticated','roshist-admin-a@example.com',now(),'{"provider":"email"}','{}',now(),now()),
  ('c1a00000-0000-4000-8000-000000000102','authenticated','authenticated','roshist-admin-b@example.com',now(),'{"provider":"email"}','{}',now(),now()),
  ('c1a00000-0000-4000-8000-000000000103','authenticated','authenticated','roshist-producer@example.com',now(),'{"provider":"email"}','{}',now(),now()),
  ('c1a00000-0000-4000-8000-000000000104','authenticated','authenticated','roshist-artist@example.com',now(),'{"provider":"email"}','{}',now(),now()),
  ('c1a00000-0000-4000-8000-000000000105','authenticated','authenticated','roshist-admin-2@example.com',now(),'{"provider":"email"}','{}',now(),now());

INSERT INTO public.organizations (id, name, slug) VALUES
  ('c1a00000-0000-4000-8000-000000002001','RoS History Org','roshist-org-1'),
  ('c1a00000-0000-4000-8000-000000002002','RoS History Org 2','roshist-org-2');

INSERT INTO public.org_memberships (org_id, user_id, role) VALUES
  ('c1a00000-0000-4000-8000-000000002001','c1a00000-0000-4000-8000-000000000101','admin'),
  ('c1a00000-0000-4000-8000-000000002001','c1a00000-0000-4000-8000-000000000102','admin'),
  ('c1a00000-0000-4000-8000-000000002001','c1a00000-0000-4000-8000-000000000103','producer'),
  ('c1a00000-0000-4000-8000-000000002001','c1a00000-0000-4000-8000-000000000104','artist'),
  ('c1a00000-0000-4000-8000-000000002002','c1a00000-0000-4000-8000-000000000105','admin');

INSERT INTO public.org_entitlements (org_id, feature, enabled) VALUES
  ('c1a00000-0000-4000-8000-000000002001','run_of_show',true),
  ('c1a00000-0000-4000-8000-000000002002','run_of_show',true);
INSERT INTO public.org_capabilities (org_id, capability, enabled) VALUES
  ('c1a00000-0000-4000-8000-000000002001','producer_can_edit_run_of_show',false);

INSERT INTO public.shows (id, org_id, program) VALUES
  ('c1a00000-0000-4000-8000-000000003001','c1a00000-0000-4000-8000-000000002001','RoS History Show'),
  ('c1a00000-0000-4000-8000-000000003002','c1a00000-0000-4000-8000-000000002002','RoS History Show 2');

INSERT INTO public.show_dates (id, show_id, date, venue, status, org_id) VALUES
  ('c1a00000-0000-4000-8000-000000004001','c1a00000-0000-4000-8000-000000003001','2026-03-10','Tempodrom','open','c1a00000-0000-4000-8000-000000002001'),
  ('c1a00000-0000-4000-8000-000000004002','c1a00000-0000-4000-8000-000000003001','2026-03-11','Tempodrom','open','c1a00000-0000-4000-8000-000000002001'),
  ('c1a00000-0000-4000-8000-000000004003','c1a00000-0000-4000-8000-000000003001','2026-03-12','Tempodrom','open','c1a00000-0000-4000-8000-000000002001'),
  ('c1a00000-0000-4000-8000-000000004004','c1a00000-0000-4000-8000-000000003002','2026-03-10','Arena','open','c1a00000-0000-4000-8000-000000002002');

INSERT INTO public.artists (id, name, org_id, user_id) VALUES
  ('c1a00000-0000-4000-8000-000000005001','Booked Artist','c1a00000-0000-4000-8000-000000002001','c1a00000-0000-4000-8000-000000000104');
INSERT INTO public.bookings (id, show_date_id, artist_id, status, is_understudy, org_id) VALUES
  ('c1a00000-0000-4000-8000-000000006001','c1a00000-0000-4000-8000-000000004001','c1a00000-0000-4000-8000-000000005001','confirmed',false,'c1a00000-0000-4000-8000-000000002001');
SET session_replication_role = DEFAULT;

-- Sheets, rows and links as postgres with no JWT subject: the triggers derive org_id,
-- and no version is written.
SELECT set_config('request.jwt.claims', '{}', true);
INSERT INTO public.run_of_show_sheets (id, show_date_id) VALUES
  ('c1a00000-0000-4000-8000-000000007001','c1a00000-0000-4000-8000-000000004001'),
  ('c1a00000-0000-4000-8000-000000007002','c1a00000-0000-4000-8000-000000004002'),
  ('c1a00000-0000-4000-8000-000000007003','c1a00000-0000-4000-8000-000000004003'),
  ('c1a00000-0000-4000-8000-000000007004','c1a00000-0000-4000-8000-000000004004');
INSERT INTO public.run_of_show_rows (id, sheet_id, position, kind, title, duration_seconds, cells) VALUES
  ('c1a00000-0000-4000-8000-000000008011','c1a00000-0000-4000-8000-000000007001',0,'section','Act one',null,'{}'),
  ('c1a00000-0000-4000-8000-000000008012','c1a00000-0000-4000-8000-000000007001',1,'item','Opening',300,'{"audio":"Mic 1"}'),
  ('c1a00000-0000-4000-8000-000000008013','c1a00000-0000-4000-8000-000000007001',2,'item','Finale',60,'{}'),
  ('c1a00000-0000-4000-8000-000000008021','c1a00000-0000-4000-8000-000000007002',0,'item','Keep',60,'{}'),
  ('c1a00000-0000-4000-8000-000000008022','c1a00000-0000-4000-8000-000000007002',1,'item','Gone',60,'{}'),
  ('c1a00000-0000-4000-8000-000000008031','c1a00000-0000-4000-8000-000000007003',0,'item','Only',60,'{}');
INSERT INTO public.run_of_show_row_artists (row_id, artist_id) VALUES
  ('c1a00000-0000-4000-8000-000000008012','c1a00000-0000-4000-8000-000000005001');

-- ── 1. Structure ────────────────────────────────────────────────────────────
SELECT has_table('public', 'run_of_show_versions', 'run_of_show_versions exists');
SELECT has_table('public', 'run_of_show_version_editors', 'run_of_show_version_editors exists');
SELECT has_table('public', 'run_of_show_version_artists', 'run_of_show_version_artists exists');
SELECT is(
  (SELECT count(*)::int FROM public.run_of_show_versions
    WHERE sheet_id IN ('c1a00000-0000-4000-8000-000000007001','c1a00000-0000-4000-8000-000000007002',
                       'c1a00000-0000-4000-8000-000000007003','c1a00000-0000-4000-8000-000000007004')),
  0, 'writes with no JWT subject open no version');
SELECT ok(
  (SELECT bool_and(prosecdef) FROM pg_proc
    WHERE oid IN ('public.run_of_show_snapshot(uuid)'::regprocedure,
                  'public.run_of_show_open_session(uuid)'::regprocedure,
                  'public.run_of_show_write_point(uuid, text, text, text, jsonb)'::regprocedure,
                  'public.run_of_show_is_live(uuid)'::regprocedure)),
  'the history functions are SECURITY DEFINER');
SELECT ok(
  NOT has_function_privilege('authenticated', 'public.run_of_show_snapshot(uuid)', 'execute')
  AND NOT has_function_privilege('anon', 'public.run_of_show_snapshot(uuid)', 'execute')
  AND NOT has_function_privilege('authenticated', 'public.run_of_show_open_session(uuid)', 'execute')
  AND NOT has_function_privilege('anon', 'public.run_of_show_open_session(uuid)', 'execute')
  AND NOT has_function_privilege('authenticated', 'public.run_of_show_write_point(uuid, text, text, text, jsonb)', 'execute')
  AND NOT has_function_privilege('anon', 'public.run_of_show_write_point(uuid, text, text, text, jsonb)', 'execute'),
  'the internal history functions are closed to anon and authenticated');
SELECT ok(
  has_function_privilege('authenticated', 'public.run_of_show_is_live(uuid)', 'execute')
  AND NOT has_function_privilege('anon', 'public.run_of_show_is_live(uuid)', 'execute'),
  'run_of_show_is_live is open to authenticated, closed to anon');
SELECT ok(
  (SELECT provolatile = 'i' FROM pg_proc WHERE oid = 'public.run_of_show_snapshot_diff(jsonb, jsonb)'::regprocedure),
  'run_of_show_snapshot_diff is immutable');
SELECT is(
  (SELECT count(*)::int FROM pg_trigger
    WHERE tgname = 'zz_sample_readonly_guard'
      AND tgrelid IN ('public.run_of_show_versions'::regclass, 'public.run_of_show_version_editors'::regclass,
                      'public.run_of_show_version_artists'::regclass)),
  3, 'the three tables carry zz_sample_readonly_guard');
SELECT is(
  (SELECT count(*)::int FROM pg_policies
    WHERE schemaname = 'public' AND policyname = 'org_isolation' AND permissive = 'RESTRICTIVE'
      AND tablename IN ('run_of_show_versions','run_of_show_version_editors','run_of_show_version_artists')),
  3, 'the three tables carry the RESTRICTIVE org_isolation policy');

-- ── 2. Snapshot builder ─────────────────────────────────────────────────────
SELECT is(
  (SELECT jsonb_agg(r->>'title') FROM jsonb_array_elements(public.run_of_show_snapshot('c1a00000-0000-4000-8000-000000007001')->'rows') r),
  '["Act one","Opening","Finale"]'::jsonb, 'snapshot: rows by position');
SELECT is(
  (SELECT r FROM jsonb_array_elements(public.run_of_show_snapshot('c1a00000-0000-4000-8000-000000007001')->'rows') r
    WHERE r->>'id' = 'c1a00000-0000-4000-8000-000000008012'),
  '{"id":"c1a00000-0000-4000-8000-000000008012","position":1,"kind":"item","title":"Opening","duration_seconds":300,"timed":true,"cells":{"audio":"Mic 1"},"artist_ids":["c1a00000-0000-4000-8000-000000005001"]}'::jsonb,
  'snapshot: a row carries id, position, kind, title, duration, timed, cells and artist ids');
SELECT is(
  (SELECT array_agg(k ORDER BY k) FROM jsonb_object_keys(public.run_of_show_snapshot('c1a00000-0000-4000-8000-000000007001')) k),
  ARRAY['builtin_columns','column_order','columns','rows'], 'snapshot: top-level keys');

-- ── 3. First edit as a plain title UPDATE ───────────────────────────────────
SELECT set_config('request.jwt.claims','{"sub":"c1a00000-0000-4000-8000-000000000101","role":"authenticated"}',true);
SET LOCAL ROLE authenticated;
UPDATE public.run_of_show_rows SET title = 'X' WHERE id = 'c1a00000-0000-4000-8000-000000008012';
SELECT is(
  (SELECT count(*)::int FROM public.run_of_show_versions WHERE sheet_id = 'c1a00000-0000-4000-8000-000000007001'),
  1, 'title edit: one version');
SELECT is(
  (SELECT kind FROM public.run_of_show_versions WHERE sheet_id = 'c1a00000-0000-4000-8000-000000007001'),
  'session', 'title edit: it is a session');
SELECT is(
  (SELECT r->>'title' FROM public.run_of_show_versions v, jsonb_array_elements(v.snapshot->'rows') r
    WHERE v.sheet_id = 'c1a00000-0000-4000-8000-000000007001' AND r->>'id' = 'c1a00000-0000-4000-8000-000000008012'),
  'Opening', 'title edit: the snapshot holds the old title');
SELECT is(
  (SELECT array_agg(e.user_id) FROM public.run_of_show_version_editors e
     JOIN public.run_of_show_versions v ON v.id = e.version_id
    WHERE v.sheet_id = 'c1a00000-0000-4000-8000-000000007001'),
  ARRAY['c1a00000-0000-4000-8000-000000000101'::uuid], 'title edit: editors = {A}');
SELECT is(
  (SELECT created_by FROM public.run_of_show_versions WHERE sheet_id = 'c1a00000-0000-4000-8000-000000007001'),
  'c1a00000-0000-4000-8000-000000000101'::uuid, 'title edit: created_by is A');
SELECT is(
  (SELECT array_agg(a.artist_id) FROM public.run_of_show_version_artists a
     JOIN public.run_of_show_versions v ON v.id = a.version_id
    WHERE v.sheet_id = 'c1a00000-0000-4000-8000-000000007001'),
  ARRAY['c1a00000-0000-4000-8000-000000005001'::uuid], 'title edit: the linked artist is recorded');
SELECT ok(
  (SELECT org_id = 'c1a00000-0000-4000-8000-000000002001' AND NOT ended AND summary IS NULL
     FROM public.run_of_show_versions WHERE sheet_id = 'c1a00000-0000-4000-8000-000000007001'),
  'title edit: org_id derived, open, no summary yet');

-- ── 4. First edit as a row DELETE ───────────────────────────────────────────
DELETE FROM public.run_of_show_rows WHERE id = 'c1a00000-0000-4000-8000-000000008022';
SELECT is(
  (SELECT count(*)::int FROM public.run_of_show_versions WHERE sheet_id = 'c1a00000-0000-4000-8000-000000007002'),
  1, 'row delete: one version');
SELECT is(
  (SELECT jsonb_agg(r->>'title') FROM public.run_of_show_versions v, jsonb_array_elements(v.snapshot->'rows') r
    WHERE v.sheet_id = 'c1a00000-0000-4000-8000-000000007002'),
  '["Keep","Gone"]'::jsonb, 'row delete: the snapshot still holds the deleted row');

-- ── 5. First edit via update_run_of_show_column (rename) ────────────────────
SELECT public.update_run_of_show_column('c1a00000-0000-4000-8000-000000007003', 'audio', '{"label":"Sound"}');
SELECT is(
  (SELECT c->>'label' FROM public.run_of_show_versions v, jsonb_array_elements(v.snapshot->'columns') c
    WHERE v.sheet_id = 'c1a00000-0000-4000-8000-000000007003' AND c->>'key' = 'audio'),
  'Audio', 'column rename: the snapshot holds the old label');
SELECT is(
  (SELECT count(*)::int FROM public.run_of_show_versions WHERE sheet_id = 'c1a00000-0000-4000-8000-000000007003'),
  1, 'column rename: one version');
SELECT public.update_run_of_show_builtin_column('c1a00000-0000-4000-8000-000000007003', 'title', '{"label":"Cue"}');
SELECT is(
  (SELECT count(*)::int FROM public.run_of_show_versions WHERE sheet_id = 'c1a00000-0000-4000-8000-000000007003'),
  1, 'a built-in column rename joins the open session');

-- ── 6. A again, then B: one session, both listed ─────────────────────────────
UPDATE public.run_of_show_rows SET title = 'Y' WHERE id = 'c1a00000-0000-4000-8000-000000008012';
RESET ROLE;
SELECT set_config('request.jwt.claims','{"sub":"c1a00000-0000-4000-8000-000000000102","role":"authenticated"}',true);
SET LOCAL ROLE authenticated;
UPDATE public.run_of_show_rows SET duration_seconds = 90 WHERE id = 'c1a00000-0000-4000-8000-000000008013';
SELECT is(
  (SELECT count(*)::int FROM public.run_of_show_versions WHERE sheet_id = 'c1a00000-0000-4000-8000-000000007001'),
  1, 'two editors within 10 minutes: still one version');
SELECT is(
  (SELECT array_agg(e.user_id ORDER BY e.user_id) FROM public.run_of_show_version_editors e
     JOIN public.run_of_show_versions v ON v.id = e.version_id
    WHERE v.sheet_id = 'c1a00000-0000-4000-8000-000000007001'),
  ARRAY['c1a00000-0000-4000-8000-000000000101'::uuid, 'c1a00000-0000-4000-8000-000000000102'::uuid],
  'two editors within 10 minutes: editors = {A, B}');
SELECT is(
  (SELECT r->>'title' FROM public.run_of_show_versions v, jsonb_array_elements(v.snapshot->'rows') r
    WHERE v.sheet_id = 'c1a00000-0000-4000-8000-000000007001' AND r->>'id' = 'c1a00000-0000-4000-8000-000000008012'),
  'Opening', 'two editors within 10 minutes: the snapshot is still the state before the first edit');
RESET ROLE;

-- ── 7. Eleven minutes later: a new session; the first is ended and summarised ─
UPDATE public.run_of_show_versions SET last_edit_at = now() - interval '11 minutes'
 WHERE sheet_id = 'c1a00000-0000-4000-8000-000000007001';
SELECT set_config('request.jwt.claims','{"sub":"c1a00000-0000-4000-8000-000000000101","role":"authenticated"}',true);
SET LOCAL ROLE authenticated;
UPDATE public.run_of_show_rows SET title = 'Act 1' WHERE id = 'c1a00000-0000-4000-8000-000000008011';
SELECT is(
  (SELECT count(*)::int FROM public.run_of_show_versions WHERE sheet_id = 'c1a00000-0000-4000-8000-000000007001'),
  2, 'an edit 11 minutes later opens a second version');
SELECT ok(
  (SELECT ended FROM public.run_of_show_versions
    WHERE sheet_id = 'c1a00000-0000-4000-8000-000000007001' ORDER BY created_at, id LIMIT 1),
  'the earlier version is ended');
SELECT is(
  (SELECT summary FROM public.run_of_show_versions
    WHERE sheet_id = 'c1a00000-0000-4000-8000-000000007001' ORDER BY created_at, id LIMIT 1),
  '{"titles":1,"lengths":1}'::jsonb, 'the earlier version''s summary counts what it changed');
SELECT is(
  (SELECT r->>'title' FROM public.run_of_show_versions v, jsonb_array_elements(v.snapshot->'rows') r
    WHERE v.sheet_id = 'c1a00000-0000-4000-8000-000000007001' AND NOT v.ended
      AND r->>'id' = 'c1a00000-0000-4000-8000-000000008011'),
  'Act one', 'the new version''s snapshot is the state before its own first edit');
SELECT is(
  (SELECT r->>'title' FROM public.run_of_show_versions v, jsonb_array_elements(v.snapshot->'rows') r
    WHERE v.sheet_id = 'c1a00000-0000-4000-8000-000000007001' AND NOT v.ended
      AND r->>'id' = 'c1a00000-0000-4000-8000-000000008012'),
  'Y', 'the new version''s snapshot holds the earlier session''s edits');
RESET ROLE;

-- ── 8. No JWT subject: nothing ──────────────────────────────────────────────
SELECT set_config('request.jwt.claims', '{}', true);
UPDATE public.run_of_show_rows SET title = 'Service' WHERE id = 'c1a00000-0000-4000-8000-000000008021';
UPDATE public.run_of_show_versions SET last_edit_at = now() - interval '11 minutes'
 WHERE sheet_id = 'c1a00000-0000-4000-8000-000000007001';
UPDATE public.run_of_show_rows SET title = 'Service' WHERE id = 'c1a00000-0000-4000-8000-000000008011';
SELECT is(
  (SELECT count(*)::int FROM public.run_of_show_versions
    WHERE sheet_id IN ('c1a00000-0000-4000-8000-000000007001','c1a00000-0000-4000-8000-000000007002')),
  3, 'an edit with no JWT subject adds no version');

-- ── 9. Diff ─────────────────────────────────────────────────────────────────
SELECT is(
  public.run_of_show_snapshot_diff(
    '{"columns":[{"key":"audio","label":"Audio","width":160,"visible":true},{"key":"light","label":"Light","width":160,"visible":true}],
      "builtin_columns":{},"column_order":[],
      "rows":[
        {"id":"r1","position":0,"kind":"item","title":"A","duration_seconds":60,"timed":true,"cells":{},"artist_ids":[]},
        {"id":"r2","position":1,"kind":"item","title":"B","duration_seconds":60,"timed":true,"cells":{},"artist_ids":[]},
        {"id":"r3","position":2,"kind":"item","title":"C","duration_seconds":60,"timed":true,"cells":{"audio":"a"},"artist_ids":[]},
        {"id":"r4","position":3,"kind":"item","title":"D","duration_seconds":60,"timed":true,"cells":{},"artist_ids":[]}]}',
    '{"columns":[{"key":"audio","label":"Sound","width":160,"visible":true},{"key":"light","label":"Light","width":160,"visible":true}],
      "builtin_columns":{},"column_order":[],
      "rows":[
        {"id":"r2","position":0,"kind":"item","title":"B","duration_seconds":90,"timed":true,"cells":{"audio":"mic"},"artist_ids":[]},
        {"id":"r3","position":1,"kind":"item","title":"C","duration_seconds":60,"timed":true,"cells":{"audio":"b"},"artist_ids":[]},
        {"id":"r1","position":2,"kind":"item","title":"A","duration_seconds":60,"timed":true,"cells":{},"artist_ids":[]},
        {"id":"r5","position":3,"kind":"item","title":"E","duration_seconds":60,"timed":true,"cells":{},"artist_ids":[]}]}'),
  '{"rows_added":1,"rows_removed":1,"rows_moved":1,"lengths":1,"cells":{"audio":2},"columns_renamed":1,"renamed":["Sound"],"moved":["A"]}'::jsonb,
  'diff: added, removed, moved, length, two audio cells and one rename');
SELECT is(
  public.run_of_show_snapshot_diff(public.run_of_show_snapshot('c1a00000-0000-4000-8000-000000007001'),
                                   public.run_of_show_snapshot('c1a00000-0000-4000-8000-000000007001')),
  '{}'::jsonb, 'diff: the same snapshot twice is empty');
SELECT is(
  public.run_of_show_snapshot_diff(
    '{"columns":[{"key":"a","label":"A","width":160,"visible":true}],"builtin_columns":{},"column_order":[],
      "rows":[{"id":"r1","position":0,"kind":"item","title":"A","duration_seconds":60,"timed":true,"cells":{},"artist_ids":[]}]}',
    '{"columns":[{"key":"b","label":"B","width":160,"visible":true}],"builtin_columns":{"title":{"label":"Cue"}},"column_order":[],
      "rows":[{"id":"r1","position":0,"kind":"note","title":"A","duration_seconds":null,"timed":false,"cells":{},"artist_ids":["x"]}]}'),
  '{"kinds":1,"lengths":1,"timed":1,"artists":1,"columns_added":1,"columns_removed":1,"columns_renamed":1,"renamed":["Cue"]}'::jsonb,
  'diff: kind, length, timed, artists, columns added and removed, a built-in rename');
SELECT is(
  (SELECT jsonb_array_length(public.run_of_show_snapshot_diff(
     '{"columns":[],"rows":[{"id":"1","position":0,"title":"a"},{"id":"2","position":1,"title":"b"},{"id":"3","position":2,"title":"c"},{"id":"4","position":3,"title":"d"},{"id":"5","position":4,"title":"e"}]}',
     '{"columns":[],"rows":[{"id":"5","position":0,"title":"e"},{"id":"4","position":1,"title":"d"},{"id":"3","position":2,"title":"c"},{"id":"2","position":3,"title":"b"},{"id":"1","position":4,"title":"a"}]}')->'moved')),
  3, 'diff: moved titles are capped at 3');

-- ── 10. Write point: ends the session, then pauses the hook for the sheet ────
SELECT set_config('request.jwt.claims','{"sub":"c1a00000-0000-4000-8000-000000000101","role":"authenticated"}',true);
SELECT isnt(
  public.run_of_show_write_point('c1a00000-0000-4000-8000-000000007003', 'checkpoint', 'before_copy', null, '{"from":"x"}'),
  NULL, 'write_point returns the new version id');
SELECT is(
  (SELECT summary FROM public.run_of_show_versions
    WHERE sheet_id = 'c1a00000-0000-4000-8000-000000007003' AND kind = 'session'),
  '{"columns_renamed":2,"renamed":["Sound","Cue"]}'::jsonb, 'write_point fills the open session''s summary');
SELECT ok(
  (SELECT ended FROM public.run_of_show_versions
    WHERE sheet_id = 'c1a00000-0000-4000-8000-000000007003' AND kind = 'session'),
  'write_point ends the open session');
SELECT ok(
  (SELECT reason = 'before_copy' AND label IS NULL AND meta = '{"from":"x"}'::jsonb AND NOT ended
     FROM public.run_of_show_versions
    WHERE sheet_id = 'c1a00000-0000-4000-8000-000000007003' AND kind = 'checkpoint'),
  'the checkpoint carries its reason and meta');
SET LOCAL ROLE authenticated;
UPDATE public.run_of_show_rows SET title = 'After' WHERE id = 'c1a00000-0000-4000-8000-000000008031';
RESET ROLE;
SELECT is(
  (SELECT count(*)::int FROM public.run_of_show_versions WHERE sheet_id = 'c1a00000-0000-4000-8000-000000007003'),
  2, 'after a write point the rest of the transaction opens no session for that sheet');
SELECT throws_ok(
  $$ INSERT INTO public.run_of_show_versions (sheet_id, kind, label, snapshot)
     VALUES ('c1a00000-0000-4000-8000-000000007003', 'named', '   ', '{}') $$,
  '23514', NULL, 'a blank name is refused');

-- ── 11. RLS ─────────────────────────────────────────────────────────────────
SET LOCAL ROLE authenticated;
SELECT ok(
  (SELECT count(*) FROM public.run_of_show_versions) >= 4
  AND (SELECT count(*) FROM public.run_of_show_version_editors) >= 4
  AND (SELECT count(*) FROM public.run_of_show_version_artists) >= 1,
  'admin A reads all three tables');
SELECT throws_ok(
  $$ INSERT INTO public.run_of_show_versions (sheet_id, kind, snapshot)
     VALUES ('c1a00000-0000-4000-8000-000000007001', 'session', '{}') $$,
  '42501', NULL, 'A cannot insert a version');
SELECT throws_ok(
  $$ UPDATE public.run_of_show_versions SET ended = true $$,
  '42501', NULL, 'A cannot update a version');
SELECT throws_ok(
  $$ DELETE FROM public.run_of_show_versions $$,
  '42501', NULL, 'A cannot delete a version');
RESET ROLE;

SELECT set_config('request.jwt.claims','{"sub":"c1a00000-0000-4000-8000-000000000103","role":"authenticated"}',true);
SET LOCAL ROLE authenticated;
SELECT is(
  (SELECT count(*)::int FROM public.run_of_show_versions)
  + (SELECT count(*)::int FROM public.run_of_show_version_editors)
  + (SELECT count(*)::int FROM public.run_of_show_version_artists),
  0, 'a producer without the right reads nothing');
RESET ROLE;

SELECT set_config('request.jwt.claims','{"sub":"c1a00000-0000-4000-8000-000000000104","role":"authenticated"}',true);
SET LOCAL ROLE authenticated;
SELECT is(
  (SELECT count(*)::int FROM public.run_of_show_versions)
  + (SELECT count(*)::int FROM public.run_of_show_version_editors)
  + (SELECT count(*)::int FROM public.run_of_show_version_artists),
  0, 'a booked artist reads nothing');
RESET ROLE;

SELECT set_config('request.jwt.claims','{"sub":"c1a00000-0000-4000-8000-000000000105","role":"authenticated"}',true);
SET LOCAL ROLE authenticated;
SELECT is(
  (SELECT count(*)::int FROM public.run_of_show_versions)
  + (SELECT count(*)::int FROM public.run_of_show_version_editors)
  + (SELECT count(*)::int FROM public.run_of_show_version_artists),
  0, 'an admin of another org reads nothing');
RESET ROLE;

SELECT set_config('request.jwt.claims','{"role":"anon"}',true);
SET LOCAL ROLE anon;
SELECT throws_ok(
  $$ SELECT count(*) FROM public.run_of_show_versions $$,
  '42501', NULL, 'anon cannot read versions');
RESET ROLE;

SELECT set_config('request.jwt.claims','{"sub":"c1a00000-0000-4000-8000-000000000101","role":"authenticated"}',true);
SET LOCAL ROLE authenticated;
SELECT throws_ok(
  $$ SELECT public.run_of_show_snapshot_diff('{}', '{}') $$,
  '42501', NULL, 'authenticated cannot call run_of_show_snapshot_diff');
RESET ROLE;

-- ── 12. Live stub ───────────────────────────────────────────────────────────
SELECT is(public.run_of_show_is_live('c1a00000-0000-4000-8000-000000007001'), false, 'run_of_show_is_live is false');

SELECT * FROM finish();
ROLLBACK;
