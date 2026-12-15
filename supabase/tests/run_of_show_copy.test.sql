-- Run of show copy (the run_of_show_copy migration):
--   * run_of_show_venue_key: trim, lowercase, whitespace collapse; '' for null or blank
--   * run_of_show_copy_sources: every other date of the same show in the org whose sheet
--     has rows, newest first, cancelled and later dates included; exactly one suggestion
--     (latest strictly earlier date, same normalized non-empty venue); nothing for a
--     caller who cannot edit the target
--   * copy_run_of_show: columns, rows, cells and artist links copied, positions kept
--     (sparse too), copied_from_sheet_id recorded, a zero-row source refused, the source untouched; same show only; never overwrites rows unless asked
--     to replace; every check before the delete; all or nothing; 42501 for whoever cannot
--     edit; the sample guard refuses
--
-- UUID legend (test-only, rolled back), prefix a05c0000-0000-4000-8000-:
--   users 0000000001NN: 01 admin A, 02 producer A, 03 booked artist, 04 admin B, 05 admin sample
--   orgs  00000000200N: 1 A, 2 B, 5 sample
--   shows 00000000300N: 1 S1 (A), 2 S2 (A), 3 org B, 5 sample
--   dates 0000000040NN (S1 unless noted):
--     01 Tempodrom Berlin 2026-01-10   02 "  tempodrom<TAB>  BERLIN " 2026-01-17
--     03 Arena 2026-01-20 (cancelled)  04 Tempodrom Berlin 2026-02-01 (the target)
--     05 Tempodrom Berlin 2026-03-01   06 Studio 6 2026-01-25 (sheet, zero rows)
--     07 no venue 2026-04-01 (no sheet)
--     08 studio  6 2026-01-30 (no sheet; only earlier venue match is 06)
--     09 Tempodrom Berlin 2026-01-28 (sheet, zero rows)
--     10 no venue 2026-01-05 (rows)    11 S2 Tempodrom Berlin 2026-01-15 (rows)
--     12 org B Tempodrom Berlin 2026-01-16 (rows)
--     13 Tempodrom Berlin 2026-05-01 (no sheet; target of the refused calls)
--     14 Tempodrom Berlin 2026-02-01 (rows; same day as the target, so listed, never suggested)
--     15 Studio 6 2026-02-10 (no sheet; target of the collapse and sparse-position cases)
--     16 "studio  6" 2026-02-05 14:00 (rows; the D15 suggestion, only after the collapse)
--     17 Arena 2026-02-05 20:00 (rows at positions 0, 5, 9, links on 5; session_1 tie-break)
--     51, 52 sample org
--   artists 00000000500N, bookings 00000000600N, sheets 0000000070NN (= date), rows 0000000080NN
BEGIN;
CREATE EXTENSION IF NOT EXISTS pgtap WITH SCHEMA extensions;
SELECT plan(58);

-- ── Fixtures (triggers off) ─────────────────────────────────────────────────
SET session_replication_role = replica;
INSERT INTO auth.users (id, aud, role, email, email_confirmed_at, raw_app_meta_data, raw_user_meta_data, created_at, updated_at) VALUES
  ('a05c0000-0000-4000-8000-000000000101','authenticated','authenticated','roscopy-admin@example.com',now(),'{"provider":"email"}','{}',now(),now()),
  ('a05c0000-0000-4000-8000-000000000102','authenticated','authenticated','roscopy-producer@example.com',now(),'{"provider":"email"}','{}',now(),now()),
  ('a05c0000-0000-4000-8000-000000000103','authenticated','authenticated','roscopy-artist@example.com',now(),'{"provider":"email"}','{}',now(),now()),
  ('a05c0000-0000-4000-8000-000000000104','authenticated','authenticated','roscopy-admin-b@example.com',now(),'{"provider":"email"}','{}',now(),now()),
  ('a05c0000-0000-4000-8000-000000000105','authenticated','authenticated','roscopy-admin-sample@example.com',now(),'{"provider":"email"}','{}',now(),now());

INSERT INTO public.organizations (id, name, slug) VALUES
  ('a05c0000-0000-4000-8000-000000002001','RoS Copy Org A','roscopy-org-a'),
  ('a05c0000-0000-4000-8000-000000002002','RoS Copy Org B','roscopy-org-b');

INSERT INTO public.org_memberships (org_id, user_id, role) VALUES
  ('a05c0000-0000-4000-8000-000000002001','a05c0000-0000-4000-8000-000000000101','admin'),
  ('a05c0000-0000-4000-8000-000000002001','a05c0000-0000-4000-8000-000000000102','producer'),
  ('a05c0000-0000-4000-8000-000000002001','a05c0000-0000-4000-8000-000000000103','artist'),
  ('a05c0000-0000-4000-8000-000000002002','a05c0000-0000-4000-8000-000000000104','admin');

INSERT INTO public.org_entitlements (org_id, feature, enabled) VALUES
  ('a05c0000-0000-4000-8000-000000002001','run_of_show',true),
  ('a05c0000-0000-4000-8000-000000002002','run_of_show',true);

INSERT INTO public.shows (id, org_id, program) VALUES
  ('a05c0000-0000-4000-8000-000000003001','a05c0000-0000-4000-8000-000000002001','RoS Copy Show'),
  ('a05c0000-0000-4000-8000-000000003002','a05c0000-0000-4000-8000-000000002001','RoS Copy Show Two'),
  ('a05c0000-0000-4000-8000-000000003003','a05c0000-0000-4000-8000-000000002002','RoS Copy Show B');

