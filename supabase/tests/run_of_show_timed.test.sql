-- Run of show: leave out of timing and the date card summaries (the run_of_show_timed
-- migration):
--   * run_of_show_rows.timed: boolean, not null, default true; only an item can be false
--   * set_run_of_show_row_timed: flips an item, refuses a section, a note and NULL, and
--     gives 42501 to a producer without Edit run of show, a booked artist, an unknown row
--     and an admin of another org
--   * set_run_of_show_row_kind: a row that stops being an item gets timed = true, so a
--     later switch back never revives the flag; an item kept as an item keeps it
--   * copy_run_of_show: timed travels with the rows
--   * run_of_show_sheet_summaries: row count, timed total and untimed count per date with
--     a sheet; nothing for a date without one, another org's date, the entitlement off,
--     an unbooked artist, a booked artist with artist access off, or anon; the booked
--     artist gets their own date; at most 500 ids
--
-- UUID legend (test-only, rolled back), prefix a07e0000-0000-4000-8000-:
--   users 0000000001NN: 01 admin A, 02 producer A, 03 booked artist A, 04 unbooked artist A,
--                       05 admin B
--   orgs  00000000200N: 1 A, 2 B
--   shows 00000000300N: 1 A, 2 B
--   dates 0000000040NN: 01 A (sheet, rows; artist 03 booked), 02 A (sheet, zero rows),
--                       03 A (no sheet; the copy target), 04 B (sheet, rows)
--   artists 00000000500N, bookings 00000000600N, sheets 0000000070NN (= date),
--   rows 0000000080NN: on D1 11 section, 12 item 300, 13 item 120, 14 note, 15 item 60;
--                      on D4 41 item 45
BEGIN;
CREATE EXTENSION IF NOT EXISTS pgtap WITH SCHEMA extensions;
SELECT plan(49);

-- ── Fixtures (triggers off) ─────────────────────────────────────────────────
SET session_replication_role = replica;
INSERT INTO auth.users (id, aud, role, email, email_confirmed_at, raw_app_meta_data, raw_user_meta_data, created_at, updated_at) VALUES
  ('a07e0000-0000-4000-8000-000000000101','authenticated','authenticated','rostimed-admin@example.com',now(),'{"provider":"email"}','{}',now(),now()),
  ('a07e0000-0000-4000-8000-000000000102','authenticated','authenticated','rostimed-producer@example.com',now(),'{"provider":"email"}','{}',now(),now()),
  ('a07e0000-0000-4000-8000-000000000103','authenticated','authenticated','rostimed-artist@example.com',now(),'{"provider":"email"}','{}',now(),now()),
  ('a07e0000-0000-4000-8000-000000000104','authenticated','authenticated','rostimed-unbooked@example.com',now(),'{"provider":"email"}','{}',now(),now()),
  ('a07e0000-0000-4000-8000-000000000105','authenticated','authenticated','rostimed-admin-b@example.com',now(),'{"provider":"email"}','{}',now(),now());

INSERT INTO public.organizations (id, name, slug) VALUES
  ('a07e0000-0000-4000-8000-000000002001','RoS Timed Org A','rostimed-org-a'),
  ('a07e0000-0000-4000-8000-000000002002','RoS Timed Org B','rostimed-org-b');

INSERT INTO public.org_memberships (org_id, user_id, role) VALUES
  ('a07e0000-0000-4000-8000-000000002001','a07e0000-0000-4000-8000-000000000101','admin'),
  ('a07e0000-0000-4000-8000-000000002001','a07e0000-0000-4000-8000-000000000102','producer'),
  ('a07e0000-0000-4000-8000-000000002001','a07e0000-0000-4000-8000-000000000103','artist'),
  ('a07e0000-0000-4000-8000-000000002001','a07e0000-0000-4000-8000-000000000104','artist'),
  ('a07e0000-0000-4000-8000-000000002002','a07e0000-0000-4000-8000-000000000105','admin');

INSERT INTO public.org_entitlements (org_id, feature, enabled) VALUES
  ('a07e0000-0000-4000-8000-000000002001','run_of_show',true),
  ('a07e0000-0000-4000-8000-000000002002','run_of_show',true);

INSERT INTO public.shows (id, org_id, program) VALUES
  ('a07e0000-0000-4000-8000-000000003001','a07e0000-0000-4000-8000-000000002001','RoS Timed Show'),
  ('a07e0000-0000-4000-8000-000000003002','a07e0000-0000-4000-8000-000000002002','RoS Timed Show B');

