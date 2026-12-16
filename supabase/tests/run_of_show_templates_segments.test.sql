-- Run of show templates and segments (20261217000000_run_of_show_templates_segments.sql):
--   * gates: admin and producer with the right can use everything; producer without the
--     right, artist, other org and anon see nothing and are refused
--   * templates: save (no links, limits, name clash), list, default per show, apply with
--     and without replace, before_template checkpoint, provenance, used on, delete
--   * segments: save in sheet order, 30-row cap, insert below a row, append, 300-row bound
--     (all or nothing), the From library tag clears on edit and survives a move
--   * the sample guard refuses writes; export_my_data lists templates and segments
--
-- UUID prefix a0c20000-0000-4000-8000-:
--   users 0000000001NN: 01 admin A, 02 producer A, 03 artist A, 04 admin B, 05 admin sample
--   orgs 00000000200N: 1 A, 2 B, 5 sample. shows 00000000300N: 1 S1, 2 S2 (A), 5 sample
--   dates 0000000040NN: 01 source, 02 empty target, 03 target with rows, 04 big, 05 sample
--   sheets 0000000070NN (= date), rows 0000000080NN
BEGIN;
CREATE EXTENSION IF NOT EXISTS pgtap WITH SCHEMA extensions;
SELECT plan(52);

SET session_replication_role = replica;
INSERT INTO auth.users (id, aud, role, email, email_confirmed_at, raw_app_meta_data, raw_user_meta_data, created_at, updated_at) VALUES
  ('a0c20000-0000-4000-8000-000000000101','authenticated','authenticated','roslib-admin@example.com',now(),'{"provider":"email"}','{}',now(),now()),
  ('a0c20000-0000-4000-8000-000000000102','authenticated','authenticated','roslib-producer@example.com',now(),'{"provider":"email"}','{}',now(),now()),
  ('a0c20000-0000-4000-8000-000000000103','authenticated','authenticated','roslib-artist@example.com',now(),'{"provider":"email"}','{}',now(),now()),
  ('a0c20000-0000-4000-8000-000000000104','authenticated','authenticated','roslib-admin-b@example.com',now(),'{"provider":"email"}','{}',now(),now()),
  ('a0c20000-0000-4000-8000-000000000105','authenticated','authenticated','roslib-admin-s@example.com',now(),'{"provider":"email"}','{}',now(),now());
INSERT INTO public.organizations (id, name, slug) VALUES
  ('a0c20000-0000-4000-8000-000000002001','RoS Lib A','roslib-a'),
  ('a0c20000-0000-4000-8000-000000002002','RoS Lib B','roslib-b');
INSERT INTO public.org_memberships (org_id, user_id, role) VALUES
  ('a0c20000-0000-4000-8000-000000002001','a0c20000-0000-4000-8000-000000000101','admin'),
  ('a0c20000-0000-4000-8000-000000002001','a0c20000-0000-4000-8000-000000000102','producer'),
  ('a0c20000-0000-4000-8000-000000002001','a0c20000-0000-4000-8000-000000000103','artist'),
  ('a0c20000-0000-4000-8000-000000002002','a0c20000-0000-4000-8000-000000000104','admin');
INSERT INTO public.org_entitlements (org_id, feature, enabled) VALUES
  ('a0c20000-0000-4000-8000-000000002001','run_of_show',true),
  ('a0c20000-0000-4000-8000-000000002002','run_of_show',true);
INSERT INTO public.shows (id, org_id, program) VALUES
  ('a0c20000-0000-4000-8000-000000003001','a0c20000-0000-4000-8000-000000002001','Lib Show One'),
  ('a0c20000-0000-4000-8000-000000003002','a0c20000-0000-4000-8000-000000002001','Lib Show Two');