INSERT INTO public.show_dates (id, show_id, date, venue, status, org_id) VALUES
  ('a05c0000-0000-4000-8000-000000004001','a05c0000-0000-4000-8000-000000003001','2026-01-10','Tempodrom Berlin','open','a05c0000-0000-4000-8000-000000002001'),
  ('a05c0000-0000-4000-8000-000000004002','a05c0000-0000-4000-8000-000000003001','2026-01-17',E'  tempodrom\t  BERLIN ','open','a05c0000-0000-4000-8000-000000002001'),
  ('a05c0000-0000-4000-8000-000000004003','a05c0000-0000-4000-8000-000000003001','2026-01-20','Arena','cancelled','a05c0000-0000-4000-8000-000000002001'),
  ('a05c0000-0000-4000-8000-000000004004','a05c0000-0000-4000-8000-000000003001','2026-02-01','Tempodrom Berlin','open','a05c0000-0000-4000-8000-000000002001'),
  ('a05c0000-0000-4000-8000-000000004005','a05c0000-0000-4000-8000-000000003001','2026-03-01','Tempodrom Berlin','open','a05c0000-0000-4000-8000-000000002001'),
  ('a05c0000-0000-4000-8000-000000004006','a05c0000-0000-4000-8000-000000003001','2026-01-25','Studio 6','open','a05c0000-0000-4000-8000-000000002001'),
  ('a05c0000-0000-4000-8000-000000004007','a05c0000-0000-4000-8000-000000003001','2026-04-01',null,'open','a05c0000-0000-4000-8000-000000002001'),
  ('a05c0000-0000-4000-8000-000000004008','a05c0000-0000-4000-8000-000000003001','2026-01-30','studio  6','open','a05c0000-0000-4000-8000-000000002001'),
  ('a05c0000-0000-4000-8000-000000004009','a05c0000-0000-4000-8000-000000003001','2026-01-28','Tempodrom Berlin','open','a05c0000-0000-4000-8000-000000002001'),
  ('a05c0000-0000-4000-8000-000000004010','a05c0000-0000-4000-8000-000000003001','2026-01-05',null,'open','a05c0000-0000-4000-8000-000000002001'),
  ('a05c0000-0000-4000-8000-000000004011','a05c0000-0000-4000-8000-000000003002','2026-01-15','Tempodrom Berlin','open','a05c0000-0000-4000-8000-000000002001'),
  ('a05c0000-0000-4000-8000-000000004012','a05c0000-0000-4000-8000-000000003003','2026-01-16','Tempodrom Berlin','open','a05c0000-0000-4000-8000-000000002002'),
  ('a05c0000-0000-4000-8000-000000004013','a05c0000-0000-4000-8000-000000003001','2026-05-01','Tempodrom Berlin','open','a05c0000-0000-4000-8000-000000002001'),
  ('a05c0000-0000-4000-8000-000000004014','a05c0000-0000-4000-8000-000000003001','2026-02-01','Tempodrom Berlin','open','a05c0000-0000-4000-8000-000000002001'),
  ('a05c0000-0000-4000-8000-000000004015','a05c0000-0000-4000-8000-000000003001','2026-02-10','Studio 6','open','a05c0000-0000-4000-8000-000000002001');
INSERT INTO public.show_dates (id, show_id, date, session_1, venue, status, org_id) VALUES
  ('a05c0000-0000-4000-8000-000000004016','a05c0000-0000-4000-8000-000000003001','2026-02-05','14:00','studio  6','open','a05c0000-0000-4000-8000-000000002001'),
  ('a05c0000-0000-4000-8000-000000004017','a05c0000-0000-4000-8000-000000003001','2026-02-05','20:00','Arena','open','a05c0000-0000-4000-8000-000000002001');

INSERT INTO public.artists (id, name, org_id, user_id) VALUES
  ('a05c0000-0000-4000-8000-000000005001','Booked Artist','a05c0000-0000-4000-8000-000000002001','a05c0000-0000-4000-8000-000000000103'),
  ('a05c0000-0000-4000-8000-000000005002','Unbooked Artist','a05c0000-0000-4000-8000-000000002001',null);

-- Artist 5001 is booked on the target D4 and on D13; 5002 is booked nowhere.
INSERT INTO public.bookings (id, show_date_id, artist_id, status, is_understudy, org_id) VALUES
  ('a05c0000-0000-4000-8000-000000006001','a05c0000-0000-4000-8000-000000004004','a05c0000-0000-4000-8000-000000005001','confirmed',false,'a05c0000-0000-4000-8000-000000002001'),
  ('a05c0000-0000-4000-8000-000000006002','a05c0000-0000-4000-8000-000000004013','a05c0000-0000-4000-8000-000000005001','confirmed',false,'a05c0000-0000-4000-8000-000000002001');
SET session_replication_role = DEFAULT;