INSERT INTO public.show_dates (id, show_id, date, venue, status, org_id) VALUES
  ('a07e0000-0000-4000-8000-000000004001','a07e0000-0000-4000-8000-000000003001','2026-01-10','Tempodrom','open','a07e0000-0000-4000-8000-000000002001'),
  ('a07e0000-0000-4000-8000-000000004002','a07e0000-0000-4000-8000-000000003001','2026-01-11','Tempodrom','open','a07e0000-0000-4000-8000-000000002001'),
  ('a07e0000-0000-4000-8000-000000004003','a07e0000-0000-4000-8000-000000003001','2026-01-12','Tempodrom','open','a07e0000-0000-4000-8000-000000002001'),
  ('a07e0000-0000-4000-8000-000000004004','a07e0000-0000-4000-8000-000000003002','2026-01-10','Arena','open','a07e0000-0000-4000-8000-000000002002');

INSERT INTO public.artists (id, name, org_id, user_id) VALUES
  ('a07e0000-0000-4000-8000-000000005001','Booked Artist','a07e0000-0000-4000-8000-000000002001','a07e0000-0000-4000-8000-000000000103'),
  ('a07e0000-0000-4000-8000-000000005002','Unbooked Artist','a07e0000-0000-4000-8000-000000002001','a07e0000-0000-4000-8000-000000000104');

-- Artist 5001 is booked on D1 only; 5002 is booked nowhere.
INSERT INTO public.bookings (id, show_date_id, artist_id, status, is_understudy, org_id) VALUES
  ('a07e0000-0000-4000-8000-000000006001','a07e0000-0000-4000-8000-000000004001','a07e0000-0000-4000-8000-000000005001','confirmed',false,'a07e0000-0000-4000-8000-000000002001');
SET session_replication_role = DEFAULT;

-- Sheets and rows as postgres with no JWT subject (the triggers derive org_id).
SELECT set_config('request.jwt.claims', '{}', true);
INSERT INTO public.run_of_show_sheets (id, show_date_id) VALUES
  ('a07e0000-0000-4000-8000-000000007001','a07e0000-0000-4000-8000-000000004001'),
  ('a07e0000-0000-4000-8000-000000007002','a07e0000-0000-4000-8000-000000004002'),
  ('a07e0000-0000-4000-8000-000000007004','a07e0000-0000-4000-8000-000000004004');
INSERT INTO public.run_of_show_rows (id, sheet_id, position, kind, title, duration_seconds) VALUES
  ('a07e0000-0000-4000-8000-000000008011','a07e0000-0000-4000-8000-000000007001',0,'section','Act one',null),
  ('a07e0000-0000-4000-8000-000000008012','a07e0000-0000-4000-8000-000000007001',1,'item','Opening',300),
  ('a07e0000-0000-4000-8000-000000008013','a07e0000-0000-4000-8000-000000007001',2,'item','Walk in music',120),
  ('a07e0000-0000-4000-8000-000000008014','a07e0000-0000-4000-8000-000000007001',3,'note','Doors close',null),
  ('a07e0000-0000-4000-8000-000000008015','a07e0000-0000-4000-8000-000000007001',4,'item','Finale',60),
  ('a07e0000-0000-4000-8000-000000008041','a07e0000-0000-4000-8000-000000007004',0,'item','Other org row',45);

-- ── 1. Structure ────────────────────────────────────────────────────────────
SELECT col_not_null('public', 'run_of_show_rows', 'timed', 'run_of_show_rows.timed is NOT NULL');
SELECT col_default_is('public', 'run_of_show_rows', 'timed', 'true', 'run_of_show_rows.timed defaults to true');
SELECT is(
  (SELECT count(*)::int FROM public.run_of_show_rows
    WHERE sheet_id = 'a07e0000-0000-4000-8000-000000007001' AND timed),
  5, 'rows inserted without timed are timed');
SELECT ok(
  NOT has_function_privilege('anon', 'public.set_run_of_show_row_timed(uuid, boolean)', 'execute')
  AND NOT has_function_privilege('anon', 'public.run_of_show_sheet_summaries(uuid[])', 'execute')
  AND has_function_privilege('authenticated', 'public.set_run_of_show_row_timed(uuid, boolean)', 'execute')
  AND has_function_privilege('authenticated', 'public.run_of_show_sheet_summaries(uuid[])', 'execute'),
  'both RPCs are closed to anon and open to authenticated');
