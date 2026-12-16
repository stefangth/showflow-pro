-- Run of show C1: version history, Task 3 (the run_of_show_history migration; plan
-- docs/superpowers/plans/2026-12-16-run-of-show-history.md):
--   * scrub_run_of_show_version_artist: deleting an artist removes its id from every
--     snapshot that holds it and drops the side rows, including the session the cascade
--     through run_of_show_row_artists opens in the same transaction; with
--     showflow.bulk_delete on it does nothing (preview and restore drop the stale id)
--   * _anonymize_user_data: versions lose created_by, the user's editor rows go
--   * export_my_data: lists the user's versions without snapshots
--   * prune-run-of-show-versions: only sessions whose last edit is over 90 days old go,
--     and every kept session keeps its successor
--
-- UUID legend (test-only, rolled back), prefix c1c00000-0000-4000-8000-:
--   users 0000000001NN: 01 admin A, 02 admin B
--   org   000000002001; show 000000003001; dates 0000000040NN: 01 to 04
--   artists 00000000500N: 1 linked on two sheets (deleted by A), 2 bulk deleted, 3 kept
--   sheets 0000000070NN (= date), rows 0000000080NN (first digit = sheet)
--   versions written directly for the prune 0000000090NN
BEGIN;
CREATE EXTENSION IF NOT EXISTS pgtap WITH SCHEMA extensions;
SELECT plan(26);

-- ── Fixtures (triggers off) ─────────────────────────────────────────────────
SET session_replication_role = replica;
INSERT INTO auth.users (id, aud, role, email, email_confirmed_at, raw_app_meta_data, raw_user_meta_data, created_at, updated_at) VALUES
  ('c1c00000-0000-4000-8000-000000000101','authenticated','authenticated','rospriv-admin-a@example.com',now(),'{"provider":"email"}','{}',now(),now()),
  ('c1c00000-0000-4000-8000-000000000102','authenticated','authenticated','rospriv-admin-b@example.com',now(),'{"provider":"email"}','{}',now(),now());

INSERT INTO public.organizations (id, name, slug) VALUES
  ('c1c00000-0000-4000-8000-000000002001','RoS Privacy Org','rospriv-org-1');

INSERT INTO public.org_memberships (org_id, user_id, role) VALUES
  ('c1c00000-0000-4000-8000-000000002001','c1c00000-0000-4000-8000-000000000101','admin'),
  ('c1c00000-0000-4000-8000-000000002001','c1c00000-0000-4000-8000-000000000102','admin');

INSERT INTO public.org_entitlements (org_id, feature, enabled) VALUES
  ('c1c00000-0000-4000-8000-000000002001','run_of_show',true);

INSERT INTO public.shows (id, org_id, program) VALUES
  ('c1c00000-0000-4000-8000-000000003001','c1c00000-0000-4000-8000-000000002001','RoS Privacy Show');

INSERT INTO public.show_dates (id, show_id, date, venue, status, org_id) VALUES
  ('c1c00000-0000-4000-8000-000000004001','c1c00000-0000-4000-8000-000000003001','2026-04-10','Tempodrom','open','c1c00000-0000-4000-8000-000000002001'),
  ('c1c00000-0000-4000-8000-000000004002','c1c00000-0000-4000-8000-000000003001','2026-04-11','Tempodrom','open','c1c00000-0000-4000-8000-000000002001'),
  ('c1c00000-0000-4000-8000-000000004003','c1c00000-0000-4000-8000-000000003001','2026-04-12','Tempodrom','open','c1c00000-0000-4000-8000-000000002001'),
  ('c1c00000-0000-4000-8000-000000004004','c1c00000-0000-4000-8000-000000003001','2026-04-13','Tempodrom','open','c1c00000-0000-4000-8000-000000002001');

INSERT INTO public.artists (id, name, org_id, user_id) VALUES
  ('c1c00000-0000-4000-8000-000000005001','Leaving Artist','c1c00000-0000-4000-8000-000000002001',null),
  ('c1c00000-0000-4000-8000-000000005002','Bulk Artist','c1c00000-0000-4000-8000-000000002001',null),
  ('c1c00000-0000-4000-8000-000000005003','Staying Artist','c1c00000-0000-4000-8000-000000002001',null);