-- Sheets, rows and links as postgres with no JWT subject (the triggers derive org_id).
SELECT set_config('request.jwt.claims', '{}', true);
INSERT INTO public.run_of_show_sheets (id, show_date_id) VALUES
  ('a05c0000-0000-4000-8000-000000007001','a05c0000-0000-4000-8000-000000004001'),
  ('a05c0000-0000-4000-8000-000000007003','a05c0000-0000-4000-8000-000000004003'),
  ('a05c0000-0000-4000-8000-000000007005','a05c0000-0000-4000-8000-000000004005'),
  ('a05c0000-0000-4000-8000-000000007006','a05c0000-0000-4000-8000-000000004006'),
  ('a05c0000-0000-4000-8000-000000007009','a05c0000-0000-4000-8000-000000004009'),
  ('a05c0000-0000-4000-8000-000000007010','a05c0000-0000-4000-8000-000000004010'),
  ('a05c0000-0000-4000-8000-000000007011','a05c0000-0000-4000-8000-000000004011'),
  ('a05c0000-0000-4000-8000-000000007012','a05c0000-0000-4000-8000-000000004012'),
  ('a05c0000-0000-4000-8000-000000007014','a05c0000-0000-4000-8000-000000004014'),
  ('a05c0000-0000-4000-8000-000000007016','a05c0000-0000-4000-8000-000000004016'),
  ('a05c0000-0000-4000-8000-000000007017','a05c0000-0000-4000-8000-000000004017');
-- D2: a renamed column, a hidden column, custom widths and a custom column.
INSERT INTO public.run_of_show_sheets (id, show_date_id, columns) VALUES
  ('a05c0000-0000-4000-8000-000000007002','a05c0000-0000-4000-8000-000000004002', '[
     {"key":"audio","label":"FOH","width":220,"visible":true},
     {"key":"light","label":"Light","width":160,"visible":false},
     {"key":"video","label":"Video","width":140,"visible":true},
     {"key":"col_abcd1234","label":"Props","width":120,"visible":true}
   ]'::jsonb);

-- Row ids deliberately out of position order on D2.
INSERT INTO public.run_of_show_rows (id, sheet_id, position, kind, title, duration_seconds, cells) VALUES
  ('a05c0000-0000-4000-8000-000000008023','a05c0000-0000-4000-8000-000000007002',0,'section','Act one',null,'{}'),
  ('a05c0000-0000-4000-8000-000000008021','a05c0000-0000-4000-8000-000000007002',1,'item','Opening',300,'{"audio":"Mic 1","col_abcd1234":"Chair"}'),
  ('a05c0000-0000-4000-8000-000000008022','a05c0000-0000-4000-8000-000000007002',2,'note','Doors close',null,'{"video":"Loop"}'),
  ('a05c0000-0000-4000-8000-000000008011','a05c0000-0000-4000-8000-000000007001',0,'item','D1 first',60,'{"notes":"n1"}'),
  ('a05c0000-0000-4000-8000-000000008012','a05c0000-0000-4000-8000-000000007001',1,'item','D1 second',120,'{}'),
  ('a05c0000-0000-4000-8000-000000008031','a05c0000-0000-4000-8000-000000007003',0,'item','Arena row',60,'{}'),
  ('a05c0000-0000-4000-8000-000000008051','a05c0000-0000-4000-8000-000000007005',0,'item','D5 fine',60,'{}'),
  ('a05c0000-0000-4000-8000-000000008052','a05c0000-0000-4000-8000-000000007005',1,'item','Forbidden title',60,'{}'),
  ('a05c0000-0000-4000-8000-000000008101','a05c0000-0000-4000-8000-000000007010',0,'item','No venue row',60,'{}'),
  ('a05c0000-0000-4000-8000-000000008111','a05c0000-0000-4000-8000-000000007011',0,'item','Other show row',60,'{}'),
  ('a05c0000-0000-4000-8000-000000008121','a05c0000-0000-4000-8000-000000007012',0,'item','Other org row',60,'{}'),
  ('a05c0000-0000-4000-8000-000000008141','a05c0000-0000-4000-8000-000000007014',0,'item','Same day row',60,'{}'),
  ('a05c0000-0000-4000-8000-000000008161','a05c0000-0000-4000-8000-000000007016',0,'item','Studio row',60,'{}'),
  -- D17: sparse positions, ids out of position order, links on the middle row only.
  ('a05c0000-0000-4000-8000-000000008173','a05c0000-0000-4000-8000-000000007017',0,'section','Sparse first',null,'{}'),
  ('a05c0000-0000-4000-8000-000000008171','a05c0000-0000-4000-8000-000000007017',5,'item','Sparse middle',90,'{}'),
  ('a05c0000-0000-4000-8000-000000008172','a05c0000-0000-4000-8000-000000007017',9,'note','Sparse last',null,'{}');
INSERT INTO public.run_of_show_row_artists (row_id, artist_id) VALUES
  ('a05c0000-0000-4000-8000-000000008021','a05c0000-0000-4000-8000-000000005001'),
  ('a05c0000-0000-4000-8000-000000008021','a05c0000-0000-4000-8000-000000005002'),
  ('a05c0000-0000-4000-8000-000000008171','a05c0000-0000-4000-8000-000000005002');

-- Sample org fixtures need the write switch (the guard refuses them otherwise).
SELECT set_config('showflow.sample_write', 'on', true);
INSERT INTO public.organizations (id, name, slug, sample_kind, sample_lang) VALUES
  ('a05c0000-0000-4000-8000-000000002005','RoS Copy Sample','roscopy-sample-test','production','en');
INSERT INTO public.sample_state (org_id, artist_user_id, artist_name) VALUES
  ('a05c0000-0000-4000-8000-000000002005', null, 'Lena Hoffmann');
INSERT INTO public.org_memberships (org_id, user_id, role) VALUES
  ('a05c0000-0000-4000-8000-000000002005','a05c0000-0000-4000-8000-000000000105','admin');
INSERT INTO public.org_entitlements (org_id, feature, enabled) VALUES
  ('a05c0000-0000-4000-8000-000000002005','run_of_show',true);
