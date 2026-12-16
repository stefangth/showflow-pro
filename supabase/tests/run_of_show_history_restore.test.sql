-- Run of show C1: version history, Task 2 (the run_of_show_history migration; plan
-- docs/superpowers/plans/2026-12-16-run-of-show-history.md):
--   * save_run_of_show_version: trimmed label, 1 to 80 characters, ends the open session
--   * list_run_of_show_versions: newest first, computed summary and has_after
--   * get_run_of_show_version_state: a session's "after" is its successor's snapshot
--   * restore_run_of_show_version: brings everything back with the snapshot's row ids,
--     writes a before_restore checkpoint, opens no session, refuses the current state
--     and a live sheet
--   * copy_run_of_show and clear_run_of_show write one checkpoint and no session
--   * an artist removed by a bulk delete is dropped from the state and from restore
--   * only editors of the sheet's org may call the four RPCs
--
-- UUID legend (test-only, rolled back), prefix c1b00000-0000-4000-8000-:
--   users 0000000001NN: 01 admin A, 03 producer without the right, 04 booked artist,
--                       05 admin of org 2
--   orgs  00000000200N: 1 the org, 2 the second org
--   shows 00000000300N, dates 0000000040NN: 01, 02, 03, 05, 06, 07 (org 1), 04 (org 2)
--   artists 00000000500N: 1 booked, 2 removed by a bulk delete, 3 another
--   sheets 0000000070NN (= date), rows 0000000080NN (first digit = sheet)
BEGIN;
CREATE EXTENSION IF NOT EXISTS pgtap WITH SCHEMA extensions;
SELECT plan(83);

-- ── Fixtures (triggers off) ─────────────────────────────────────────────────
SET session_replication_role = replica;
INSERT INTO auth.users (id, aud, role, email, email_confirmed_at, raw_app_meta_data, raw_user_meta_data, created_at, updated_at) VALUES
  ('c1b00000-0000-4000-8000-000000000101','authenticated','authenticated','rosrest-admin-a@example.com',now(),'{"provider":"email"}','{}',now(),now()),
  ('c1b00000-0000-4000-8000-000000000103','authenticated','authenticated','rosrest-producer@example.com',now(),'{"provider":"email"}','{}',now(),now()),
  ('c1b00000-0000-4000-8000-000000000104','authenticated','authenticated','rosrest-artist@example.com',now(),'{"provider":"email"}','{}',now(),now()),
  ('c1b00000-0000-4000-8000-000000000105','authenticated','authenticated','rosrest-admin-2@example.com',now(),'{"provider":"email"}','{}',now(),now());

INSERT INTO public.profiles (user_id, display_name)
SELECT 'c1b00000-0000-4000-8000-000000000101', 'Ada Admin'
WHERE NOT EXISTS (SELECT 1 FROM public.profiles WHERE user_id = 'c1b00000-0000-4000-8000-000000000101');
UPDATE public.profiles SET display_name = 'Ada Admin' WHERE user_id = 'c1b00000-0000-4000-8000-000000000101';

INSERT INTO public.organizations (id, name, slug) VALUES
  ('c1b00000-0000-4000-8000-000000002001','RoS Restore Org','rosrest-org-1'),
  ('c1b00000-0000-4000-8000-000000002002','RoS Restore Org 2','rosrest-org-2');

INSERT INTO public.org_memberships (org_id, user_id, role) VALUES
  ('c1b00000-0000-4000-8000-000000002001','c1b00000-0000-4000-8000-000000000101','admin'),
  ('c1b00000-0000-4000-8000-000000002001','c1b00000-0000-4000-8000-000000000103','producer'),
  ('c1b00000-0000-4000-8000-000000002001','c1b00000-0000-4000-8000-000000000104','artist'),
  ('c1b00000-0000-4000-8000-000000002002','c1b00000-0000-4000-8000-000000000105','admin');

INSERT INTO public.org_entitlements (org_id, feature, enabled) VALUES
  ('c1b00000-0000-4000-8000-000000002001','run_of_show',true),
  ('c1b00000-0000-4000-8000-000000002002','run_of_show',true);
INSERT INTO public.org_capabilities (org_id, capability, enabled) VALUES
  ('c1b00000-0000-4000-8000-000000002001','producer_can_edit_run_of_show',false);

INSERT INTO public.shows (id, org_id, program) VALUES
  ('c1b00000-0000-4000-8000-000000003001','c1b00000-0000-4000-8000-000000002001','RoS Restore Show'),
  ('c1b00000-0000-4000-8000-000000003002','c1b00000-0000-4000-8000-000000002002','RoS Restore Show 2');

INSERT INTO public.show_dates (id, show_id, date, venue, status, org_id) VALUES
  ('c1b00000-0000-4000-8000-000000004001','c1b00000-0000-4000-8000-000000003001','2026-03-10','Tempodrom','open','c1b00000-0000-4000-8000-000000002001'),
  ('c1b00000-0000-4000-8000-000000004002','c1b00000-0000-4000-8000-000000003001','2026-03-11','Tempodrom','open','c1b00000-0000-4000-8000-000000002001'),
  ('c1b00000-0000-4000-8000-000000004003','c1b00000-0000-4000-8000-000000003001','2026-03-12','Tempodrom','open','c1b00000-0000-4000-8000-000000002001'),
  ('c1b00000-0000-4000-8000-000000004004','c1b00000-0000-4000-8000-000000003002','2026-03-10','Arena','open','c1b00000-0000-4000-8000-000000002002'),
  ('c1b00000-0000-4000-8000-000000004005','c1b00000-0000-4000-8000-000000003001','2026-03-13','Tempodrom','open','c1b00000-0000-4000-8000-000000002001'),
  ('c1b00000-0000-4000-8000-000000004006','c1b00000-0000-4000-8000-000000003001','2026-03-14','Tempodrom','open','c1b00000-0000-4000-8000-000000002001'),
  ('c1b00000-0000-4000-8000-000000004007','c1b00000-0000-4000-8000-000000003001','2026-03-15','Tempodrom','open','c1b00000-0000-4000-8000-000000002001');