SET session_replication_role = DEFAULT;

-- Sheets, rows and links with no JWT subject: no version is written.
SELECT set_config('request.jwt.claims', '{}', true);
INSERT INTO public.run_of_show_sheets (id, show_date_id) VALUES
  ('c1c00000-0000-4000-8000-000000007001','c1c00000-0000-4000-8000-000000004001'),
  ('c1c00000-0000-4000-8000-000000007002','c1c00000-0000-4000-8000-000000004002'),
  ('c1c00000-0000-4000-8000-000000007003','c1c00000-0000-4000-8000-000000004003'),
  ('c1c00000-0000-4000-8000-000000007004','c1c00000-0000-4000-8000-000000004004');
INSERT INTO public.run_of_show_rows (id, sheet_id, position, kind, title, duration_seconds, cells) VALUES
  ('c1c00000-0000-4000-8000-000000008011','c1c00000-0000-4000-8000-000000007001',0,'item','Duo',60,'{}'),
  ('c1c00000-0000-4000-8000-000000008021','c1c00000-0000-4000-8000-000000007002',0,'item','Solo',60,'{}'),
  ('c1c00000-0000-4000-8000-000000008031','c1c00000-0000-4000-8000-000000007003',0,'item','Bulk',60,'{}');
INSERT INTO public.run_of_show_row_artists (row_id, artist_id) VALUES
  ('c1c00000-0000-4000-8000-000000008011','c1c00000-0000-4000-8000-000000005001'),
  ('c1c00000-0000-4000-8000-000000008011','c1c00000-0000-4000-8000-000000005003'),
  ('c1c00000-0000-4000-8000-000000008021','c1c00000-0000-4000-8000-000000005001'),
  ('c1c00000-0000-4000-8000-000000008031','c1c00000-0000-4000-8000-000000005002');

CREATE TEMP TABLE ids (name text primary key, id uuid) ON COMMIT DROP;
GRANT ALL ON ids TO authenticated;

-- ── 1. Structure ────────────────────────────────────────────────────────────
SELECT ok(
  EXISTS (SELECT 1 FROM pg_trigger t JOIN pg_proc p ON p.oid = t.tgfoid
           WHERE t.tgrelid = 'public.artists'::regclass AND NOT t.tgisinternal
             AND p.proname = 'scrub_run_of_show_version_artist'
             AND (t.tgtype & 1) = 1          -- row level
             AND (t.tgtype & 2) = 0          -- after
             AND (t.tgtype & 8) = 8),        -- delete
  'an AFTER DELETE row trigger on artists scrubs version snapshots');
SELECT ok(
  CASE WHEN to_regprocedure('public.scrub_run_of_show_version_artist()') IS NULL THEN false ELSE
    (SELECT prosecdef AND proconfig @> ARRAY['search_path=public, pg_temp']
       FROM pg_proc WHERE oid = to_regprocedure('public.scrub_run_of_show_version_artist()'))
    AND NOT has_function_privilege('authenticated', to_regprocedure('public.scrub_run_of_show_version_artist()'), 'execute')
    AND NOT has_function_privilege('anon', to_regprocedure('public.scrub_run_of_show_version_artist()'), 'execute')
  END,
  'the scrub is SECURITY DEFINER with a pinned search_path and not callable by clients');

-- ── 2. Two named versions hold artist 1 ─────────────────────────────────────
SELECT set_config('request.jwt.claims','{"sub":"c1c00000-0000-4000-8000-000000000101","role":"authenticated"}',true);
SET LOCAL ROLE authenticated;
INSERT INTO ids VALUES ('N1', public.save_run_of_show_version('c1c00000-0000-4000-8000-000000007001', 'Duo night'));
RESET ROLE;
SELECT set_config('showflow.ros_history_paused', '', true);
SET LOCAL ROLE authenticated;
INSERT INTO ids VALUES ('N2', public.save_run_of_show_version('c1c00000-0000-4000-8000-000000007002', 'Solo night'));
RESET ROLE;
SELECT set_config('showflow.ros_history_paused', '', true);