INSERT INTO public.shows (id, org_id, program) VALUES
  ('a05c0000-0000-4000-8000-000000003005','a05c0000-0000-4000-8000-000000002005','RoS Copy Sample Show');
INSERT INTO public.show_dates (id, show_id, date, org_id) VALUES
  ('a05c0000-0000-4000-8000-000000004051','a05c0000-0000-4000-8000-000000003005','2026-01-10','a05c0000-0000-4000-8000-000000002005'),
  ('a05c0000-0000-4000-8000-000000004052','a05c0000-0000-4000-8000-000000003005','2026-01-17','a05c0000-0000-4000-8000-000000002005');
INSERT INTO public.run_of_show_sheets (id, show_date_id) VALUES
  ('a05c0000-0000-4000-8000-000000007051','a05c0000-0000-4000-8000-000000004051');
INSERT INTO public.run_of_show_rows (id, sheet_id, position, kind, title, duration_seconds) VALUES
  ('a05c0000-0000-4000-8000-000000008511','a05c0000-0000-4000-8000-000000007051',0,'item','Sample row',60);
SELECT set_config('showflow.sample_write', 'off', true);

-- Snapshot of D2 before any copy, to prove the source is unchanged.
CREATE TEMP TABLE ros_src_before AS
  SELECT (SELECT columns FROM public.run_of_show_sheets WHERE id = 'a05c0000-0000-4000-8000-000000007002') AS columns,
         (SELECT jsonb_agg(jsonb_build_object('id', id, 'position', position, 'title', title, 'cells', cells) ORDER BY id)
            FROM public.run_of_show_rows WHERE sheet_id = 'a05c0000-0000-4000-8000-000000007002') AS rows,
         (SELECT jsonb_agg(ra.id ORDER BY ra.id) FROM public.run_of_show_row_artists ra
            JOIN public.run_of_show_rows r ON r.id = ra.row_id
           WHERE r.sheet_id = 'a05c0000-0000-4000-8000-000000007002') AS links;

CREATE TEMP TABLE ros_ids (n int, id uuid);
GRANT ALL ON ros_ids TO authenticated;

-- ── 1. Structure ────────────────────────────────────────────────────────────
SELECT ok(
  NOT has_function_privilege('anon', 'public.run_of_show_copy_sources(uuid)', 'execute')
  AND NOT has_function_privilege('anon', 'public.copy_run_of_show(uuid, uuid, boolean)', 'execute')
  AND has_function_privilege('authenticated', 'public.run_of_show_copy_sources(uuid)', 'execute')
  AND has_function_privilege('authenticated', 'public.copy_run_of_show(uuid, uuid, boolean)', 'execute')
  AND has_function_privilege('authenticated', 'public.run_of_show_venue_key(text)', 'execute')
  AND has_function_privilege('service_role', 'public.run_of_show_copy_sources(uuid)', 'execute')
  AND has_function_privilege('service_role', 'public.copy_run_of_show(uuid, uuid, boolean)', 'execute'),
  'the copy RPCs are closed to anon and open to authenticated and service_role');
SELECT is(
  (SELECT count(*)::int FROM pg_proc
    WHERE oid IN ('public.run_of_show_copy_sources(uuid)'::regprocedure,
                  'public.copy_run_of_show(uuid, uuid, boolean)'::regprocedure)
      AND NOT prosecdef),
  2, 'both copy RPCs are SECURITY INVOKER');
SELECT is(
  ARRAY[public.run_of_show_venue_key(E'  Tempodrom\t\n  BERLIN '),
        public.run_of_show_venue_key(null),
        public.run_of_show_venue_key(E' \t ')],
  ARRAY['tempodrom berlin', '', ''],
  'run_of_show_venue_key trims, lowercases and collapses whitespace, and gives empty for null or blank');

-- ── 2. Copy sources ─────────────────────────────────────────────────────────
SELECT set_config('request.jwt.claims','{"sub":"a05c0000-0000-4000-8000-000000000101","role":"authenticated"}',true);
SET LOCAL ROLE authenticated;
SELECT is(
  (SELECT array_agg(t.show_date_id ORDER BY t.o)
     FROM public.run_of_show_copy_sources('a05c0000-0000-4000-8000-000000004004')
          WITH ORDINALITY AS t(sheet_id, show_date_id, date, venue, status, row_count, suggested, o)),
  ARRAY['a05c0000-0000-4000-8000-000000004005','a05c0000-0000-4000-8000-000000004017',
        'a05c0000-0000-4000-8000-000000004016','a05c0000-0000-4000-8000-000000004014',
        'a05c0000-0000-4000-8000-000000004003',
        'a05c0000-0000-4000-8000-000000004002','a05c0000-0000-4000-8000-000000004001',
        'a05c0000-0000-4000-8000-000000004010']::uuid[],
  'sources: other dates of the same show with rows, newest first (later and cancelled included; no target, no empty sheet, no other show, no other org)');
SELECT is(
  (SELECT array_agg(t.show_date_id) FROM public.run_of_show_copy_sources('a05c0000-0000-4000-8000-000000004004') t
    WHERE t.suggested),
  ARRAY['a05c0000-0000-4000-8000-000000004002']::uuid[],
  'only D2 is suggested: the latest earlier date whose venue matches after trim, lowercase and collapse');