INSERT INTO public.show_dates (id, show_id, date, venue, status, org_id) VALUES
  ('a0c20000-0000-4000-8000-000000004001','a0c20000-0000-4000-8000-000000003001','2026-03-01','Hall','open','a0c20000-0000-4000-8000-000000002001'),
  ('a0c20000-0000-4000-8000-000000004002','a0c20000-0000-4000-8000-000000003002','2026-03-02','Hall','open','a0c20000-0000-4000-8000-000000002001'),
  ('a0c20000-0000-4000-8000-000000004003','a0c20000-0000-4000-8000-000000003001','2026-03-03','Hall','open','a0c20000-0000-4000-8000-000000002001'),
  ('a0c20000-0000-4000-8000-000000004004','a0c20000-0000-4000-8000-000000003001','2026-03-04','Hall','open','a0c20000-0000-4000-8000-000000002001'),
  ('a0c20000-0000-4000-8000-000000004006','a0c20000-0000-4000-8000-000000003001','2026-03-06','Hall','open','a0c20000-0000-4000-8000-000000002001');
INSERT INTO public.artists (id, name, org_id) VALUES
  ('a0c20000-0000-4000-8000-000000005001','Linked Artist','a0c20000-0000-4000-8000-000000002001');
SET session_replication_role = DEFAULT;

SELECT set_config('request.jwt.claims', '{}', true);
INSERT INTO public.run_of_show_sheets (id, show_date_id, columns) VALUES
  ('a0c20000-0000-4000-8000-000000007001','a0c20000-0000-4000-8000-000000004001',
   '[{"key":"audio","label":"FOH","width":200,"visible":true},{"key":"col_abcd1234","label":"Props","width":120,"visible":true}]'),
  ('a0c20000-0000-4000-8000-000000007003','a0c20000-0000-4000-8000-000000004003',
   '[{"key":"audio","label":"Audio","width":160,"visible":true}]'),
  ('a0c20000-0000-4000-8000-000000007004','a0c20000-0000-4000-8000-000000004004',
   '[{"key":"audio","label":"Audio","width":160,"visible":true}]'),
  ('a0c20000-0000-4000-8000-000000007006','a0c20000-0000-4000-8000-000000004006',
   '[{"key":"audio","label":"Audio","width":160,"visible":true}]');
INSERT INTO public.run_of_show_rows (id, sheet_id, position, kind, title, duration_seconds, timed, cells) VALUES
  ('a0c20000-0000-4000-8000-000000008013','a0c20000-0000-4000-8000-000000007001',0,'section','Act one',null,true,'{}'),
  ('a0c20000-0000-4000-8000-000000008011','a0c20000-0000-4000-8000-000000007001',1,'item','Opening',300,true,'{"audio":"Mic 1","col_abcd1234":"Chair"}'),
  ('a0c20000-0000-4000-8000-000000008012','a0c20000-0000-4000-8000-000000007001',2,'item','Walk in',120,false,'{}'),
  ('a0c20000-0000-4000-8000-000000008014','a0c20000-0000-4000-8000-000000007001',3,'note','Doors',null,true,'{}'),
  ('a0c20000-0000-4000-8000-000000008031','a0c20000-0000-4000-8000-000000007003',0,'item','Old first',60,true,'{}'),
  ('a0c20000-0000-4000-8000-000000008032','a0c20000-0000-4000-8000-000000007003',1,'item','Old second',60,true,'{}');
INSERT INTO public.run_of_show_row_artists (row_id, artist_id) VALUES
  ('a0c20000-0000-4000-8000-000000008011','a0c20000-0000-4000-8000-000000005001');
-- Sheet 7004: 299 rows.
INSERT INTO public.run_of_show_rows (sheet_id, position, kind, title, duration_seconds)
SELECT 'a0c20000-0000-4000-8000-000000007004', g, 'item', 'Row ' || g, 60 FROM generate_series(0, 298) g;

-- Sample org.
SELECT set_config('showflow.sample_write', 'on', true);
INSERT INTO public.organizations (id, name, slug, sample_kind, sample_lang) VALUES
  ('a0c20000-0000-4000-8000-000000002005','RoS Lib Sample','roslib-sample','production','en');