SELECT is(
  (SELECT count(*)::int FROM pg_proc
    WHERE oid IN ('public.set_run_of_show_row_timed(uuid, boolean)'::regprocedure,
                  'public.run_of_show_sheet_summaries(uuid[])'::regprocedure,
                  'public.set_run_of_show_row_kind(uuid, text, int)'::regprocedure,
                  'public.copy_run_of_show(uuid, uuid, boolean)'::regprocedure)
      AND NOT prosecdef),
  4, 'the new and redefined RPCs are SECURITY INVOKER');
SELECT throws_ok(
  $$ UPDATE public.run_of_show_rows SET timed = false WHERE id = 'a07e0000-0000-4000-8000-000000008011' $$,
  '23514', NULL, 'a section can never be left out of timing (check constraint)');

-- ── 2. set_run_of_show_row_timed ────────────────────────────────────────────
SELECT set_config('request.jwt.claims','{"sub":"a07e0000-0000-4000-8000-000000000101","role":"authenticated"}',true);
SET LOCAL ROLE authenticated;
SELECT lives_ok(
  $$ SELECT public.set_run_of_show_row_timed('a07e0000-0000-4000-8000-000000008013', false) $$,
  'an admin leaves an item out of timing');
SELECT is(
  (SELECT timed FROM public.run_of_show_rows WHERE id = 'a07e0000-0000-4000-8000-000000008013'),
  false, 'the item is not timed');
SELECT is(
  (SELECT duration_seconds FROM public.run_of_show_rows WHERE id = 'a07e0000-0000-4000-8000-000000008013'),
  120, 'leaving it out keeps its length');
SELECT lives_ok(
  $$ SELECT public.set_run_of_show_row_timed('a07e0000-0000-4000-8000-000000008012', false) $$,
  'an admin leaves a second item out');
SELECT lives_ok(
  $$ SELECT public.set_run_of_show_row_timed('a07e0000-0000-4000-8000-000000008012', true) $$,
  'an admin counts it in timing again');
SELECT is(
  (SELECT timed FROM public.run_of_show_rows WHERE id = 'a07e0000-0000-4000-8000-000000008012'),
  true, 'the item is timed again');
SELECT throws_ok(
  $$ SELECT public.set_run_of_show_row_timed('a07e0000-0000-4000-8000-000000008011', false) $$,
  '22023', 'run_of_show_timed_not_item', 'a section is refused');
SELECT throws_ok(
  $$ SELECT public.set_run_of_show_row_timed('a07e0000-0000-4000-8000-000000008014', false) $$,
  '22023', 'run_of_show_timed_not_item', 'a note is refused');
SELECT throws_ok(
  $$ SELECT public.set_run_of_show_row_timed('a07e0000-0000-4000-8000-000000008012', null) $$,
  '22023', 'run_of_show_timed_required', 'NULL is refused');
SELECT throws_ok(
  $$ SELECT public.set_run_of_show_row_timed('a07e0000-0000-4000-8000-000000009999', false) $$,
  '42501', 'run_of_show_forbidden', 'an unknown row gets 42501');
SELECT throws_ok(
  $$ SELECT public.set_run_of_show_row_timed('a07e0000-0000-4000-8000-000000008041', false) $$,
  '42501', 'run_of_show_forbidden', 'an admin of org A gets 42501 on a row of org B');
RESET ROLE;

-- A producer without Edit run of show (the viewer without the edit right).
SET session_replication_role = replica;
INSERT INTO public.org_capabilities (org_id, capability, enabled)
VALUES ('a07e0000-0000-4000-8000-000000002001','producer_can_edit_run_of_show',false);
SET session_replication_role = DEFAULT;
SELECT set_config('request.jwt.claims','{"sub":"a07e0000-0000-4000-8000-000000000102","role":"authenticated"}',true);
SET LOCAL ROLE authenticated;
SELECT throws_ok(
  $$ SELECT public.set_run_of_show_row_timed('a07e0000-0000-4000-8000-000000008012', false) $$,
  '42501', 'run_of_show_forbidden', 'a producer without Edit run of show gets 42501');
RESET ROLE;
SET session_replication_role = replica;
DELETE FROM public.org_capabilities
 WHERE org_id = 'a07e0000-0000-4000-8000-000000002001' AND capability = 'producer_can_edit_run_of_show';