SELECT is(
  (SELECT row(t.sheet_id, t.date, t.venue, t.status, t.row_count)::text
     FROM public.run_of_show_copy_sources('a05c0000-0000-4000-8000-000000004004') t
    WHERE t.show_date_id = 'a05c0000-0000-4000-8000-000000004003'),
  row('a05c0000-0000-4000-8000-000000007003'::uuid, '2026-01-20'::date, 'Arena'::text, 'cancelled'::text, 1)::text,
  'a source row carries its sheet id, date, venue, status and row count');
SELECT is(
  (SELECT row_count FROM public.run_of_show_copy_sources('a05c0000-0000-4000-8000-000000004004') t
    WHERE t.show_date_id = 'a05c0000-0000-4000-8000-000000004002'),
  3, 'row_count counts the rows of the source sheet');
SELECT is(
  (SELECT count(*)::int FROM public.run_of_show_copy_sources('a05c0000-0000-4000-8000-000000004007') t
    WHERE t.suggested),
  0, 'a target without a venue gets no suggestion (an earlier date without a venue never matches)');
SELECT is(
  (SELECT count(*)::int FROM public.run_of_show_copy_sources('a05c0000-0000-4000-8000-000000004007')),
  8, 'a target without a venue still gets the picker list');
SELECT is(
  (SELECT count(*)::int FROM public.run_of_show_copy_sources('a05c0000-0000-4000-8000-000000004008') t
    WHERE t.suggested),
  0, 'a target whose only earlier venue match has zero rows gets no suggestion');
SELECT is(
  (SELECT row(t.show_date_id, t.suggested)::text FROM public.run_of_show_copy_sources('a05c0000-0000-4000-8000-000000004004') t
    WHERE t.show_date_id = 'a05c0000-0000-4000-8000-000000004014'),
  row('a05c0000-0000-4000-8000-000000004014'::uuid, false)::text,
  'a date on the target day at the target venue is listed but not suggested (strictly earlier)');
SELECT is(
  (SELECT array_agg(t.show_date_id) FROM public.run_of_show_copy_sources('a05c0000-0000-4000-8000-000000004015') t
    WHERE t.suggested),
  ARRAY['a05c0000-0000-4000-8000-000000004016']::uuid[],
  'an earlier "studio  6" with rows is suggested for a "Studio 6" target (inner whitespace collapsed)');
SELECT is(
  (SELECT array_agg(t.show_date_id ORDER BY t.o)
     FROM public.run_of_show_copy_sources('a05c0000-0000-4000-8000-000000004015')
          WITH ORDINALITY AS t(sheet_id, show_date_id, date, venue, status, row_count, suggested, o)
    WHERE t.date = '2026-02-05'),
  ARRAY['a05c0000-0000-4000-8000-000000004017','a05c0000-0000-4000-8000-000000004016']::uuid[],
  'two dates on the same day are ordered by session_1, later first');
RESET ROLE;

-- Producer without the right, booked artist, other org: nothing.
SET session_replication_role = replica;
INSERT INTO public.org_capabilities (org_id, capability, enabled)
VALUES ('a05c0000-0000-4000-8000-000000002001','producer_can_edit_run_of_show',false);
SET session_replication_role = DEFAULT;
SELECT set_config('request.jwt.claims','{"sub":"a05c0000-0000-4000-8000-000000000102","role":"authenticated"}',true);
SET LOCAL ROLE authenticated;
SELECT is(
  (SELECT count(*)::int FROM public.run_of_show_copy_sources('a05c0000-0000-4000-8000-000000004004')),
  0, 'a producer without the right sees no sources');
RESET ROLE;
SET session_replication_role = replica;
UPDATE public.org_capabilities SET enabled = true
 WHERE org_id = 'a05c0000-0000-4000-8000-000000002001' AND capability = 'producer_can_edit_run_of_show';
SET session_replication_role = DEFAULT;

SELECT set_config('request.jwt.claims','{"sub":"a05c0000-0000-4000-8000-000000000103","role":"authenticated"}',true);
SET LOCAL ROLE authenticated;
SELECT is(
  (SELECT count(*)::int FROM public.run_of_show_copy_sources('a05c0000-0000-4000-8000-000000004004')),
  0, 'a booked artist sees no sources');
RESET ROLE;

SELECT set_config('request.jwt.claims','{"sub":"a05c0000-0000-4000-8000-000000000104","role":"authenticated"}',true);
SET LOCAL ROLE authenticated;
SELECT is(
  (SELECT count(*)::int FROM public.run_of_show_copy_sources('a05c0000-0000-4000-8000-000000004004')),
  0, 'a member of another org sees no sources');
RESET ROLE;

-- ── 3. Source refusals before anything is written ───────────────────────────
SELECT set_config('request.jwt.claims','{"sub":"a05c0000-0000-4000-8000-000000000101","role":"authenticated"}',true);
SET LOCAL ROLE authenticated;
SELECT throws_ok(
  $$ SELECT public.copy_run_of_show('a05c0000-0000-4000-8000-000000004007', 'a05c0000-0000-4000-8000-000000007011') $$,
  '22023', 'run_of_show_copy_source_not_found', 'a sheet of another show in the same org is not a source');
SELECT throws_ok(
  $$ SELECT public.copy_run_of_show('a05c0000-0000-4000-8000-000000004007', 'a05c0000-0000-4000-8000-000000007012') $$,
  '22023', 'run_of_show_copy_source_not_found', 'a sheet of another org is not a source');
SELECT throws_ok(
  $$ SELECT public.copy_run_of_show('a05c0000-0000-4000-8000-000000004007', 'a05c0000-0000-4000-8000-000000009999') $$,
  '22023', 'run_of_show_copy_source_not_found', 'an unknown sheet id is not a source');