INSERT INTO public.sample_state (org_id, artist_user_id, artist_name) VALUES
  ('a0c20000-0000-4000-8000-000000002005', null, 'Lena Hoffmann');
INSERT INTO public.org_memberships (org_id, user_id, role) VALUES
  ('a0c20000-0000-4000-8000-000000002005','a0c20000-0000-4000-8000-000000000105','admin');
INSERT INTO public.org_entitlements (org_id, feature, enabled) VALUES
  ('a0c20000-0000-4000-8000-000000002005','run_of_show',true);
INSERT INTO public.shows (id, org_id, program) VALUES
  ('a0c20000-0000-4000-8000-000000003005','a0c20000-0000-4000-8000-000000002005','Sample Show');
INSERT INTO public.show_dates (id, show_id, date, org_id) VALUES
  ('a0c20000-0000-4000-8000-000000004005','a0c20000-0000-4000-8000-000000003005','2026-03-01','a0c20000-0000-4000-8000-000000002005');
INSERT INTO public.run_of_show_sheets (id, show_date_id) VALUES
  ('a0c20000-0000-4000-8000-000000007005','a0c20000-0000-4000-8000-000000004005');
INSERT INTO public.run_of_show_rows (id, sheet_id, position, kind, title, duration_seconds) VALUES
  ('a0c20000-0000-4000-8000-000000008051','a0c20000-0000-4000-8000-000000007005',0,'item','Sample row',60);
SELECT set_config('showflow.sample_write', 'off', true);

CREATE TEMP TABLE ids (k text primary key, id uuid);
GRANT ALL ON ids TO authenticated;

-- ── 1. Structure ────────────────────────────────────────────────────────────
SELECT ok(
  NOT has_function_privilege('anon', 'public.save_run_of_show_template(uuid, text, text, boolean)', 'execute')
  AND NOT has_function_privilege('anon', 'public.insert_run_of_show_segment(uuid, uuid, uuid)', 'execute')
  AND has_function_privilege('authenticated', 'public.copy_run_of_show_from_template(uuid, uuid, boolean)', 'execute')
  AND has_function_privilege('authenticated', 'public.save_run_of_show_segment(uuid, uuid[], text)', 'execute'),
  'the library RPCs are closed to anon and open to authenticated');
SELECT ok(
  NOT has_table_privilege('authenticated', 'public.run_of_show_templates', 'insert')
  AND NOT has_table_privilege('authenticated', 'public.run_of_show_segments', 'update')
  AND NOT has_table_privilege('anon', 'public.run_of_show_templates', 'select'),
  'no direct writes to the library tables, and anon cannot read them');
SELECT ok(
  (SELECT count(*) FROM pg_trigger WHERE tgname = 'zz_sample_readonly_guard'
     AND tgrelid IN ('public.run_of_show_templates'::regclass, 'public.run_of_show_segments'::regclass)) = 2,
  'both library tables carry the sample guard');
SELECT ok(
  (SELECT count(*) FROM pg_policies WHERE policyname = 'org_isolation' AND permissive = 'RESTRICTIVE'
     AND tablename IN ('run_of_show_templates', 'run_of_show_segments')) = 2,
  'both library tables carry the restrictive org_isolation policy');

-- ── 2. Save a template as admin A ───────────────────────────────────────────
SELECT set_config('request.jwt.claims','{"sub":"a0c20000-0000-4000-8000-000000000101","role":"authenticated"}',true);
SET LOCAL ROLE authenticated;
INSERT INTO ids VALUES ('t1', public.save_run_of_show_template(
  'a0c20000-0000-4000-8000-000000007001', '  Evening revue  ', 'Two acts', true));
SELECT is((SELECT name FROM public.run_of_show_templates WHERE id = (SELECT id FROM ids WHERE k='t1')),
  'Evening revue', 'the name is trimmed');