SET session_replication_role = DEFAULT;

SELECT set_config('request.jwt.claims','{"sub":"a07e0000-0000-4000-8000-000000000103","role":"authenticated"}',true);
SET LOCAL ROLE authenticated;
SELECT throws_ok(
  $$ SELECT public.set_run_of_show_row_timed('a07e0000-0000-4000-8000-000000008012', false) $$,
  '42501', 'run_of_show_forbidden', 'a booked artist (a reader) gets 42501');
RESET ROLE;

SELECT set_config('request.jwt.claims','{"sub":"a07e0000-0000-4000-8000-000000000105","role":"authenticated"}',true);
SET LOCAL ROLE authenticated;
SELECT throws_ok(
  $$ SELECT public.set_run_of_show_row_timed('a07e0000-0000-4000-8000-000000008012', false) $$,
  '42501', 'run_of_show_forbidden', 'an admin of another org gets 42501');
RESET ROLE;
SELECT is(
  (SELECT timed FROM public.run_of_show_rows WHERE id = 'a07e0000-0000-4000-8000-000000008012'),
  true, 'the refused calls changed nothing');

-- The producer with the default capability may flip.
SELECT set_config('request.jwt.claims','{"sub":"a07e0000-0000-4000-8000-000000000102","role":"authenticated"}',true);
SET LOCAL ROLE authenticated;
SELECT lives_ok(
  $$ SELECT public.set_run_of_show_row_timed('a07e0000-0000-4000-8000-000000008015', false) $$,
  'a producer with Edit run of show leaves an item out');
RESET ROLE;

-- ── 3. set_run_of_show_row_kind resets the flag ─────────────────────────────
SELECT set_config('request.jwt.claims','{"sub":"a07e0000-0000-4000-8000-000000000101","role":"authenticated"}',true);
SET LOCAL ROLE authenticated;
SELECT lives_ok(
  $$ SELECT public.set_run_of_show_row_kind('a07e0000-0000-4000-8000-000000008015', 'section', null) $$,
  'an untimed item becomes a section');
SELECT is(
  (SELECT timed FROM public.run_of_show_rows WHERE id = 'a07e0000-0000-4000-8000-000000008015'),
  true, 'the section is timed');
SELECT lives_ok(
  $$ SELECT public.set_run_of_show_row_kind('a07e0000-0000-4000-8000-000000008015', 'item', 60) $$,
  'the section becomes an item again');
SELECT is(
  (SELECT timed FROM public.run_of_show_rows WHERE id = 'a07e0000-0000-4000-8000-000000008015'),
  true, 'switching back to an item does not revive the old flag');
SELECT lives_ok(
  $$ SELECT public.set_run_of_show_row_kind('a07e0000-0000-4000-8000-000000008013', 'item', 150) $$,
  'an untimed item stays an item with a new length');
SELECT is(
  (SELECT row(timed, duration_seconds)::text FROM public.run_of_show_rows WHERE id = 'a07e0000-0000-4000-8000-000000008013'),
  row(false, 150)::text, 'an item kept as an item keeps its flag');
SELECT lives_ok(
  $$ SELECT public.set_run_of_show_row_timed('a07e0000-0000-4000-8000-000000008013', true) $$,
  'count it in again');
SELECT lives_ok(
  $$ SELECT public.set_run_of_show_row_kind('a07e0000-0000-4000-8000-000000008013', 'item', 120) $$,
  'restore its length');
SELECT lives_ok(
  $$ SELECT public.set_run_of_show_row_timed('a07e0000-0000-4000-8000-000000008013', false) $$,
  'and leave it out again');
RESET ROLE;
-- D1 now: section, item 300 timed, item 120 NOT timed, note, item 60 timed.

-- ── 4. Summaries ────────────────────────────────────────────────────────────
CREATE TEMP TABLE ros_ids AS
  SELECT ARRAY['a07e0000-0000-4000-8000-000000004001','a07e0000-0000-4000-8000-000000004002',
               'a07e0000-0000-4000-8000-000000004003','a07e0000-0000-4000-8000-000000004004',
               null]::uuid[] AS ids;
GRANT SELECT ON ros_ids TO authenticated, anon;