SELECT is(
  (SELECT count(*)::int FROM public.run_of_show_sheets WHERE show_date_id = 'a05c0000-0000-4000-8000-000000004007'),
  0, 'a refused source creates no target sheet');

-- ── 4. Copy into a date without a sheet ─────────────────────────────────────
INSERT INTO ros_ids VALUES (1, public.copy_run_of_show('a05c0000-0000-4000-8000-000000004004', 'a05c0000-0000-4000-8000-000000007002'));
SELECT is(
  (SELECT id FROM ros_ids WHERE n = 1),
  (SELECT id FROM public.run_of_show_sheets WHERE show_date_id = 'a05c0000-0000-4000-8000-000000004004'),
  'copy creates the target sheet and returns its id');
SELECT is(
  (SELECT columns FROM public.run_of_show_sheets WHERE id = (SELECT id FROM ros_ids WHERE n = 1)),
  (SELECT columns FROM public.run_of_show_sheets WHERE id = 'a05c0000-0000-4000-8000-000000007002'),
  'the target has exactly the source columns (keys, labels, widths, visibility, order)');
SELECT is(
  (SELECT jsonb_agg(jsonb_build_object('position', position, 'kind', kind, 'title', title,
                                       'duration_seconds', duration_seconds, 'cells', cells) ORDER BY position)
     FROM public.run_of_show_rows WHERE sheet_id = (SELECT id FROM ros_ids WHERE n = 1)),
  (SELECT jsonb_agg(jsonb_build_object('position', position, 'kind', kind, 'title', title,
                                       'duration_seconds', duration_seconds, 'cells', cells) ORDER BY position)
     FROM public.run_of_show_rows WHERE sheet_id = 'a05c0000-0000-4000-8000-000000007002'),
  'the target rows equal the source rows on position, kind, title, duration and cells');
SELECT is(
  (SELECT array_agg(r.position::text || ':' || ra.artist_id::text ORDER BY r.position, ra.artist_id)
     FROM public.run_of_show_row_artists ra JOIN public.run_of_show_rows r ON r.id = ra.row_id
    WHERE r.sheet_id = (SELECT id FROM ros_ids WHERE n = 1)),
  ARRAY['1:a05c0000-0000-4000-8000-000000005001', '1:a05c0000-0000-4000-8000-000000005002'],
  'both artist links are copied onto the same row, booked on the target or not');
SELECT is(
  (SELECT copied_from_sheet_id FROM public.run_of_show_sheets WHERE id = (SELECT id FROM ros_ids WHERE n = 1)),
  'a05c0000-0000-4000-8000-000000007002'::uuid, 'copied_from_sheet_id records the source sheet');
SELECT ok(
  (SELECT count(*) FROM public.run_of_show_rows WHERE sheet_id = (SELECT id FROM ros_ids WHERE n = 1)
      AND id IN ('a05c0000-0000-4000-8000-000000008021','a05c0000-0000-4000-8000-000000008022','a05c0000-0000-4000-8000-000000008023')) = 0,
  'the copied rows are new rows, not the source rows');
RESET ROLE;
SELECT is(
  (SELECT row(
     (SELECT columns FROM public.run_of_show_sheets WHERE id = 'a05c0000-0000-4000-8000-000000007002'),
     (SELECT jsonb_agg(jsonb_build_object('id', id, 'position', position, 'title', title, 'cells', cells) ORDER BY id)
        FROM public.run_of_show_rows WHERE sheet_id = 'a05c0000-0000-4000-8000-000000007002'),
     (SELECT jsonb_agg(ra.id ORDER BY ra.id) FROM public.run_of_show_row_artists ra
        JOIN public.run_of_show_rows r ON r.id = ra.row_id
       WHERE r.sheet_id = 'a05c0000-0000-4000-8000-000000007002'))::text),
  (SELECT row(columns, rows, links)::text FROM ros_src_before),
  'the source sheet is unchanged');

-- ── 5. Copy into an existing empty sheet ────────────────────────────────────
SET LOCAL ROLE authenticated;
SELECT is(
  public.copy_run_of_show('a05c0000-0000-4000-8000-000000004009', 'a05c0000-0000-4000-8000-000000007002'),
  'a05c0000-0000-4000-8000-000000007009'::uuid, 'copy into an empty sheet keeps the existing sheet id');
SELECT is(
  (SELECT count(*)::int FROM public.run_of_show_rows WHERE sheet_id = 'a05c0000-0000-4000-8000-000000007009'),
  3, 'the empty sheet now holds the copied rows');

-- Sparse source positions survive, and the links land on the row at the same position.
INSERT INTO ros_ids VALUES (2, public.copy_run_of_show('a05c0000-0000-4000-8000-000000004015', 'a05c0000-0000-4000-8000-000000007017'));
SELECT is(
  (SELECT array_agg(position::text || ':' || title ORDER BY position)
     FROM public.run_of_show_rows WHERE sheet_id = (SELECT id FROM ros_ids WHERE n = 2)),
  ARRAY['0:Sparse first','5:Sparse middle','9:Sparse last'],
  'the target rows keep the sparse source positions (0, 5, 9)');