SELECT is(
  (SELECT jsonb_agg(r->>'title' ORDER BY (r->>'position')::int) FROM public.run_of_show_templates t,
          jsonb_array_elements(t.rows) r WHERE t.id = (SELECT id FROM ids WHERE k='t1')),
  '["Act one","Opening","Walk in","Doors"]'::jsonb, 'rows are kept in sheet order');
SELECT ok(
  NOT EXISTS (SELECT 1 FROM public.run_of_show_templates t, jsonb_array_elements(t.rows) r
               WHERE t.id = (SELECT id FROM ids WHERE k='t1') AND r ? 'artist_ids'),
  'a template holds no artist links');
SELECT is(
  (SELECT ARRAY[row_count, total_seconds] FROM public.run_of_show_templates WHERE id = (SELECT id FROM ids WHERE k='t1')),
  ARRAY[4, 300], 'row count and timed length are stored (the untimed item is left out)');
SELECT is((SELECT default_show_id FROM public.run_of_show_templates WHERE id = (SELECT id FROM ids WHERE k='t1')),
  'a0c20000-0000-4000-8000-000000003001'::uuid, 'offer first sets the default to the sheet''s show');
SELECT throws_ok(
  $$ SELECT public.save_run_of_show_template('a0c20000-0000-4000-8000-000000007001', 'EVENING REVUE', null, false) $$,
  '23505', 'run_of_show_template_name_taken', 'names are unique per org ignoring case');
SELECT throws_ok(
  $$ SELECT public.save_run_of_show_template('a0c20000-0000-4000-8000-000000007001', '   ', null, false) $$,
  '22023', 'run_of_show_name_invalid', 'a blank name is refused');
SELECT throws_ok(
  $$ SELECT public.save_run_of_show_template('a0c20000-0000-4000-8000-000000007001', 'Long', repeat('x', 281), false) $$,
  '22023', 'run_of_show_description_too_long', 'a description over 280 characters is refused');

-- A second template takes the default for the same show.
INSERT INTO ids VALUES ('t2', public.save_run_of_show_template(
  'a0c20000-0000-4000-8000-000000007001', 'Matinee', null, true));
SELECT is(
  (SELECT array_agg(name ORDER BY name) FROM public.run_of_show_templates WHERE default_show_id = 'a0c20000-0000-4000-8000-000000003001'),
  ARRAY['Matinee'], 'one template is first per show: the newer one takes it');
SELECT lives_ok(
  $$ SELECT public.set_run_of_show_template_default((SELECT id FROM ids WHERE k='t1'), 'a0c20000-0000-4000-8000-000000003001') $$,
  'set default moves it back');
SELECT is(
  (SELECT array_agg(name ORDER BY name) FROM public.run_of_show_templates WHERE default_show_id IS NOT NULL),
  ARRAY['Evening revue'], 'and clears it on the other template');
SELECT throws_ok(
  $$ SELECT public.set_run_of_show_template_default((SELECT id FROM ids WHERE k='t1'), 'a0c20000-0000-4000-8000-000000003005') $$,
  '22023', 'run_of_show_show_not_found', 'a show of another org is refused');
SELECT lives_ok(
  $$ SELECT public.update_run_of_show_template((SELECT id FROM ids WHERE k='t2'), 'Matinee, family', 'Short') $$,
  'rename works');
SELECT throws_ok(
  $$ SELECT public.update_run_of_show_template((SELECT id FROM ids WHERE k='t2'), 'evening revue', null) $$,
  '23505', 'run_of_show_template_name_taken', 'rename to a taken name is refused');

-- ── 3. Apply ────────────────────────────────────────────────────────────────
-- Empty date of another show: templates work across shows.
INSERT INTO ids VALUES ('s2', public.copy_run_of_show_from_template('a0c20000-0000-4000-8000-000000004002', (SELECT id FROM ids WHERE k='t1')));
SELECT is(
  (SELECT id FROM ids WHERE k='s2'),
  (SELECT id FROM public.run_of_show_sheets WHERE show_date_id = 'a0c20000-0000-4000-8000-000000004002'),
  'apply creates the sheet on an empty date of another show');