SELECT is(
  (SELECT count(*)::int FROM public.run_of_show_version_artists
    WHERE artist_id = 'c1c00000-0000-4000-8000-000000005001'),
  2, 'setup: two versions mention artist 1');

-- ── 3. A signed-in editor deletes artist 1 ──────────────────────────────────
-- The cascade through run_of_show_row_artists opens a session on both sheets, in the same
-- transaction, whose snapshot still holds the artist. The scrub runs after the cascade.
SET LOCAL ROLE authenticated;
SELECT lives_ok(
  $$ DELETE FROM public.artists WHERE id = 'c1c00000-0000-4000-8000-000000005001' $$,
  'an editor deletes an artist linked on two sheets');
RESET ROLE;
SELECT is(
  (SELECT count(*)::int FROM public.run_of_show_versions
    WHERE sheet_id IN ('c1c00000-0000-4000-8000-000000007001','c1c00000-0000-4000-8000-000000007002')
      AND kind = 'session'),
  2, 'the cascade opened a session on each sheet');
SELECT is(
  (SELECT count(*)::int FROM public.run_of_show_versions
    WHERE org_id = 'c1c00000-0000-4000-8000-000000002001'
      AND snapshot::text LIKE '%c1c00000-0000-4000-8000-000000005001%'),
  0, 'no snapshot in the org holds the deleted artist, the cascade''s sessions included');
SELECT is(
  (SELECT count(*)::int FROM public.run_of_show_version_artists
    WHERE artist_id = 'c1c00000-0000-4000-8000-000000005001'),
  0, 'the side rows for the deleted artist are gone');
SELECT is(
  (SELECT snapshot->'rows'->0->'artist_ids' FROM public.run_of_show_versions
    WHERE id = (SELECT id FROM ids WHERE name = 'N1')),
  '["c1c00000-0000-4000-8000-000000005003"]'::jsonb,
  'the other artist on the same row stays in the snapshot');
SELECT ok(
  (SELECT snapshot->'rows'->0->>'title' = 'Solo'
          AND snapshot->'rows'->0->'artist_ids' = '[]'::jsonb
          AND snapshot->'columns' IS NOT NULL
     FROM public.run_of_show_versions WHERE id = (SELECT id FROM ids WHERE name = 'N2')),
  'the rest of the snapshot is unchanged');
SELECT is(
  (SELECT count(*)::int FROM public.run_of_show_version_artists
    WHERE artist_id = 'c1c00000-0000-4000-8000-000000005003'),
  2, 'the side rows for the other artist stay (named version and session)');

-- ── 4. A bulk delete skips the scrub ────────────────────────────────────────
SET LOCAL ROLE authenticated;
INSERT INTO ids VALUES ('N3', public.save_run_of_show_version('c1c00000-0000-4000-8000-000000007003', 'Bulk night'));
RESET ROLE;
SELECT set_config('showflow.ros_history_paused', '', true);
SELECT set_config('request.jwt.claims', '{}', true);
SELECT set_config('showflow.bulk_delete', 'on', true);
DELETE FROM public.artists WHERE id = 'c1c00000-0000-4000-8000-000000005002';
SELECT set_config('showflow.bulk_delete', 'off', true);
SELECT ok(
  (SELECT snapshot->'rows'->0->'artist_ids' ? 'c1c00000-0000-4000-8000-000000005002'
     FROM public.run_of_show_versions WHERE id = (SELECT id FROM ids WHERE name = 'N3')),
  'bulk delete: the stale id stays in the snapshot');
SELECT is(
  (SELECT count(*)::int FROM public.run_of_show_version_artists
    WHERE artist_id = 'c1c00000-0000-4000-8000-000000005002'),
  1, 'bulk delete: the side row stays');