SELECT set_config('request.jwt.claims','{"sub":"a07e0000-0000-4000-8000-000000000101","role":"authenticated"}',true);
SET LOCAL ROLE authenticated;
SELECT is(
  (SELECT array_agg(row(t.show_date_id, t.row_count, t.total_seconds, t.untimed_count)::text ORDER BY t.show_date_id)
     FROM public.run_of_show_sheet_summaries((SELECT ids FROM ros_ids)) t),
  ARRAY[row('a07e0000-0000-4000-8000-000000004001'::uuid, 5, 360, 1)::text,
        row('a07e0000-0000-4000-8000-000000004002'::uuid, 0, 0, 0)::text],
  'admin A: D1 counts every row, sums the timed items and counts the untimed one; D2 has zeros; no row for D3 (no sheet), D4 (org B) or NULL');
SELECT is(
  (SELECT count(*)::int FROM public.run_of_show_sheet_summaries('{}'::uuid[])), 0, 'an empty list returns nothing');
SELECT is(
  (SELECT count(*)::int FROM public.run_of_show_sheet_summaries(null)), 0, 'NULL returns nothing');
SELECT lives_ok(
  $$ SELECT * FROM public.run_of_show_sheet_summaries(
       (SELECT array_agg(gen_random_uuid()) FROM generate_series(1, 500))) $$,
  '500 ids are accepted');
SELECT throws_ok(
  $$ SELECT * FROM public.run_of_show_sheet_summaries(
       (SELECT array_agg(gen_random_uuid()) FROM generate_series(1, 501))) $$,
  '22023', 'run_of_show_too_many_ids', '501 ids are refused');
RESET ROLE;

-- A producer reads the same, even without Edit run of show.
SET session_replication_role = replica;
INSERT INTO public.org_capabilities (org_id, capability, enabled)
VALUES ('a07e0000-0000-4000-8000-000000002001','producer_can_edit_run_of_show',false);
SET session_replication_role = DEFAULT;
SELECT set_config('request.jwt.claims','{"sub":"a07e0000-0000-4000-8000-000000000102","role":"authenticated"}',true);
SET LOCAL ROLE authenticated;
SELECT is(
  (SELECT array_agg(t.show_date_id ORDER BY t.show_date_id)
     FROM public.run_of_show_sheet_summaries((SELECT ids FROM ros_ids)) t),
  ARRAY['a07e0000-0000-4000-8000-000000004001','a07e0000-0000-4000-8000-000000004002']::uuid[],
  'a producer without Edit run of show still gets the summaries of their org');
RESET ROLE;
SET session_replication_role = replica;
DELETE FROM public.org_capabilities
 WHERE org_id = 'a07e0000-0000-4000-8000-000000002001' AND capability = 'producer_can_edit_run_of_show';
SET session_replication_role = DEFAULT;

SELECT set_config('request.jwt.claims','{"sub":"a07e0000-0000-4000-8000-000000000105","role":"authenticated"}',true);
SET LOCAL ROLE authenticated;
SELECT is(
  (SELECT array_agg(row(t.show_date_id, t.row_count, t.total_seconds, t.untimed_count)::text)
     FROM public.run_of_show_sheet_summaries((SELECT ids FROM ros_ids)) t),
  ARRAY[row('a07e0000-0000-4000-8000-000000004004'::uuid, 1, 45, 0)::text],
  'admin B gets only their own date; the ids of org A return nothing');
RESET ROLE;

SELECT set_config('request.jwt.claims','{"sub":"a07e0000-0000-4000-8000-000000000104","role":"authenticated"}',true);
SET LOCAL ROLE authenticated;
SELECT is(
  (SELECT count(*)::int FROM public.run_of_show_sheet_summaries((SELECT ids FROM ros_ids))),
  0, 'an unbooked artist gets nothing');
RESET ROLE;

SELECT set_config('request.jwt.claims','{"sub":"a07e0000-0000-4000-8000-000000000103","role":"authenticated"}',true);
SET LOCAL ROLE authenticated;
SELECT is(
  (SELECT array_agg(row(t.show_date_id, t.row_count, t.total_seconds, t.untimed_count)::text)
     FROM public.run_of_show_sheet_summaries((SELECT ids FROM ros_ids)) t),
  ARRAY[row('a07e0000-0000-4000-8000-000000004001'::uuid, 5, 360, 1)::text],
  'a booked artist with artist access gets the date they are booked on, and only that one');
RESET ROLE;