INSERT INTO public.artists (id, name, org_id, user_id) VALUES
  ('c1b00000-0000-4000-8000-000000005001','Booked Artist','c1b00000-0000-4000-8000-000000002001','c1b00000-0000-4000-8000-000000000104'),
  ('c1b00000-0000-4000-8000-000000005002','Removed Artist','c1b00000-0000-4000-8000-000000002001',null),
  ('c1b00000-0000-4000-8000-000000005003','Another Artist','c1b00000-0000-4000-8000-000000002001',null);
INSERT INTO public.bookings (id, show_date_id, artist_id, status, is_understudy, org_id) VALUES
  ('c1b00000-0000-4000-8000-000000006001','c1b00000-0000-4000-8000-000000004001','c1b00000-0000-4000-8000-000000005001','confirmed',false,'c1b00000-0000-4000-8000-000000002001');
SET session_replication_role = DEFAULT;

-- Sheets, rows and links with no JWT subject: no version is written.
SELECT set_config('request.jwt.claims', '{}', true);
INSERT INTO public.run_of_show_sheets (id, show_date_id) VALUES
  ('c1b00000-0000-4000-8000-000000007001','c1b00000-0000-4000-8000-000000004001'),
  ('c1b00000-0000-4000-8000-000000007002','c1b00000-0000-4000-8000-000000004002'),
  ('c1b00000-0000-4000-8000-000000007003','c1b00000-0000-4000-8000-000000004003'),
  ('c1b00000-0000-4000-8000-000000007004','c1b00000-0000-4000-8000-000000004004'),
  ('c1b00000-0000-4000-8000-000000007005','c1b00000-0000-4000-8000-000000004005'),
  ('c1b00000-0000-4000-8000-000000007006','c1b00000-0000-4000-8000-000000004006'),
  ('c1b00000-0000-4000-8000-000000007007','c1b00000-0000-4000-8000-000000004007');
INSERT INTO public.run_of_show_rows (id, sheet_id, position, kind, title, duration_seconds, cells) VALUES
  ('c1b00000-0000-4000-8000-000000008011','c1b00000-0000-4000-8000-000000007001',0,'section','Act one',null,'{}'),
  ('c1b00000-0000-4000-8000-000000008012','c1b00000-0000-4000-8000-000000007001',1,'item','Opening',300,'{"audio":"Mic 1"}'),
  ('c1b00000-0000-4000-8000-000000008013','c1b00000-0000-4000-8000-000000007001',2,'item','Finale',60,'{}'),
  ('c1b00000-0000-4000-8000-000000008021','c1b00000-0000-4000-8000-000000007002',0,'item','Source one',60,'{}'),
  ('c1b00000-0000-4000-8000-000000008031','c1b00000-0000-4000-8000-000000007003',0,'item','Target old',60,'{}'),
  ('c1b00000-0000-4000-8000-000000008041','c1b00000-0000-4000-8000-000000007004',0,'item','Other org',60,'{}'),
  ('c1b00000-0000-4000-8000-000000008051','c1b00000-0000-4000-8000-000000007005',0,'item','To clear',60,'{}'),
  ('c1b00000-0000-4000-8000-000000008071','c1b00000-0000-4000-8000-000000007007',0,'item','Duo',60,'{}');
INSERT INTO public.run_of_show_row_artists (row_id, artist_id) VALUES
  ('c1b00000-0000-4000-8000-000000008012','c1b00000-0000-4000-8000-000000005001'),
  ('c1b00000-0000-4000-8000-000000008071','c1b00000-0000-4000-8000-000000005001'),
  ('c1b00000-0000-4000-8000-000000008071','c1b00000-0000-4000-8000-000000005002');

-- ids of the entries this file creates, by name
CREATE TEMP TABLE ids (name text primary key, id uuid, snap jsonb) ON COMMIT DROP;
GRANT ALL ON ids TO authenticated;

-- ── 1. Structure ────────────────────────────────────────────────────────────
SELECT ok(
  (SELECT bool_and(prosecdef) FROM pg_proc
    WHERE oid IN ('public.save_run_of_show_version(uuid, text)'::regprocedure,
                  'public.list_run_of_show_versions(uuid)'::regprocedure,
                  'public.get_run_of_show_version_state(uuid)'::regprocedure,
                  'public.restore_run_of_show_version(uuid)'::regprocedure)),
  'the four history RPCs are SECURITY DEFINER');
SELECT ok(
  has_function_privilege('authenticated', 'public.save_run_of_show_version(uuid, text)', 'execute')
  AND has_function_privilege('authenticated', 'public.list_run_of_show_versions(uuid)', 'execute')
  AND has_function_privilege('authenticated', 'public.get_run_of_show_version_state(uuid)', 'execute')
  AND has_function_privilege('authenticated', 'public.restore_run_of_show_version(uuid)', 'execute')
  AND NOT has_function_privilege('anon', 'public.save_run_of_show_version(uuid, text)', 'execute')
  AND NOT has_function_privilege('anon', 'public.list_run_of_show_versions(uuid)', 'execute')
  AND NOT has_function_privilege('anon', 'public.get_run_of_show_version_state(uuid)', 'execute')
  AND NOT has_function_privilege('anon', 'public.restore_run_of_show_version(uuid)', 'execute'),
  'the four RPCs are open to authenticated, closed to anon');