SELECT is(
  public.run_of_show_resolve_snapshot(
    (SELECT snapshot FROM public.run_of_show_versions WHERE id = (SELECT id FROM ids WHERE name = 'N3')),
    'c1c00000-0000-4000-8000-000000002001')->'rows'->0->'artist_ids',
  '[]'::jsonb, 'bulk delete: the stale id is filtered on read');

-- ── 5. export_my_data ───────────────────────────────────────────────────────
-- Admin B saves a version too; A's export lists only A's.
SELECT set_config('request.jwt.claims','{"sub":"c1c00000-0000-4000-8000-000000000102","role":"authenticated"}',true);
SET LOCAL ROLE authenticated;
INSERT INTO ids VALUES ('NB', public.save_run_of_show_version('c1c00000-0000-4000-8000-000000007001', 'B saved this'));
RESET ROLE;
SELECT set_config('showflow.ros_history_paused', '', true);
SELECT set_config('request.jwt.claims','{"sub":"c1c00000-0000-4000-8000-000000000101","role":"authenticated"}',true);
SET LOCAL ROLE authenticated;
CREATE TEMP TABLE export_a ON COMMIT DROP AS SELECT public.export_my_data() AS d;
RESET ROLE;
SELECT ok(
  (SELECT d ? 'run_of_show_versions' FROM export_a),
  'export: has a run_of_show_versions key');
SELECT is(
  (SELECT jsonb_agg(e->>'label' ORDER BY e->>'label')
     FROM export_a, jsonb_array_elements(d->'run_of_show_versions') e WHERE e->>'kind' = 'named'),
  '["Bulk night", "Duo night", "Solo night"]'::jsonb,
  'export: lists A''s named versions, not B''s');
SELECT ok(
  (SELECT bool_and(e ?& ARRAY['id','kind','label','created_at']
                   AND NOT (e ? 'snapshot') AND NOT (e ? 'summary')
                   AND (SELECT count(*) FROM jsonb_object_keys(e)) = 4)
     FROM export_a, jsonb_array_elements(d->'run_of_show_versions') e),
  'export: each entry is id, kind, label and created_at, with no snapshot');
SELECT is(
  (SELECT e->>'id' FROM export_a, jsonb_array_elements(d->'run_of_show_versions') e
    WHERE e->>'label' = 'Duo night'),
  (SELECT id::text FROM ids WHERE name = 'N1'),
  'export: the entry carries the version id');

-- ── 6. _anonymize_user_data ─────────────────────────────────────────────────
SELECT ok(
  EXISTS (SELECT 1 FROM public.run_of_show_version_editors WHERE user_id = 'c1c00000-0000-4000-8000-000000000101'),
  'anonymize setup: A has editor rows');
SELECT public._anonymize_user_data('c1c00000-0000-4000-8000-000000000101');
SELECT is(
  (SELECT created_by FROM public.run_of_show_versions WHERE id = (SELECT id FROM ids WHERE name = 'N1')),
  NULL::uuid, 'anonymize: A''s named version has no created_by');
SELECT is(
  (SELECT count(*)::int FROM public.run_of_show_versions WHERE created_by = 'c1c00000-0000-4000-8000-000000000101'),
  0, 'anonymize: no version is created_by A');
SELECT is(
  (SELECT count(*)::int FROM public.run_of_show_version_editors WHERE user_id = 'c1c00000-0000-4000-8000-000000000101'),
  0, 'anonymize: A has no editor rows');
SELECT is(
  (SELECT created_by FROM public.run_of_show_versions WHERE id = (SELECT id FROM ids WHERE name = 'NB')),
  'c1c00000-0000-4000-8000-000000000102'::uuid, 'anonymize: B''s version keeps its author');