-- Artist access off: the booked artist gets nothing.
SET session_replication_role = replica;
INSERT INTO public.app_settings (org_id, key, value)
VALUES ('a07e0000-0000-4000-8000-000000002001','run_of_show_artist_access','false');
SET session_replication_role = DEFAULT;
SELECT set_config('request.jwt.claims','{"sub":"a07e0000-0000-4000-8000-000000000103","role":"authenticated"}',true);
SET LOCAL ROLE authenticated;
SELECT is(
  (SELECT count(*)::int FROM public.run_of_show_sheet_summaries((SELECT ids FROM ros_ids))),
  0, 'a booked artist gets nothing while artist access is off');
RESET ROLE;
SET session_replication_role = replica;
DELETE FROM public.app_settings
 WHERE org_id = 'a07e0000-0000-4000-8000-000000002001' AND key = 'run_of_show_artist_access';
SET session_replication_role = DEFAULT;

-- Entitlement off: nothing, for the admin too (the admin read policy ignores it).
SET session_replication_role = replica;
UPDATE public.org_entitlements SET enabled = false
 WHERE org_id = 'a07e0000-0000-4000-8000-000000002001' AND feature = 'run_of_show';
SET session_replication_role = DEFAULT;
SELECT set_config('request.jwt.claims','{"sub":"a07e0000-0000-4000-8000-000000000101","role":"authenticated"}',true);
SET LOCAL ROLE authenticated;
SELECT is(
  (SELECT count(*)::int FROM public.run_of_show_sheets WHERE org_id = 'a07e0000-0000-4000-8000-000000002001'),
  2, 'precondition: with the entitlement off the admin still reads both sheets');
SELECT is(
  (SELECT count(*)::int FROM public.run_of_show_sheet_summaries((SELECT ids FROM ros_ids))),
  0, 'with the entitlement off the admin gets no summaries');
RESET ROLE;
SET session_replication_role = replica;
UPDATE public.org_entitlements SET enabled = true
 WHERE org_id = 'a07e0000-0000-4000-8000-000000002001' AND feature = 'run_of_show';
SET session_replication_role = DEFAULT;

-- anon: no execute right at all.
SELECT set_config('request.jwt.claims','{"role":"anon"}',true);
SET LOCAL ROLE anon;
SELECT throws_ok(
  $$ SELECT * FROM public.run_of_show_sheet_summaries((SELECT ids FROM ros_ids)) $$,
  '42501', NULL, 'anon cannot call the summaries');
SELECT throws_ok(
  $$ SELECT public.set_run_of_show_row_timed('a07e0000-0000-4000-8000-000000008012', false) $$,
  '42501', NULL, 'anon cannot call set_run_of_show_row_timed');
RESET ROLE;

-- ── 5. Copy carries the flag ────────────────────────────────────────────────
SELECT set_config('request.jwt.claims','{"sub":"a07e0000-0000-4000-8000-000000000101","role":"authenticated"}',true);
SET LOCAL ROLE authenticated;
SELECT lives_ok(
  $$ SELECT public.copy_run_of_show('a07e0000-0000-4000-8000-000000004003', 'a07e0000-0000-4000-8000-000000007001') $$,
  'an admin copies D1 onto D3');
SELECT is(
  (SELECT array_agg(row(r.position, r.kind, r.timed)::text ORDER BY r.position)
     FROM public.run_of_show_rows r JOIN public.run_of_show_sheets s ON s.id = r.sheet_id
    WHERE s.show_date_id = 'a07e0000-0000-4000-8000-000000004003'),
  (SELECT array_agg(row(r.position, r.kind, r.timed)::text ORDER BY r.position)
     FROM public.run_of_show_rows r WHERE r.sheet_id = 'a07e0000-0000-4000-8000-000000007001'),
  'the copy carries timed row by row');
SELECT is(
  (SELECT count(*)::int FROM public.run_of_show_rows r JOIN public.run_of_show_sheets s ON s.id = r.sheet_id
    WHERE s.show_date_id = 'a07e0000-0000-4000-8000-000000004003' AND NOT r.timed),
  1, 'the copied untimed item is still left out');
SELECT is(
  (SELECT row(t.row_count, t.total_seconds, t.untimed_count)::text
     FROM public.run_of_show_sheet_summaries(ARRAY['a07e0000-0000-4000-8000-000000004003']::uuid[]) t),
  row(5, 360, 1)::text, 'the copied date summarizes like its source');
RESET ROLE;

SELECT * FROM finish();
ROLLBACK;