-- ── 2. Session S1, then a named version N ───────────────────────────────────
SELECT set_config('request.jwt.claims','{"sub":"c1b00000-0000-4000-8000-000000000101","role":"authenticated"}',true);
SET LOCAL ROLE authenticated;
UPDATE public.run_of_show_rows SET title = 'Act 1' WHERE id = 'c1b00000-0000-4000-8000-000000008011';
INSERT INTO ids SELECT 'S1', id, snapshot FROM public.run_of_show_versions
 WHERE sheet_id = 'c1b00000-0000-4000-8000-000000007001' AND kind = 'session';
INSERT INTO ids VALUES ('N', public.save_run_of_show_version('c1b00000-0000-4000-8000-000000007001', '  Final for dress  '), null);
RESET ROLE;
UPDATE ids SET snap = v.snapshot FROM public.run_of_show_versions v WHERE ids.name = 'N' AND v.id = ids.id;

SELECT ok(
  (SELECT kind = 'named' AND label = 'Final for dress' AND created_by = 'c1b00000-0000-4000-8000-000000000101'
     FROM public.run_of_show_versions WHERE id = (SELECT id FROM ids WHERE name = 'N')),
  'save: a named version with the trimmed label');
SELECT is(
  (SELECT snap FROM ids WHERE name = 'N'),
  public.run_of_show_snapshot('c1b00000-0000-4000-8000-000000007001'),
  'save: the named version holds the sheet as it is now');
SELECT ok(
  (SELECT ended AND summary = '{"titles":1}'::jsonb FROM public.run_of_show_versions
    WHERE id = (SELECT id FROM ids WHERE name = 'S1')),
  'save: ends the open session and fills its summary');

SET LOCAL ROLE authenticated;
SELECT throws_ok(
  $$ SELECT public.save_run_of_show_version('c1b00000-0000-4000-8000-000000007001', '   ') $$,
  '22023', 'run_of_show_version_label', 'save: a blank label is refused');
SELECT throws_ok(
  $$ SELECT public.save_run_of_show_version('c1b00000-0000-4000-8000-000000007001', repeat('x', 81)) $$,
  '22023', 'run_of_show_version_label', 'save: 81 characters are refused');
SELECT throws_ok(
  $$ SELECT public.save_run_of_show_version('c1b00000-0000-4000-8000-000000007001', null) $$,
  '22023', 'run_of_show_version_label', 'save: a null label is refused');
SELECT lives_ok(
  $$ SELECT public.save_run_of_show_version('c1b00000-0000-4000-8000-000000007006', repeat('y', 80)) $$,
  'save: 80 characters are accepted');
RESET ROLE;

-- ── 3. Session S2 (newest) ───────────────────────────────────────────────────
-- A new transaction would start unpaused; the switch is transaction-local.
SELECT set_config('showflow.ros_history_paused', '', true);
SET LOCAL ROLE authenticated;
UPDATE public.run_of_show_rows SET title = 'Last' WHERE id = 'c1b00000-0000-4000-8000-000000008013';
RESET ROLE;
INSERT INTO ids SELECT 'S2', id, snapshot FROM public.run_of_show_versions
 WHERE sheet_id = 'c1b00000-0000-4000-8000-000000007001' AND kind = 'session' AND NOT ended;

-- ── 4. List ─────────────────────────────────────────────────────────────────
SET LOCAL ROLE authenticated;
SELECT is(
  (SELECT array_agg(l.id ORDER BY ord)
     FROM public.list_run_of_show_versions('c1b00000-0000-4000-8000-000000007001') WITH ORDINALITY l(id, kind, label, reason, meta, summary, created_at, last_edit_at, created_by_name, editor_names, has_after, ord)),
  ARRAY[(SELECT id FROM ids WHERE name = 'S2'), (SELECT id FROM ids WHERE name = 'N'), (SELECT id FROM ids WHERE name = 'S1')],
  'list: newest first');
SELECT is(
  (SELECT array_agg(l.has_after ORDER BY ord)
     FROM public.list_run_of_show_versions('c1b00000-0000-4000-8000-000000007001') WITH ORDINALITY l(id, kind, label, reason, meta, summary, created_at, last_edit_at, created_by_name, editor_names, has_after, ord)),
  ARRAY[false, true, true],
  'list: the newest session has nothing after it, the older entries do');
SELECT is(
  (SELECT summary FROM public.list_run_of_show_versions('c1b00000-0000-4000-8000-000000007001')
    WHERE id = (SELECT id FROM ids WHERE name = 'S2')),
  '{"titles":1}'::jsonb, 'list: the newest session''s summary is computed against the sheet');
SELECT is(
  (SELECT summary FROM public.run_of_show_versions WHERE id = (SELECT id FROM ids WHERE name = 'S2')),
  NULL::jsonb, 'list: the computed summary is not stored');
SELECT ok(
  (SELECT created_by_name = 'Ada Admin' AND editor_names = ARRAY['Ada Admin'] AND kind = 'session'
          AND last_edit_at IS NOT NULL
     FROM public.list_run_of_show_versions('c1b00000-0000-4000-8000-000000007001')
    WHERE id = (SELECT id FROM ids WHERE name = 'S1')),
  'list: names come from the profile');