SELECT is(
  (SELECT jsonb_agg(jsonb_build_array(position, kind, title, duration_seconds, timed, cells) ORDER BY position)
     FROM public.run_of_show_rows r JOIN public.run_of_show_sheets s ON s.id = r.sheet_id
    WHERE s.show_date_id = 'a0c20000-0000-4000-8000-000000004002'),
  '[[0,"section","Act one",null,true,{}],[1,"item","Opening",300,true,{"audio":"Mic 1","col_abcd1234":"Chair"}],[2,"item","Walk in",120,false,{}],[3,"note","Doors",null,true,{}]]'::jsonb,
  'rows, lengths, timed and cells are copied');
SELECT is(
  (SELECT columns->0->>'label' FROM public.run_of_show_sheets WHERE show_date_id = 'a0c20000-0000-4000-8000-000000004002'),
  'FOH', 'columns are copied');
SELECT is(
  (SELECT count(*)::int FROM public.run_of_show_row_artists ra JOIN public.run_of_show_rows r ON r.id = ra.row_id
     JOIN public.run_of_show_sheets s ON s.id = r.sheet_id WHERE s.show_date_id = 'a0c20000-0000-4000-8000-000000004002'),
  0, 'no artist links are created');
SELECT is(
  (SELECT count(*)::int FROM public.run_of_show_versions v JOIN public.run_of_show_sheets s ON s.id = v.sheet_id
    WHERE s.show_date_id = 'a0c20000-0000-4000-8000-000000004002' AND v.kind = 'checkpoint'),
  0, 'no checkpoint on an empty target');

SELECT throws_ok(
  $$ SELECT public.copy_run_of_show_from_template('a0c20000-0000-4000-8000-000000004003', (SELECT id FROM ids WHERE k='t1')) $$,
  '22023', 'run_of_show_copy_target_not_empty', 'a sheet with rows is never overwritten silently');
SELECT is(
  (SELECT count(*)::int FROM public.run_of_show_versions WHERE sheet_id = 'a0c20000-0000-4000-8000-000000007003'),
  0, 'the refused apply leaves no checkpoint behind');

UPDATE public.run_of_show_sheets SET copied_from_sheet_id = 'a0c20000-0000-4000-8000-000000007001'
 WHERE id = 'a0c20000-0000-4000-8000-000000007003';
SELECT lives_ok(
  $$ SELECT public.copy_run_of_show_from_template('a0c20000-0000-4000-8000-000000004003', (SELECT id FROM ids WHERE k='t1'), true) $$,
  'replace applies the template');
SELECT is(
  (SELECT jsonb_build_object('reason', reason, 'name', meta->>'template_name',
          'titles', (SELECT jsonb_agg(r->>'title') FROM jsonb_array_elements(snapshot->'rows') r))
     FROM public.run_of_show_versions WHERE sheet_id = 'a0c20000-0000-4000-8000-000000007003' AND kind = 'checkpoint'),
  '{"reason":"before_template","name":"Evening revue","titles":["Old first","Old second"]}'::jsonb,
  'one before_template checkpoint holds the rows from before');
SELECT is(
  (SELECT ARRAY[copied_from_template_id::text, coalesce(copied_from_sheet_id::text, 'null')]
     FROM public.run_of_show_sheets WHERE id = 'a0c20000-0000-4000-8000-000000007003'),
  ARRAY[(SELECT id::text FROM ids WHERE k='t1'), 'null'], 'provenance points at the template only');
SELECT is(
  (SELECT used_on FROM public.list_run_of_show_templates('a0c20000-0000-4000-8000-000000002001') WHERE name = 'Evening revue'),
  2, 'used on counts the dates made from it');