-- ── 7. Prune ────────────────────────────────────────────────────────────────
-- Sheet 4: a checkpoint and a named version 200 days old, sessions whose last edit was
-- 100, 95, 30 and 10 days ago (the last one open and the newest entry).
SELECT set_config('request.jwt.claims', '{}', true);
INSERT INTO public.run_of_show_versions (id, sheet_id, kind, label, reason, snapshot, created_at, last_edit_at, ended) VALUES
  ('c1c00000-0000-4000-8000-000000009001','c1c00000-0000-4000-8000-000000007004','checkpoint',null,'before_copy','{"rows":[]}', now() - interval '201 days', now() - interval '201 days', false),
  ('c1c00000-0000-4000-8000-000000009002','c1c00000-0000-4000-8000-000000007004','named','Old',null,'{"rows":[]}', now() - interval '200 days', now() - interval '200 days', false),
  ('c1c00000-0000-4000-8000-000000009003','c1c00000-0000-4000-8000-000000007004','session',null,null,'{"rows":[]}', now() - interval '101 days', now() - interval '100 days', true),
  ('c1c00000-0000-4000-8000-000000009004','c1c00000-0000-4000-8000-000000007004','session',null,null,'{"rows":[]}', now() - interval '96 days', now() - interval '95 days', true),
  ('c1c00000-0000-4000-8000-000000009005','c1c00000-0000-4000-8000-000000007004','session',null,null,'{"rows":[]}', now() - interval '31 days', now() - interval '30 days', true),
  ('c1c00000-0000-4000-8000-000000009006','c1c00000-0000-4000-8000-000000007004','session',null,null,'{"rows":[]}', now() - interval '11 days', now() - interval '10 days', false);
INSERT INTO public.run_of_show_version_artists (version_id, artist_id) VALUES
  ('c1c00000-0000-4000-8000-000000009003','c1c00000-0000-4000-8000-000000005003');

SELECT is(
  (SELECT count(*)::int FROM cron.job
    WHERE jobname = 'prune-run-of-show-versions' AND schedule = '23 3 * * *'
      AND command ILIKE '%delete from public.run_of_show_versions%'
      AND command ILIKE '%kind = ''session''%'
      AND command ILIKE '%last_edit_at < now() - interval ''90 days''%'),
  1, 'prune-run-of-show-versions runs nightly at 03:23 and deletes sessions idle for 90 days');

-- Each session's successor before the prune.
CREATE TEMP TABLE succ ON COMMIT DROP AS
SELECT s.id, (SELECT n.id FROM public.run_of_show_versions n
               WHERE n.sheet_id = s.sheet_id AND (n.created_at, n.id) > (s.created_at, s.id)
               ORDER BY n.created_at, n.id LIMIT 1) AS next_id
  FROM public.run_of_show_versions s
 WHERE s.sheet_id = 'c1c00000-0000-4000-8000-000000007004' AND s.kind = 'session';

DO $$ BEGIN
  EXECUTE (SELECT command FROM cron.job WHERE jobname = 'prune-run-of-show-versions');
END $$;

SELECT is(
  (SELECT array_agg(id::text ORDER BY created_at) FROM public.run_of_show_versions
    WHERE sheet_id = 'c1c00000-0000-4000-8000-000000007004'),
  ARRAY['c1c00000-0000-4000-8000-000000009001','c1c00000-0000-4000-8000-000000009002',
        'c1c00000-0000-4000-8000-000000009005','c1c00000-0000-4000-8000-000000009006'],
  'prune: only the two sessions idle for over 90 days go; checkpoints and named versions stay');
SELECT ok(
  NOT EXISTS (
    SELECT 1 FROM succ
      JOIN public.run_of_show_versions kept ON kept.id = succ.id
     WHERE succ.next_id IS NOT NULL
       AND NOT EXISTS (SELECT 1 FROM public.run_of_show_versions n WHERE n.id = succ.next_id))
  AND EXISTS (SELECT 1 FROM succ JOIN public.run_of_show_versions kept ON kept.id = succ.id
               WHERE succ.next_id IS NOT NULL),
  'prune: every kept session older than the newest entry still has its successor');
SELECT is(
  (SELECT count(*)::int FROM public.run_of_show_version_artists
    WHERE version_id = 'c1c00000-0000-4000-8000-000000009003'),
  0, 'prune: a pruned session''s side rows go with it');

SELECT * FROM finish();
ROLLBACK;