SELECT ok(
  (SELECT label = 'Final for dress' AND kind = 'named' AND summary IS NULL
     FROM public.list_run_of_show_versions('c1b00000-0000-4000-8000-000000007001')
    WHERE id = (SELECT id FROM ids WHERE name = 'N')),
  'list: the named version carries its label');
RESET ROLE;

-- ── 5. Version state ─────────────────────────────────────────────────────────
SET LOCAL ROLE authenticated;
SELECT is(
  public.get_run_of_show_version_state((SELECT id FROM ids WHERE name = 'S1'))->'snapshot',
  (SELECT snap FROM ids WHERE name = 'N'),
  'state: a session''s state is its successor''s snapshot');
SELECT is(
  public.get_run_of_show_version_state((SELECT id FROM ids WHERE name = 'N'))->'snapshot',
  (SELECT snap FROM ids WHERE name = 'N'),
  'state: a named version''s state is its own snapshot');
SELECT is(
  public.get_run_of_show_version_state((SELECT id FROM ids WHERE name = 'S2')),
  NULL::jsonb, 'state: the newest session has none');
SELECT is(
  public.get_run_of_show_version_state((SELECT id FROM ids WHERE name = 'N'))->'artist_names',
  '[{"id":"c1b00000-0000-4000-8000-000000005001","name":"Booked Artist"}]'::jsonb,
  'state: artist names for the linked artists');
RESET ROLE;

-- ── 6. Refusals: current state, live ────────────────────────────────────────
SET LOCAL ROLE authenticated;
SELECT throws_ok(
  format('SELECT public.restore_run_of_show_version(%L)', (SELECT id FROM ids WHERE name = 'S2')),
  'P0001', 'run_of_show_version_is_current', 'restore: the newest session is refused');
RESET ROLE;
CREATE OR REPLACE FUNCTION public.run_of_show_is_live(p_sheet uuid) RETURNS boolean
  LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public, pg_temp AS $$ SELECT true $$;
SET LOCAL ROLE authenticated;
SELECT throws_ok(
  format('SELECT public.restore_run_of_show_version(%L)', (SELECT id FROM ids WHERE name = 'S1')),
  'P0001', 'run_of_show_live', 'restore: refused while the sheet is live');
RESET ROLE;
CREATE OR REPLACE FUNCTION public.run_of_show_is_live(p_sheet uuid) RETURNS boolean
  LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public, pg_temp AS $$ SELECT false $$;

-- ── 7. Restore S1 after many changes (all inside S2) ─────────────────────────
SET LOCAL ROLE authenticated;
UPDATE public.run_of_show_rows SET title = 'Changed', duration_seconds = 999, timed = false,
       cells = '{"audio":"Changed"}' WHERE id = 'c1b00000-0000-4000-8000-000000008012';
SELECT public.update_run_of_show_column('c1b00000-0000-4000-8000-000000007001', 'audio', '{"label":"Sound"}');
SELECT public.move_run_of_show_column('c1b00000-0000-4000-8000-000000007001', 'audio', 1);
DELETE FROM public.run_of_show_row_artists WHERE row_id = 'c1b00000-0000-4000-8000-000000008012';
INSERT INTO public.run_of_show_row_artists (row_id, artist_id)
VALUES ('c1b00000-0000-4000-8000-000000008013', 'c1b00000-0000-4000-8000-000000005003');
DELETE FROM public.run_of_show_rows WHERE id = 'c1b00000-0000-4000-8000-000000008011';
INSERT INTO public.run_of_show_rows (sheet_id, position, kind, title, duration_seconds)
VALUES ('c1b00000-0000-4000-8000-000000007001', 5, 'item', 'New row', 30);
RESET ROLE;
INSERT INTO ids VALUES ('pre', null, public.run_of_show_snapshot('c1b00000-0000-4000-8000-000000007001'));
SELECT isnt((SELECT snap FROM ids WHERE name = 'pre'), (SELECT snap FROM ids WHERE name = 'N'),
  'restore setup: the sheet differs from the target');

SET LOCAL ROLE authenticated;
SELECT lives_ok(
  format('SELECT public.restore_run_of_show_version(%L)', (SELECT id FROM ids WHERE name = 'S1')),
  'restore S1 runs');
RESET ROLE;
SELECT is(public.run_of_show_snapshot('c1b00000-0000-4000-8000-000000007001'), (SELECT snap FROM ids WHERE name = 'N'),
  'restore: the sheet equals the target snapshot');
SELECT ok(
  (SELECT title = 'Opening' AND duration_seconds = 300 AND timed AND cells = '{"audio":"Mic 1"}'::jsonb AND position = 1
     FROM public.run_of_show_rows WHERE id = 'c1b00000-0000-4000-8000-000000008012'),
  'restore: title, length, timed and cell are back');
SELECT is(
  (SELECT c->>'label' FROM public.run_of_show_sheets s, jsonb_array_elements(s.columns) c
    WHERE s.id = 'c1b00000-0000-4000-8000-000000007001' AND c->>'key' = 'audio'),
  'Audio', 'restore: the column label is back');
SELECT is(
  (SELECT column_order FROM public.run_of_show_sheets WHERE id = 'c1b00000-0000-4000-8000-000000007001'),
  (SELECT snap->'column_order' FROM ids WHERE name = 'N'), 'restore: the column order is back');