SELECT is(
  (SELECT array_agg(r.position::text || ':' || r.title || ':' || ra.artist_id::text ORDER BY r.position, ra.artist_id)
     FROM public.run_of_show_row_artists ra JOIN public.run_of_show_rows r ON r.id = ra.row_id
    WHERE r.sheet_id = (SELECT id FROM ros_ids WHERE n = 2)),
  ARRAY['5:Sparse middle:a05c0000-0000-4000-8000-000000005002'],
  'the link sits on the copied middle row and nowhere else');

-- ── 6. Never overwrite silently; replace on request ─────────────────────────
SELECT throws_ok(
  $$ SELECT public.copy_run_of_show('a05c0000-0000-4000-8000-000000004004', 'a05c0000-0000-4000-8000-000000007001') $$,
  '22023', 'run_of_show_copy_target_not_empty', 'a target with rows is refused without p_replace');
SELECT is(
  (SELECT array_agg(title ORDER BY position) FROM public.run_of_show_rows WHERE sheet_id = (SELECT id FROM ros_ids WHERE n = 1)),
  ARRAY['Act one','Opening','Doors close'], 'the refused copy leaves the target rows unchanged');
SELECT throws_ok(
  $$ SELECT public.copy_run_of_show('a05c0000-0000-4000-8000-000000004004', (SELECT id FROM ros_ids WHERE n = 1), true) $$,
  '22023', 'run_of_show_copy_same_sheet', 'the target sheet itself is not a source');
SELECT throws_ok(
  $$ SELECT public.copy_run_of_show('a05c0000-0000-4000-8000-000000004004', 'a05c0000-0000-4000-8000-000000007012', true) $$,
  '22023', 'run_of_show_copy_source_not_found', 'replace with a source of another org is refused');
SELECT is(
  (SELECT array_agg(title ORDER BY position) FROM public.run_of_show_rows WHERE sheet_id = (SELECT id FROM ros_ids WHERE n = 1)),
  ARRAY['Act one','Opening','Doors close'], 'every check runs before the delete: the target rows are untouched');
SELECT throws_ok(
  $$ SELECT public.copy_run_of_show('a05c0000-0000-4000-8000-000000004004', 'a05c0000-0000-4000-8000-000000007006', true) $$,
  '22023', 'run_of_show_copy_source_empty', 'replace from a sheet with zero rows is refused');
SELECT is(
  (SELECT array_agg(title ORDER BY position) FROM public.run_of_show_rows WHERE sheet_id = (SELECT id FROM ros_ids WHERE n = 1)),
  ARRAY['Act one','Opening','Doors close'], 'a refused empty-source replace leaves the target rows in place');
SELECT throws_ok(
  $$ SELECT public.copy_run_of_show('a05c0000-0000-4000-8000-000000004013', 'a05c0000-0000-4000-8000-000000007006') $$,
  '22023', 'run_of_show_copy_source_empty', 'copy from a sheet with zero rows into a new date is refused (no sheet is created, see section 8)');

SELECT is(
  public.copy_run_of_show('a05c0000-0000-4000-8000-000000004004', 'a05c0000-0000-4000-8000-000000007001', true),
  (SELECT id FROM ros_ids WHERE n = 1), 'replace keeps the target sheet id');
SELECT is(
  (SELECT jsonb_agg(jsonb_build_object('position', position, 'kind', kind, 'title', title,
                                       'duration_seconds', duration_seconds, 'cells', cells) ORDER BY position)
     FROM public.run_of_show_rows WHERE sheet_id = (SELECT id FROM ros_ids WHERE n = 1)),
  (SELECT jsonb_agg(jsonb_build_object('position', position, 'kind', kind, 'title', title,
                                       'duration_seconds', duration_seconds, 'cells', cells) ORDER BY position)
     FROM public.run_of_show_rows WHERE sheet_id = 'a05c0000-0000-4000-8000-000000007001'),
  'after replace the target holds exactly the D1 rows');
SELECT is(
  (SELECT count(*)::int FROM public.run_of_show_row_artists ra JOIN public.run_of_show_rows r ON r.id = ra.row_id
    WHERE r.sheet_id = (SELECT id FROM ros_ids WHERE n = 1)),
  0, 'after replace no link of the old rows is left');
SELECT ok(
  (SELECT columns = (SELECT columns FROM public.run_of_show_sheets WHERE id = 'a05c0000-0000-4000-8000-000000007001')
          AND copied_from_sheet_id = 'a05c0000-0000-4000-8000-000000007001'
     FROM public.run_of_show_sheets WHERE id = (SELECT id FROM ros_ids WHERE n = 1)),
  'after replace the target has the D1 columns and records D1 as its source');
RESET ROLE;

-- ── 7. All or nothing: a failure after the delete rolls back with it ────────
-- NOT VALID, because the D5 source row already violates it; the D1 titles pass.
ALTER TABLE public.run_of_show_rows
  ADD CONSTRAINT ros_copy_test_title CHECK (title <> 'Forbidden title') NOT VALID;
SET LOCAL ROLE authenticated;
SELECT throws_ok(
  $$ SELECT public.copy_run_of_show('a05c0000-0000-4000-8000-000000004004', 'a05c0000-0000-4000-8000-000000007005', true) $$,
  '23514', NULL, 'a replace that fails while inserting the new rows raises');
SELECT is(
  (SELECT array_agg(title ORDER BY position) FROM public.run_of_show_rows WHERE sheet_id = (SELECT id FROM ros_ids WHERE n = 1)),
  ARRAY['D1 first','D1 second'], 'the failed replace leaves the target with its original rows');