SELECT is(
  (SELECT array_agg(show_date_id ORDER BY date) FROM public.run_of_show_template_dates((SELECT id FROM ids WHERE k='t1'))),
  ARRAY['a0c20000-0000-4000-8000-000000004002','a0c20000-0000-4000-8000-000000004003']::uuid[],
  'and lists them');

-- ── 4. Segments ─────────────────────────────────────────────────────────────
INSERT INTO ids VALUES ('g1', public.save_run_of_show_segment('a0c20000-0000-4000-8000-000000007001',
  ARRAY['a0c20000-0000-4000-8000-000000008014','a0c20000-0000-4000-8000-000000008011']::uuid[], 'Sponsor thank you'));
SELECT is(
  (SELECT jsonb_agg(r->>'title' ORDER BY (r->>'position')::int) FROM public.run_of_show_segments g,
          jsonb_array_elements(g.rows) r WHERE g.id = (SELECT id FROM ids WHERE k='g1')),
  '["Opening","Doors"]'::jsonb, 'a segment keeps the picked rows in sheet order');
SELECT throws_ok(
  $$ SELECT public.save_run_of_show_segment('a0c20000-0000-4000-8000-000000007003',
       ARRAY['a0c20000-0000-4000-8000-000000008011']::uuid[], 'Wrong sheet') $$,
  '22023', 'run_of_show_row_not_on_sheet', 'rows must be on the sheet');
SELECT throws_ok(
  $$ SELECT public.save_run_of_show_segment('a0c20000-0000-4000-8000-000000007004',
       (SELECT array_agg(id) FROM public.run_of_show_rows WHERE sheet_id = 'a0c20000-0000-4000-8000-000000007004' AND position < 31),
       'Too long') $$,
  '22023', 'run_of_show_segment_too_long', 'a segment holds at most 30 rows');

-- Insert below "Old first" on 7003 (now the template rows: Act one, Opening, Walk in, Doors).
SELECT is(
  public.insert_run_of_show_segment('a0c20000-0000-4000-8000-000000007003',
    (SELECT id FROM public.run_of_show_rows WHERE sheet_id = 'a0c20000-0000-4000-8000-000000007003' AND position = 1),
    (SELECT id FROM ids WHERE k='g1')),
  2, 'insert returns the rows added');
SELECT is(
  (SELECT jsonb_agg(jsonb_build_array(title, source_segment_id IS NOT NULL) ORDER BY position)
     FROM public.run_of_show_rows WHERE sheet_id = 'a0c20000-0000-4000-8000-000000007003'),
  '[["Act one",false],["Opening",false],["Opening",true],["Doors",true],["Walk in",false],["Doors",false]]'::jsonb,
  'segment rows land below the row and carry the tag; later rows move down');

SELECT is(
  (SELECT cells FROM public.run_of_show_rows WHERE sheet_id = 'a0c20000-0000-4000-8000-000000007003' AND position = 2),
  '{"audio":"Mic 1","col_abcd1234":"Chair"}'::jsonb, 'cells of columns the target has are kept');
SELECT is(
  public.insert_run_of_show_segment('a0c20000-0000-4000-8000-000000007006', null, (SELECT id FROM ids WHERE k='g1')),
  2, 'a segment appends to a sheet with other columns');
SELECT is(
  (SELECT cells FROM public.run_of_show_rows WHERE sheet_id = 'a0c20000-0000-4000-8000-000000007006' AND title = 'Opening'),
  '{"audio":"Mic 1"}'::jsonb, 'cells of a column the target lacks are dropped');
UPDATE public.run_of_show_rows SET position = position
 WHERE sheet_id = 'a0c20000-0000-4000-8000-000000007003' AND source_segment_id IS NOT NULL;
SELECT is(
  (SELECT count(*)::int FROM public.run_of_show_rows WHERE sheet_id = 'a0c20000-0000-4000-8000-000000007003' AND source_segment_id IS NOT NULL),
  2, 'a move keeps the tag');