SELECT is(
  (SELECT array_agg(row_id::text || '/' || artist_id::text ORDER BY row_id) FROM public.run_of_show_row_artists ra
     JOIN public.run_of_show_rows r ON r.id = ra.row_id WHERE r.sheet_id = 'c1b00000-0000-4000-8000-000000007001'),
  ARRAY['c1b00000-0000-4000-8000-000000008012/c1b00000-0000-4000-8000-000000005001'],
  'restore: the links are back');
SELECT is(
  (SELECT array_agg(id::text || '@' || position ORDER BY position) FROM public.run_of_show_rows
    WHERE sheet_id = 'c1b00000-0000-4000-8000-000000007001'),
  ARRAY['c1b00000-0000-4000-8000-000000008011@0','c1b00000-0000-4000-8000-000000008012@1','c1b00000-0000-4000-8000-000000008013@2'],
  'restore: row ids and positions match the snapshot (the deleted row comes back with its id)');
SELECT ok(
  (SELECT reason = 'before_restore'
          AND meta->>'version_id' = (SELECT id::text FROM ids WHERE name = 'S1')
          AND meta ? 'at'
          AND snapshot = (SELECT snap FROM ids WHERE name = 'pre')
     FROM public.run_of_show_versions
    WHERE sheet_id = 'c1b00000-0000-4000-8000-000000007001' AND kind = 'checkpoint'),
  'restore: a before_restore checkpoint holds the state before the restore');
SELECT is(
  (SELECT count(*)::int FROM public.run_of_show_versions
    WHERE sheet_id = 'c1b00000-0000-4000-8000-000000007001' AND kind = 'session'),
  2, 'restore: no session was opened by the restore');
SELECT ok(
  (SELECT ended AND summary IS NOT NULL FROM public.run_of_show_versions WHERE id = (SELECT id FROM ids WHERE name = 'S2')),
  'restore: the checkpoint ended S2');
SELECT is(
  (SELECT has_after FROM public.list_run_of_show_versions('c1b00000-0000-4000-8000-000000007001') LIMIT 1),
  true, 'list: the checkpoint after a restore can be restored (undo)');

-- ── 8. A named version saved last, nothing after it ─────────────────────────
SELECT set_config('showflow.ros_history_paused', '', true);
SET LOCAL ROLE authenticated;
INSERT INTO ids VALUES ('N2', public.save_run_of_show_version('c1b00000-0000-4000-8000-000000007001', 'Now'), null);
SELECT throws_ok(
  format('SELECT public.restore_run_of_show_version(%L)', (SELECT id FROM ids WHERE name = 'N2')),
  'P0001', 'run_of_show_version_is_current', 'restore: a named version equal to the sheet is refused');
SELECT is(
  (SELECT has_after FROM public.list_run_of_show_versions('c1b00000-0000-4000-8000-000000007001') LIMIT 1),
  false, 'list: a newest named version equal to the sheet has nothing after it');
SELECT is(
  public.get_run_of_show_version_state((SELECT id FROM ids WHERE name = 'N2')),
  NULL::jsonb, 'state: none for a newest named version equal to the sheet');
RESET ROLE;

-- ── 9. Copy and clear write one checkpoint each, and no session ─────────────
SELECT set_config('showflow.ros_history_paused', '', true);
SET LOCAL ROLE authenticated;
SELECT public.copy_run_of_show('c1b00000-0000-4000-8000-000000004003', 'c1b00000-0000-4000-8000-000000007002', p_replace => true);
RESET ROLE;
SELECT is(
  (SELECT count(*)::int FROM public.run_of_show_versions WHERE sheet_id = 'c1b00000-0000-4000-8000-000000007003'),
  1, 'copy: one version on the target');
SELECT ok(
  (SELECT kind = 'checkpoint' AND reason = 'before_copy'
          AND meta = jsonb_build_object('source_sheet_id', 'c1b00000-0000-4000-8000-000000007002', 'source_date', '2026-03-11')
          AND snapshot->'rows'->0->>'title' = 'Target old'
     FROM public.run_of_show_versions WHERE sheet_id = 'c1b00000-0000-4000-8000-000000007003'),
  'copy: a before_copy checkpoint of the target before the copy');
SELECT is(
  (SELECT title FROM public.run_of_show_rows WHERE sheet_id = 'c1b00000-0000-4000-8000-000000007003'),
  'Source one', 'copy: the copy itself still runs');

SELECT set_config('showflow.ros_history_paused', '', true);
SET LOCAL ROLE authenticated;
SELECT is(public.clear_run_of_show('c1b00000-0000-4000-8000-000000007005'), 1, 'clear: the clear itself still runs');
SELECT is(public.clear_run_of_show('c1b00000-0000-4000-8000-000000007006'), 0, 'clear: an empty sheet clears nothing');
RESET ROLE;
SELECT ok(
  (SELECT count(*) = 1 AND bool_and(kind = 'checkpoint' AND reason = 'before_clear' AND jsonb_array_length(snapshot->'rows') = 1)
     FROM public.run_of_show_versions WHERE sheet_id = 'c1b00000-0000-4000-8000-000000007005'),
  'clear: one before_clear checkpoint holding the rows, no session');
SELECT is(
  (SELECT count(*)::int FROM public.run_of_show_versions
    WHERE sheet_id = 'c1b00000-0000-4000-8000-000000007006' AND kind = 'checkpoint'),
  0, 'clear: no checkpoint for a sheet with no rows');