SELECT is(
  (SELECT copied_from_sheet_id FROM public.run_of_show_sheets WHERE id = (SELECT id FROM ros_ids WHERE n = 1)),
  'a05c0000-0000-4000-8000-000000007001'::uuid, 'the failed replace leaves the provenance unchanged');
RESET ROLE;
ALTER TABLE public.run_of_show_rows DROP CONSTRAINT ros_copy_test_title;

-- ── 8. Who may copy ─────────────────────────────────────────────────────────
SELECT set_config('request.jwt.claims','{"sub":"a05c0000-0000-4000-8000-000000000102","role":"authenticated"}',true);
SET LOCAL ROLE authenticated;
SELECT lives_ok(
  $$ SELECT public.copy_run_of_show('a05c0000-0000-4000-8000-000000004008', 'a05c0000-0000-4000-8000-000000007001') $$,
  'a producer with producer_can_edit_run_of_show copies');
SELECT is(
  (SELECT count(*)::int FROM public.run_of_show_rows r JOIN public.run_of_show_sheets s ON s.id = r.sheet_id
    WHERE s.show_date_id = 'a05c0000-0000-4000-8000-000000004008'),
  2, 'the producer copy wrote the rows');
RESET ROLE;

SET session_replication_role = replica;
UPDATE public.org_capabilities SET enabled = false
 WHERE org_id = 'a05c0000-0000-4000-8000-000000002001' AND capability = 'producer_can_edit_run_of_show';
SET session_replication_role = DEFAULT;
SET LOCAL ROLE authenticated;
SELECT throws_ok(
  $$ SELECT public.copy_run_of_show('a05c0000-0000-4000-8000-000000004013', 'a05c0000-0000-4000-8000-000000007001') $$,
  '42501', 'run_of_show_forbidden', 'a producer without the right gets 42501');
RESET ROLE;

SELECT set_config('request.jwt.claims','{"sub":"a05c0000-0000-4000-8000-000000000103","role":"authenticated"}',true);
SET LOCAL ROLE authenticated;
SELECT throws_ok(
  $$ SELECT public.copy_run_of_show('a05c0000-0000-4000-8000-000000004013', 'a05c0000-0000-4000-8000-000000007001') $$,
  '42501', 'run_of_show_forbidden', 'a booked artist gets 42501');
RESET ROLE;

SELECT set_config('request.jwt.claims','{"sub":"a05c0000-0000-4000-8000-000000000104","role":"authenticated"}',true);
SET LOCAL ROLE authenticated;
SELECT throws_ok(
  $$ SELECT public.copy_run_of_show('a05c0000-0000-4000-8000-000000004013', 'a05c0000-0000-4000-8000-000000007001') $$,
  '42501', 'run_of_show_forbidden', 'a member of another org gets 42501');
SELECT throws_ok(
  $$ SELECT public.copy_run_of_show('a05c0000-0000-4000-8000-000000004013', 'a05c0000-0000-4000-8000-000000007012') $$,
  '42501', 'run_of_show_forbidden', 'a member of another org gets 42501 even with a source of their own org');
RESET ROLE;

SET session_replication_role = replica;
UPDATE public.org_entitlements SET enabled = false
 WHERE org_id = 'a05c0000-0000-4000-8000-000000002001' AND feature = 'run_of_show';
SET session_replication_role = DEFAULT;
SELECT set_config('request.jwt.claims','{"sub":"a05c0000-0000-4000-8000-000000000101","role":"authenticated"}',true);
SET LOCAL ROLE authenticated;
SELECT throws_ok(
  $$ SELECT public.copy_run_of_show('a05c0000-0000-4000-8000-000000004013', 'a05c0000-0000-4000-8000-000000007001') $$,
  '42501', 'run_of_show_forbidden', 'an admin gets 42501 while the run_of_show entitlement is off');
SELECT is(
  (SELECT count(*)::int FROM public.run_of_show_copy_sources('a05c0000-0000-4000-8000-000000004004')),
  0, 'an admin sees no sources while the run_of_show entitlement is off');
RESET ROLE;
SET session_replication_role = replica;
UPDATE public.org_entitlements SET enabled = true
 WHERE org_id = 'a05c0000-0000-4000-8000-000000002001' AND feature = 'run_of_show';
SET session_replication_role = DEFAULT;

SELECT is(
  (SELECT count(*)::int FROM public.run_of_show_sheets WHERE show_date_id = 'a05c0000-0000-4000-8000-000000004013'),
  0, 'no refused call created a sheet');
SELECT is(
  (SELECT count(*)::int FROM public.run_of_show_rows r JOIN public.run_of_show_sheets s ON s.id = r.sheet_id
    WHERE s.show_date_id = 'a05c0000-0000-4000-8000-000000004013'),
  0, 'no refused call created a row');

-- ── 9. Sample org: the existing guard refuses ───────────────────────────────
SELECT set_config('request.jwt.claims','{"sub":"a05c0000-0000-4000-8000-000000000105","role":"authenticated"}',true);
SET LOCAL ROLE authenticated;
SELECT throws_ok(
  $$ SELECT public.copy_run_of_show('a05c0000-0000-4000-8000-000000004052', 'a05c0000-0000-4000-8000-000000007051') $$,
  'P0001', 'sample_read_only', 'a copy in a sample org is refused by the sample guard');
RESET ROLE;
SELECT is(
  (SELECT count(*)::int FROM public.run_of_show_sheets WHERE show_date_id = 'a05c0000-0000-4000-8000-000000004052'),
  0, 'the refused sample copy created no sheet');

SELECT * FROM finish();
ROLLBACK;