SELECT lives_ok(
  $$ SELECT public.set_run_of_show_cell(
       (SELECT id FROM public.run_of_show_rows WHERE sheet_id = 'a0c20000-0000-4000-8000-000000007003' AND position = 2),
       'audio', 'Mic 9') $$,
  'edit a tagged cell');
SELECT is(
  (SELECT array_agg(title ORDER BY position) FROM public.run_of_show_rows
    WHERE sheet_id = 'a0c20000-0000-4000-8000-000000007003' AND source_segment_id IS NOT NULL),
  ARRAY['Doors'], 'an edit clears the tag on that row only');

SELECT throws_ok(
  $$ SELECT public.insert_run_of_show_segment('a0c20000-0000-4000-8000-000000007004', null, (SELECT id FROM ids WHERE k='g1')) $$,
  '23514', 'run_of_show_row_limit', 'a segment that would pass 300 rows is refused');
SELECT is(
  (SELECT count(*)::int FROM public.run_of_show_rows WHERE sheet_id = 'a0c20000-0000-4000-8000-000000007004'),
  299, 'and nothing is inserted');

SELECT lives_ok($$ SELECT public.delete_run_of_show_segment((SELECT id FROM ids WHERE k='g1')) $$, 'delete a segment');
SELECT is(
  (SELECT count(*)::int FROM public.run_of_show_rows WHERE sheet_id = 'a0c20000-0000-4000-8000-000000007003'),
  6, 'rows inserted from it stay');

SELECT lives_ok(
  $$ SELECT public.copy_run_of_show('a0c20000-0000-4000-8000-000000004003', 'a0c20000-0000-4000-8000-000000007001', true) $$,
  'start from an earlier date on the template-made sheet');
SELECT is(
  (SELECT ARRAY[coalesce(copied_from_template_id::text, 'null'), copied_from_sheet_id::text]
     FROM public.run_of_show_sheets WHERE id = 'a0c20000-0000-4000-8000-000000007003'),
  ARRAY['null', 'a0c20000-0000-4000-8000-000000007001'], 'a later copy from a date drops the template link');

SELECT is(
  (SELECT jsonb_array_length(public.export_my_data()->'run_of_show_templates')),
  2, 'export_my_data lists the templates the user created');
RESET ROLE;

-- ── 5. Who cannot ───────────────────────────────────────────────────────────
SELECT set_config('request.jwt.claims','{"sub":"a0c20000-0000-4000-8000-000000000103","role":"authenticated"}',true);
SET LOCAL ROLE authenticated;
SELECT is(
  (SELECT count(*)::int FROM public.run_of_show_templates) + (SELECT count(*)::int FROM public.run_of_show_segments),
  0, 'an artist sees no templates or segments');
SELECT throws_ok(
  $$ SELECT public.copy_run_of_show_from_template('a0c20000-0000-4000-8000-000000004004', (SELECT id FROM ids WHERE k='t1'), true) $$,
  '42501', 'run_of_show_forbidden', 'an artist cannot apply a template');
RESET ROLE;

SELECT set_config('request.jwt.claims','{"sub":"a0c20000-0000-4000-8000-000000000104","role":"authenticated"}',true);
SET LOCAL ROLE authenticated;
SELECT throws_ok(
  $$ SELECT public.delete_run_of_show_template((SELECT id FROM ids WHERE k='t1')) $$,
  '42501', 'run_of_show_forbidden', 'another org cannot delete a template');
RESET ROLE;

SELECT set_config('request.jwt.claims','{"sub":"a0c20000-0000-4000-8000-000000000105","role":"authenticated"}',true);
SET LOCAL ROLE authenticated;
SELECT throws_ok(
  $$ SELECT public.save_run_of_show_template('a0c20000-0000-4000-8000-000000007005', 'Sample tpl', null, false) $$,
  NULL, NULL, 'the sample guard refuses a template in a sample org');
RESET ROLE;

SELECT * FROM finish();
ROLLBACK;