-- ── 10. An artist removed by a bulk delete ──────────────────────────────────
SELECT set_config('showflow.ros_history_paused', '', true);
SET LOCAL ROLE authenticated;
INSERT INTO ids VALUES ('N3', public.save_run_of_show_version('c1b00000-0000-4000-8000-000000007007', 'Duo'), null);
RESET ROLE;
SELECT set_config('showflow.ros_history_paused', '', true);
SELECT set_config('request.jwt.claims', '{}', true);
SELECT set_config('showflow.bulk_delete', 'on', true);
DELETE FROM public.artists WHERE id = 'c1b00000-0000-4000-8000-000000005002';
SELECT set_config('showflow.bulk_delete', 'off', true);
SELECT set_config('request.jwt.claims','{"sub":"c1b00000-0000-4000-8000-000000000101","role":"authenticated"}',true);
SET LOCAL ROLE authenticated;
UPDATE public.run_of_show_rows SET title = 'Solo' WHERE id = 'c1b00000-0000-4000-8000-000000008071';
RESET ROLE;
SELECT ok(
  (SELECT snapshot->'rows'->0->'artist_ids' ? 'c1b00000-0000-4000-8000-000000005002'
     FROM public.run_of_show_versions WHERE id = (SELECT id FROM ids WHERE name = 'N3')),
  'bulk delete setup: the stored snapshot still holds the removed artist');
SET LOCAL ROLE authenticated;
SELECT is(
  public.get_run_of_show_version_state((SELECT id FROM ids WHERE name = 'N3'))->'snapshot'->'rows'->0->'artist_ids',
  '["c1b00000-0000-4000-8000-000000005001"]'::jsonb, 'state: the removed artist is omitted');
SELECT is(
  public.get_run_of_show_version_state((SELECT id FROM ids WHERE name = 'N3'))->'artist_names',
  '[{"id":"c1b00000-0000-4000-8000-000000005001","name":"Booked Artist"}]'::jsonb,
  'state: no name for the removed artist');
SELECT lives_ok(
  format('SELECT public.restore_run_of_show_version(%L)', (SELECT id FROM ids WHERE name = 'N3')),
  'restore with a removed artist runs');
RESET ROLE;
SELECT is(
  (SELECT array_agg(artist_id) FROM public.run_of_show_row_artists WHERE row_id = 'c1b00000-0000-4000-8000-000000008071'),
  ARRAY['c1b00000-0000-4000-8000-000000005001'::uuid], 'restore: no link for the removed artist');
SELECT is(
  (SELECT title FROM public.run_of_show_rows WHERE id = 'c1b00000-0000-4000-8000-000000008071'),
  'Duo', 'restore: the rest of the version is back');

-- ── 11. Authorization ───────────────────────────────────────────────────────
-- producer without the right (03), booked artist (04), admin of org 2 (05)
SELECT set_config('request.jwt.claims','{"sub":"c1b00000-0000-4000-8000-000000000103","role":"authenticated"}',true);
SET LOCAL ROLE authenticated;
SELECT throws_ok($$ SELECT public.save_run_of_show_version('c1b00000-0000-4000-8000-000000007001', 'x') $$,
  '42501', 'run_of_show_forbidden', 'producer without the right: save refused');
SELECT throws_ok($$ SELECT * FROM public.list_run_of_show_versions('c1b00000-0000-4000-8000-000000007001') $$,
  '42501', 'run_of_show_forbidden', 'producer without the right: list refused');
SELECT throws_ok(format('SELECT public.get_run_of_show_version_state(%L)', (SELECT id FROM ids WHERE name = 'N')),
  '42501', 'run_of_show_forbidden', 'producer without the right: state refused');
SELECT throws_ok(format('SELECT public.restore_run_of_show_version(%L)', (SELECT id FROM ids WHERE name = 'N')),
  '42501', 'run_of_show_forbidden', 'producer without the right: restore refused');
RESET ROLE;

SELECT set_config('request.jwt.claims','{"sub":"c1b00000-0000-4000-8000-000000000104","role":"authenticated"}',true);
SET LOCAL ROLE authenticated;
SELECT throws_ok($$ SELECT public.save_run_of_show_version('c1b00000-0000-4000-8000-000000007001', 'x') $$,
  '42501', 'run_of_show_forbidden', 'booked artist: save refused');
SELECT throws_ok($$ SELECT * FROM public.list_run_of_show_versions('c1b00000-0000-4000-8000-000000007001') $$,
  '42501', 'run_of_show_forbidden', 'booked artist: list refused');
SELECT throws_ok(format('SELECT public.get_run_of_show_version_state(%L)', (SELECT id FROM ids WHERE name = 'N')),
  '42501', 'run_of_show_forbidden', 'booked artist: state refused');
SELECT throws_ok(format('SELECT public.restore_run_of_show_version(%L)', (SELECT id FROM ids WHERE name = 'N')),
  '42501', 'run_of_show_forbidden', 'booked artist: restore refused');
RESET ROLE;

SELECT set_config('request.jwt.claims','{"sub":"c1b00000-0000-4000-8000-000000000105","role":"authenticated"}',true);
SET LOCAL ROLE authenticated;
SELECT throws_ok($$ SELECT public.save_run_of_show_version('c1b00000-0000-4000-8000-000000007001', 'x') $$,
  '42501', 'run_of_show_forbidden', 'admin of another org: save refused');
SELECT throws_ok($$ SELECT * FROM public.list_run_of_show_versions('c1b00000-0000-4000-8000-000000007001') $$,
  '42501', 'run_of_show_forbidden', 'admin of another org: list refused');
SELECT throws_ok(format('SELECT public.get_run_of_show_version_state(%L)', (SELECT id FROM ids WHERE name = 'N')),
  '42501', 'run_of_show_forbidden', 'admin of another org: state refused');
SELECT throws_ok(format('SELECT public.restore_run_of_show_version(%L)', (SELECT id FROM ids WHERE name = 'N')),
  '42501', 'run_of_show_forbidden', 'admin of another org: restore refused');
SELECT throws_ok($$ SELECT * FROM public.list_run_of_show_versions('00000000-0000-4000-8000-000000000000') $$,
  '42501', 'run_of_show_forbidden', 'an unknown sheet is refused like a forbidden one');
RESET ROLE;

-- The checkpoint entry point used by copy and clear checks the right and the reason.
SELECT set_config('request.jwt.claims','{"sub":"c1b00000-0000-4000-8000-000000000103","role":"authenticated"}',true);
SET LOCAL ROLE authenticated;
SELECT throws_ok($$ SELECT public.run_of_show_checkpoint('c1b00000-0000-4000-8000-000000007001', 'before_clear') $$,
  '42501', 'run_of_show_forbidden', 'checkpoint: refused without the right');
RESET ROLE;
SELECT set_config('request.jwt.claims','{"sub":"c1b00000-0000-4000-8000-000000000101","role":"authenticated"}',true);
SET LOCAL ROLE authenticated;
SELECT throws_ok($$ SELECT public.run_of_show_checkpoint('c1b00000-0000-4000-8000-000000007001', 'before_restore') $$,
  '22023', 'run_of_show_bad_checkpoint', 'checkpoint: only the copy and clear reasons');
RESET ROLE;

-- ── Server-built checkpoint meta (fix 1) ────────────────────────────────────
SET LOCAL ROLE authenticated;
SELECT throws_ok($$ SELECT public.run_of_show_checkpoint('c1b00000-0000-4000-8000-000000007005', 'before_clear', 'c1b00000-0000-4000-8000-000000007002') $$,
  '22023', 'run_of_show_bad_checkpoint', 'checkpoint: before_clear takes no source sheet');
SELECT throws_ok($$ SELECT public.run_of_show_checkpoint('c1b00000-0000-4000-8000-000000007005', 'before_copy') $$,
  '22023', 'run_of_show_bad_checkpoint', 'checkpoint: before_copy needs a source sheet');
SELECT throws_ok($$ SELECT public.run_of_show_checkpoint('c1b00000-0000-4000-8000-000000007005', 'before_copy', 'c1b00000-0000-4000-8000-000000007004') $$,
  '22023', 'run_of_show_bad_checkpoint', 'checkpoint: before_copy source must be of the same org');
SELECT lives_ok($$ SELECT public.run_of_show_checkpoint('c1b00000-0000-4000-8000-000000007005', 'before_copy', 'c1b00000-0000-4000-8000-000000007002') $$,
  'checkpoint: before_copy with a source sheet of the org');
RESET ROLE;
SELECT ok(
  (SELECT count(*) = 1 AND bool_and(meta = jsonb_build_object('source_sheet_id', 'c1b00000-0000-4000-8000-000000007002', 'source_date', '2026-03-11'))
     FROM public.run_of_show_versions WHERE sheet_id = 'c1b00000-0000-4000-8000-000000007005' AND reason = 'before_copy'),
  'checkpoint: before_copy meta is built by the server');
SELECT set_config('showflow.ros_history_paused', '', true);
SET LOCAL ROLE authenticated;
SELECT lives_ok($$ SELECT public.run_of_show_checkpoint('c1b00000-0000-4000-8000-000000007005', 'before_clear') $$,
  'checkpoint: before_clear with no source sheet');
RESET ROLE;
SELECT ok(
  (SELECT count(*) = 1 AND bool_and(meta = '{}'::jsonb)
     FROM public.run_of_show_versions WHERE sheet_id = 'c1b00000-0000-4000-8000-000000007005' AND reason = 'before_clear'),
  'checkpoint: before_clear on a sheet with no rows writes nothing more (meta of the earlier one is empty)');

-- ── Copy into an empty target writes no checkpoint (fix 2) ──────────────────
SELECT set_config('showflow.ros_history_paused', '', true);
SET LOCAL ROLE authenticated;
SELECT public.copy_run_of_show('c1b00000-0000-4000-8000-000000004006', 'c1b00000-0000-4000-8000-000000007002');
RESET ROLE;
SELECT is(
  (SELECT count(*)::int FROM public.run_of_show_rows WHERE sheet_id = 'c1b00000-0000-4000-8000-000000007006'),
  1, 'copy into an empty target: the copy runs');
SELECT is(
  (SELECT count(*)::int FROM public.run_of_show_versions WHERE sheet_id = 'c1b00000-0000-4000-8000-000000007006' AND kind = 'checkpoint'),
  0, 'copy into an empty target: no checkpoint');

-- ── has_after is true exactly when restore would succeed (fix 3) ────────────
SELECT set_config('showflow.ros_history_paused', '', true);
SET LOCAL ROLE authenticated;
UPDATE public.run_of_show_rows SET title = 'Source edited' WHERE id = 'c1b00000-0000-4000-8000-000000008021';
SELECT public.save_run_of_show_version('c1b00000-0000-4000-8000-000000007002', 'Saved');
SELECT is(
  (SELECT array_agg(l.has_after ORDER BY ord)
     FROM public.list_run_of_show_versions('c1b00000-0000-4000-8000-000000007002') WITH ORDINALITY l(id, kind, label, reason, meta, summary, created_at, last_edit_at, created_by_name, editor_names, has_after, ord)),
  ARRAY[false, false], 'list: a session followed by an entry equal to the sheet has nothing to restore');
SELECT throws_ok(
  format('SELECT public.restore_run_of_show_version(%L)',
    (SELECT id FROM public.list_run_of_show_versions('c1b00000-0000-4000-8000-000000007002') WHERE kind = 'session')),
  'P0001', 'run_of_show_version_is_current', 'restore agrees: that session is refused');
SELECT set_config('showflow.ros_history_paused', '', true);
UPDATE public.run_of_show_rows SET title = 'Source edited again' WHERE id = 'c1b00000-0000-4000-8000-000000008021';
SELECT is(
  (SELECT array_agg(l.has_after ORDER BY ord)
     FROM public.list_run_of_show_versions('c1b00000-0000-4000-8000-000000007002') WITH ORDINALITY l(id, kind, label, reason, meta, summary, created_at, last_edit_at, created_by_name, editor_names, has_after, ord)),
  ARRAY[false, true, true], 'list: after a new edit the older entries can be restored, the open session has no after');
-- Entries beyond position 20 skip the exact comparison: has_after is "target exists".
DO $$ BEGIN FOR i IN 1..22 LOOP
  PERFORM public.save_run_of_show_version('c1b00000-0000-4000-8000-000000007002', 'Bulk ' || i);
END LOOP; END $$;
SELECT is(
  (SELECT count(*)::int FROM (
     SELECT l.has_after, row_number() OVER () AS rn
       FROM public.list_run_of_show_versions('c1b00000-0000-4000-8000-000000007002') l) q
    WHERE rn > 20 AND has_after),
  (SELECT count(*)::int - 20 FROM public.run_of_show_versions WHERE sheet_id = 'c1b00000-0000-4000-8000-000000007002'),
  'list: entries beyond position 20 have has_after true when their target exists');
RESET ROLE;

-- ── Growth bounds ───────────────────────────────────────────────────────────
-- Checkpoint dedupe: the same snapshot with no session after the newest entry is not
-- stored twice; the existing entry's id comes back.
SELECT set_config('request.jwt.claims','{"sub":"c1b00000-0000-4000-8000-000000000101","role":"authenticated"}',true);
SELECT set_config('showflow.ros_history_paused', '', true);
SET LOCAL ROLE authenticated;
INSERT INTO ids VALUES ('D1', public.run_of_show_checkpoint('c1b00000-0000-4000-8000-000000007002', 'before_clear'), null);
SELECT set_config('showflow.ros_history_paused', '', true);
INSERT INTO ids SELECT 'C0', null, to_jsonb(count(*)) FROM public.run_of_show_versions WHERE sheet_id = 'c1b00000-0000-4000-8000-000000007002';
SELECT is(
  public.run_of_show_checkpoint('c1b00000-0000-4000-8000-000000007002', 'before_clear'),
  (SELECT id FROM ids WHERE name = 'D1'), 'dedupe: an identical checkpoint returns the existing id');
RESET ROLE;
SELECT is(
  (SELECT to_jsonb(count(*)) FROM public.run_of_show_versions WHERE sheet_id = 'c1b00000-0000-4000-8000-000000007002'),
  (SELECT snap FROM ids WHERE name = 'C0'), 'dedupe: no duplicate checkpoint row');
SELECT set_config('showflow.ros_history_paused', '', true);
SET LOCAL ROLE authenticated;
UPDATE public.run_of_show_rows SET title = 'Dedupe edit' WHERE id = 'c1b00000-0000-4000-8000-000000008021';
SELECT isnt(
  public.run_of_show_checkpoint('c1b00000-0000-4000-8000-000000007002', 'before_clear'),
  (SELECT id FROM ids WHERE name = 'D1'), 'dedupe: after an edit a new checkpoint is written');
-- before_clear on a sheet with no rows writes nothing.
SELECT set_config('showflow.ros_history_paused', '', true);
SELECT is(
  public.run_of_show_checkpoint('c1b00000-0000-4000-8000-000000007005', 'before_clear'),
  NULL::uuid, 'before_clear on an empty sheet writes nothing and returns null');
RESET ROLE;

-- Version limit and old-session has_after (sheet 7001).
INSERT INTO public.run_of_show_versions (sheet_id, kind, label, snapshot, created_by)
SELECT 'c1b00000-0000-4000-8000-000000007001', 'named', 'Filler ' || g, (SELECT snap FROM ids WHERE name = 'S1'),
       'c1b00000-0000-4000-8000-000000000101'
  FROM generate_series(1, 50 - (SELECT count(*)::int FROM public.run_of_show_versions
                                 WHERE sheet_id = 'c1b00000-0000-4000-8000-000000007001' AND kind = 'named')) g;
SELECT set_config('showflow.ros_history_paused', '', true);
SET LOCAL ROLE authenticated;
SELECT throws_ok(
  $$ SELECT public.save_run_of_show_version('c1b00000-0000-4000-8000-000000007001', 'One too many') $$,
  'P0001', 'run_of_show_version_limit', 'save: refused at 50 named versions');
SELECT is(
  (SELECT l.has_after FROM public.list_run_of_show_versions('c1b00000-0000-4000-8000-000000007001') l
    WHERE l.id = (SELECT id FROM ids WHERE name = 'S2')),
  true, 'list: an old session beyond position 20 with a successor has has_after true');
RESET ROLE;

SELECT * FROM finish();
ROLLBACK;
