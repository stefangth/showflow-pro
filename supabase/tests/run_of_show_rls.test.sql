-- Run of show foundation (20261215132624_run_of_show_schema.sql): tables, RLS, the
-- run_of_show entitlement and producer_can_edit_run_of_show capability gates, the
-- booked-artist read path, the same-org and sample guards, the sheet version and lock
-- trigger, the RPCs, the table limits and the show date delete guard.
--
-- Concurrency: two-connection cases (two editors on one row, a title edit racing a
-- column removal) cannot run inside one pgTAP transaction and the repo has no dblink
-- harness. They are covered here by their sequential semantics plus a structural check
-- that every multi-row RPC locks the rows before the sheet (the order PostgreSQL itself
-- uses for a plain UPDATE, which locks the target row before its BEFORE triggers run).
--
-- UUID legend (test-only, rolled back), prefix a05e0000-0000-4000-8000-:
--   users 0000000001NN: 01 admin A, 02 producer A, 03 booked artist (confirmed),
--                       04 artist with a suggested offer, 05 admin B,
--                       07 artist member of A with no artist record, 08 super-admin
--   orgs  00000000200N: 1 A, 2 B, 3 X (deleted by delete_org), 4 demo, 5 sample
--   shows 00000000300N, dates 00000000400N, artists 00000000500N, bookings 00000000600N,
--   sheets 00000000700N, rows 00000000800N, share links 00000000900N
BEGIN;
CREATE EXTENSION IF NOT EXISTS pgtap WITH SCHEMA extensions;
SELECT plan(87);

-- ── Fixtures (triggers off) ─────────────────────────────────────────────────
SET session_replication_role = replica;
INSERT INTO auth.users (id, aud, role, email, email_confirmed_at, raw_app_meta_data, raw_user_meta_data, created_at, updated_at) VALUES
  ('a05e0000-0000-4000-8000-000000000101','authenticated','authenticated','ros-admin@example.com',now(),'{"provider":"email"}','{}',now(),now()),
  ('a05e0000-0000-4000-8000-000000000102','authenticated','authenticated','ros-producer@example.com',now(),'{"provider":"email"}','{}',now(),now()),
  ('a05e0000-0000-4000-8000-000000000103','authenticated','authenticated','ros-booked@example.com',now(),'{"provider":"email"}','{}',now(),now()),
  ('a05e0000-0000-4000-8000-000000000104','authenticated','authenticated','ros-suggested@example.com',now(),'{"provider":"email"}','{}',now(),now()),
  ('a05e0000-0000-4000-8000-000000000105','authenticated','authenticated','ros-admin-b@example.com',now(),'{"provider":"email"}','{}',now(),now()),
  ('a05e0000-0000-4000-8000-000000000107','authenticated','authenticated','ros-other@example.com',now(),'{"provider":"email"}','{}',now(),now()),
  ('a05e0000-0000-4000-8000-000000000108','authenticated','authenticated','ros-super@example.com',now(),'{"provider":"email"}','{}',now(),now());

INSERT INTO public.platform_admins (user_id) VALUES ('a05e0000-0000-4000-8000-000000000108');

INSERT INTO public.organizations (id, name, slug) VALUES
  ('a05e0000-0000-4000-8000-000000002001','RoS Org A','ros-org-a'),
  ('a05e0000-0000-4000-8000-000000002002','RoS Org B','ros-org-b'),
  ('a05e0000-0000-4000-8000-000000002003','RoS Org X','ros-org-x');
INSERT INTO public.organizations (id, name, slug, status, is_demo) VALUES
  ('a05e0000-0000-4000-8000-000000002004','RoS Demo','ros-demo','active',true);

INSERT INTO public.org_memberships (org_id, user_id, role) VALUES
  ('a05e0000-0000-4000-8000-000000002001','a05e0000-0000-4000-8000-000000000101','admin'),
  ('a05e0000-0000-4000-8000-000000002001','a05e0000-0000-4000-8000-000000000102','producer'),
  ('a05e0000-0000-4000-8000-000000002001','a05e0000-0000-4000-8000-000000000103','artist'),
  ('a05e0000-0000-4000-8000-000000002001','a05e0000-0000-4000-8000-000000000104','artist'),
  ('a05e0000-0000-4000-8000-000000002001','a05e0000-0000-4000-8000-000000000107','artist'),
  ('a05e0000-0000-4000-8000-000000002002','a05e0000-0000-4000-8000-000000000105','admin');

INSERT INTO public.org_entitlements (org_id, feature, enabled) VALUES
  ('a05e0000-0000-4000-8000-000000002001','run_of_show',true),
  ('a05e0000-0000-4000-8000-000000002002','run_of_show',true);

INSERT INTO public.shows (id, org_id, program) VALUES
  ('a05e0000-0000-4000-8000-000000003001','a05e0000-0000-4000-8000-000000002001','RoS Show'),
  ('a05e0000-0000-4000-8000-000000003002','a05e0000-0000-4000-8000-000000002001','RoS Show Two'),
  ('a05e0000-0000-4000-8000-000000003003','a05e0000-0000-4000-8000-000000002003','RoS Show X'),
  ('a05e0000-0000-4000-8000-000000003004','a05e0000-0000-4000-8000-000000002004','RoS Show Demo');

INSERT INTO public.show_dates (id, show_id, date, org_id) VALUES
  ('a05e0000-0000-4000-8000-000000004001','a05e0000-0000-4000-8000-000000003001','2099-03-01','a05e0000-0000-4000-8000-000000002001'),
  ('a05e0000-0000-4000-8000-000000004002','a05e0000-0000-4000-8000-000000003001','2099-03-02','a05e0000-0000-4000-8000-000000002001'),
  ('a05e0000-0000-4000-8000-000000004003','a05e0000-0000-4000-8000-000000003001','2099-03-03','a05e0000-0000-4000-8000-000000002001'),
  ('a05e0000-0000-4000-8000-000000004004','a05e0000-0000-4000-8000-000000003002','2099-03-04','a05e0000-0000-4000-8000-000000002001'),
  ('a05e0000-0000-4000-8000-000000004005','a05e0000-0000-4000-8000-000000003001','2099-03-05','a05e0000-0000-4000-8000-000000002001'),
  ('a05e0000-0000-4000-8000-000000004006','a05e0000-0000-4000-8000-000000003003','2099-03-06','a05e0000-0000-4000-8000-000000002003'),
  ('a05e0000-0000-4000-8000-000000004007','a05e0000-0000-4000-8000-000000003004','2099-03-07','a05e0000-0000-4000-8000-000000002004');

INSERT INTO public.artists (id, name, org_id, user_id) VALUES
  ('a05e0000-0000-4000-8000-000000005001','Booked Artist','a05e0000-0000-4000-8000-000000002001','a05e0000-0000-4000-8000-000000000103'),
  ('a05e0000-0000-4000-8000-000000005002','Offered Artist','a05e0000-0000-4000-8000-000000002001','a05e0000-0000-4000-8000-000000000104'),
  ('a05e0000-0000-4000-8000-000000005003','Third Artist','a05e0000-0000-4000-8000-000000002001',null),
  ('a05e0000-0000-4000-8000-000000005004','Other Org Artist','a05e0000-0000-4000-8000-000000002002',null);

INSERT INTO public.bookings (id, show_date_id, artist_id, status, is_understudy, org_id) VALUES
  ('a05e0000-0000-4000-8000-000000006001','a05e0000-0000-4000-8000-000000004001','a05e0000-0000-4000-8000-000000005001','confirmed',false,'a05e0000-0000-4000-8000-000000002001'),
  ('a05e0000-0000-4000-8000-000000006002','a05e0000-0000-4000-8000-000000004001','a05e0000-0000-4000-8000-000000005002','suggested',false,'a05e0000-0000-4000-8000-000000002001');
SET session_replication_role = DEFAULT;

-- Sample org fixtures need the write switch (the guard refuses them otherwise).
SELECT set_config('showflow.sample_write', 'on', true);
INSERT INTO public.organizations (id, name, slug, sample_kind, sample_lang) VALUES
  ('a05e0000-0000-4000-8000-000000002005','RoS Sample','ros-sample-test','production','en');
INSERT INTO public.sample_state (org_id, artist_user_id, artist_name) VALUES
  ('a05e0000-0000-4000-8000-000000002005', null, 'Lena Hoffmann');
INSERT INTO public.shows (id, org_id, program) VALUES
  ('a05e0000-0000-4000-8000-000000003005','a05e0000-0000-4000-8000-000000002005','RoS Show Sample');
INSERT INTO public.show_dates (id, show_id, date, org_id) VALUES
  ('a05e0000-0000-4000-8000-000000004008','a05e0000-0000-4000-8000-000000003005','2099-03-08','a05e0000-0000-4000-8000-000000002005');
INSERT INTO public.artists (id, name, org_id) VALUES
  ('a05e0000-0000-4000-8000-000000005005','Sample Artist','a05e0000-0000-4000-8000-000000002005'),
  ('a05e0000-0000-4000-8000-000000005006','Sample Artist Two','a05e0000-0000-4000-8000-000000002005');
INSERT INTO public.run_of_show_sheets (id, show_date_id) VALUES
  ('a05e0000-0000-4000-8000-000000007008','a05e0000-0000-4000-8000-000000004008');
INSERT INTO public.run_of_show_rows (id, sheet_id, position, kind, title, duration_seconds) VALUES
  ('a05e0000-0000-4000-8000-000000008008','a05e0000-0000-4000-8000-000000007008',0,'item','Sample row',60);
INSERT INTO public.run_of_show_row_artists (row_id, artist_id) VALUES
  ('a05e0000-0000-4000-8000-000000008008','a05e0000-0000-4000-8000-000000005005');
INSERT INTO public.run_of_show_share_links (id, sheet_id) VALUES
  ('a05e0000-0000-4000-8000-000000009008','a05e0000-0000-4000-8000-000000007008');
SELECT set_config('showflow.sample_write', 'off', true);

-- Populated sheets for the delete guard and the bulk deleters (as postgres; the
-- org_id derivation trigger fills org_id).
INSERT INTO public.run_of_show_sheets (id, show_date_id) VALUES
  ('a05e0000-0000-4000-8000-000000007002','a05e0000-0000-4000-8000-000000004002'),
  ('a05e0000-0000-4000-8000-000000007003','a05e0000-0000-4000-8000-000000004003'),
  ('a05e0000-0000-4000-8000-000000007004','a05e0000-0000-4000-8000-000000004004'),
  ('a05e0000-0000-4000-8000-000000007005','a05e0000-0000-4000-8000-000000004005'),
  ('a05e0000-0000-4000-8000-000000007006','a05e0000-0000-4000-8000-000000004006'),
  ('a05e0000-0000-4000-8000-000000007007','a05e0000-0000-4000-8000-000000004007');
INSERT INTO public.run_of_show_rows (id, sheet_id, position, kind, title, duration_seconds) VALUES
  ('a05e0000-0000-4000-8000-000000008004','a05e0000-0000-4000-8000-000000007003',0,'item','Kept',60),
  ('a05e0000-0000-4000-8000-000000008005','a05e0000-0000-4000-8000-000000007004',0,'item','Kept',60),
  ('a05e0000-0000-4000-8000-000000008006','a05e0000-0000-4000-8000-000000007006',0,'item','Org X row',60),
  ('a05e0000-0000-4000-8000-000000008007','a05e0000-0000-4000-8000-000000007007',0,'item','Demo row',60);

-- ── 1. Structure ────────────────────────────────────────────────────────────
SELECT is(
  (SELECT count(*)::int FROM pg_class
    WHERE oid IN ('public.run_of_show_sheets'::regclass, 'public.run_of_show_rows'::regclass,
                  'public.run_of_show_row_artists'::regclass, 'public.run_of_show_share_links'::regclass)
      AND relrowsecurity),
  4, 'RLS is enabled on all four run of show tables');
SELECT is(
  (SELECT count(*)::int FROM pg_trigger
    WHERE tgname = 'zz_sample_readonly_guard' AND NOT tgisinternal
      AND tgrelid IN ('public.run_of_show_sheets'::regclass, 'public.run_of_show_rows'::regclass,
                      'public.run_of_show_row_artists'::regclass, 'public.run_of_show_share_links'::regclass)),
  4, 'zz_sample_readonly_guard is attached to all four tables');
SELECT is(
  (SELECT count(*)::int FROM pg_policies
    WHERE schemaname = 'public' AND policyname = 'org_isolation' AND permissive = 'RESTRICTIVE'
      AND tablename IN ('run_of_show_sheets','run_of_show_rows','run_of_show_row_artists','run_of_show_share_links')),
  4, 'RESTRICTIVE org_isolation on all four tables');
-- Share links left the publication in 20261215150153_run_of_show_review_fixes.sql (live
-- tokens, no subscriber); see run_of_show_review_fixes.test.sql.
SELECT is(
  (SELECT count(*)::int FROM pg_publication_tables
    WHERE pubname = 'supabase_realtime' AND schemaname = 'public'
      AND tablename IN ('run_of_show_sheets','run_of_show_rows','run_of_show_row_artists','run_of_show_share_links')),
  3, 'sheets, rows and row artists are in the supabase_realtime publication');
SELECT ok(public.is_feature_enabled('a05e0000-0000-4000-8000-000000002003', 'run_of_show') = false,
  'run_of_show ships dark: off for an org with no entitlement row');
SELECT ok(public.capability_default('producer_can_edit_run_of_show'),
  'producer_can_edit_run_of_show defaults on');

-- ── 2. A producer builds a sheet ────────────────────────────────────────────
SELECT set_config('request.jwt.claims','{"sub":"a05e0000-0000-4000-8000-000000000102","role":"authenticated"}',true);
SET LOCAL ROLE authenticated;
SELECT lives_ok(
  $$ INSERT INTO public.run_of_show_sheets (id, show_date_id)
     VALUES ('a05e0000-0000-4000-8000-000000007001','a05e0000-0000-4000-8000-000000004001') $$,
  'a producer inserts a sheet');
SELECT lives_ok(
  $$ INSERT INTO public.run_of_show_rows (id, sheet_id, position, kind, title, duration_seconds) VALUES
       ('a05e0000-0000-4000-8000-000000008001','a05e0000-0000-4000-8000-000000007001',0,'item','Doors',300),
       ('a05e0000-0000-4000-8000-000000008002','a05e0000-0000-4000-8000-000000007001',1,'section','Act one',null),
       ('a05e0000-0000-4000-8000-000000008003','a05e0000-0000-4000-8000-000000007001',2,'item','Opening',600) $$,
  'a producer inserts rows');
SELECT lives_ok(
  $$ INSERT INTO public.run_of_show_row_artists (row_id, artist_id)
     VALUES ('a05e0000-0000-4000-8000-000000008001','a05e0000-0000-4000-8000-000000005001') $$,
  'a producer links an artist to a row');
RESET ROLE;

SELECT is(
  (SELECT org_id::text FROM public.run_of_show_sheets WHERE id = 'a05e0000-0000-4000-8000-000000007001'),
  'a05e0000-0000-4000-8000-000000002001', 'sheet org_id is derived from the show date');
SELECT is(
  (SELECT jsonb_agg(c->>'key') FROM public.run_of_show_sheets s, jsonb_array_elements(s.columns) c
    WHERE s.id = 'a05e0000-0000-4000-8000-000000007001'),
  '["audio","light","video","notes"]'::jsonb, 'a new sheet starts with the four default columns');

INSERT INTO public.run_of_show_share_links (id, sheet_id) VALUES
  ('a05e0000-0000-4000-8000-000000009001','a05e0000-0000-4000-8000-000000007001');

-- ── 3. Reads ────────────────────────────────────────────────────────────────
-- Member of org B sees nothing of org A.
SELECT set_config('request.jwt.claims','{"sub":"a05e0000-0000-4000-8000-000000000105","role":"authenticated"}',true);
SET LOCAL ROLE authenticated;
SELECT is(
  (SELECT count(*)::int FROM public.run_of_show_sheets)
  + (SELECT count(*)::int FROM public.run_of_show_rows)
  + (SELECT count(*)::int FROM public.run_of_show_row_artists)
  + (SELECT count(*)::int FROM public.run_of_show_share_links),
  0, 'a member of org B sees no run of show data of org A');
RESET ROLE;

-- Artist with a confirmed booking on the date.
SELECT set_config('request.jwt.claims','{"sub":"a05e0000-0000-4000-8000-000000000103","role":"authenticated"}',true);
SET LOCAL ROLE authenticated;
SELECT is((SELECT count(*)::int FROM public.run_of_show_sheets), 1,
  'a confirmed artist sees exactly the sheet of their booked date');
SELECT is((SELECT count(*)::int FROM public.run_of_show_rows), 3,
  'a confirmed artist sees every row of that sheet and no other');
SELECT is((SELECT count(*)::int FROM public.run_of_show_row_artists), 1,
  'a confirmed artist sees the row artist links of that sheet');
SELECT is((SELECT count(*)::int FROM public.run_of_show_share_links), 0,
  'a confirmed artist sees no share links');
SELECT is(
  (SELECT array_agg(name ORDER BY name) FROM public.run_of_show_artist_names('a05e0000-0000-4000-8000-000000007001')),
  ARRAY['Booked Artist'], 'run_of_show_artist_names gives a booked artist the linked names');
SELECT throws_ok(
  $$ INSERT INTO public.run_of_show_rows (sheet_id, position, kind, title, duration_seconds)
     VALUES ('a05e0000-0000-4000-8000-000000007001',9,'item','Sneaky',10) $$,
  '42501', NULL, 'a booked artist cannot insert a row');
SELECT throws_ok(
  $$ SELECT public.set_run_of_show_cell('a05e0000-0000-4000-8000-000000008001','audio','x') $$,
  '42501', NULL, 'a booked artist calling set_run_of_show_cell gets a permission error');
RESET ROLE;

-- Artist with only a suggested offer.
SELECT set_config('request.jwt.claims','{"sub":"a05e0000-0000-4000-8000-000000000104","role":"authenticated"}',true);
SET LOCAL ROLE authenticated;
SELECT is(
  (SELECT count(*)::int FROM public.run_of_show_sheets) + (SELECT count(*)::int FROM public.run_of_show_rows),
  0, 'an artist with only a suggested offer sees nothing');
SELECT is(
  (SELECT count(*)::int FROM public.run_of_show_artist_names('a05e0000-0000-4000-8000-000000007001')),
  0, 'run_of_show_artist_names gives an unbooked artist no names');
RESET ROLE;

-- Artist member whose user is not the one linked to the booked artist record.
SELECT set_config('request.jwt.claims','{"sub":"a05e0000-0000-4000-8000-000000000107","role":"authenticated"}',true);
SET LOCAL ROLE authenticated;
SELECT is((SELECT count(*)::int FROM public.run_of_show_sheets), 0,
  'an artist record linked to a different user grants nothing');
RESET ROLE;

-- ── 4. Same-org guard ───────────────────────────────────────────────────────
SELECT throws_ok(
  $$ INSERT INTO public.run_of_show_row_artists (row_id, artist_id)
     VALUES ('a05e0000-0000-4000-8000-000000008001','a05e0000-0000-4000-8000-000000005004') $$,
  NULL, 'run of show artist must belong to the same organization',
  'an artist of org B cannot be linked to a row of org A');

-- ── 5. Entitlement off: writes refused, artist read hidden, staff read kept ─
SET session_replication_role = replica;
UPDATE public.org_entitlements SET enabled = false
 WHERE org_id = 'a05e0000-0000-4000-8000-000000002001' AND feature = 'run_of_show';
SET session_replication_role = DEFAULT;

SELECT set_config('request.jwt.claims','{"sub":"a05e0000-0000-4000-8000-000000000102","role":"authenticated"}',true);
SET LOCAL ROLE authenticated;
SELECT throws_ok(
  $$ INSERT INTO public.run_of_show_rows (sheet_id, position, kind, title, duration_seconds)
     VALUES ('a05e0000-0000-4000-8000-000000007001',9,'item','Off',10) $$,
  '42501', NULL, 'entitlement off: a producer cannot insert a row');
SELECT is((SELECT count(*)::int FROM public.run_of_show_sheets WHERE id = 'a05e0000-0000-4000-8000-000000007001'), 1,
  'entitlement off: a producer still reads the sheet (frozen, not hidden)');
RESET ROLE;

SELECT set_config('request.jwt.claims','{"sub":"a05e0000-0000-4000-8000-000000000101","role":"authenticated"}',true);
SET LOCAL ROLE authenticated;
SELECT throws_ok(
  $$ INSERT INTO public.run_of_show_rows (sheet_id, position, kind, title, duration_seconds)
     VALUES ('a05e0000-0000-4000-8000-000000007001',9,'item','Off',10) $$,
  '42501', NULL, 'entitlement off: an admin cannot insert a row either');
RESET ROLE;

SELECT set_config('request.jwt.claims','{"sub":"a05e0000-0000-4000-8000-000000000103","role":"authenticated"}',true);
SET LOCAL ROLE authenticated;
SELECT is((SELECT count(*)::int FROM public.run_of_show_sheets), 0,
  'entitlement off: a confirmed artist sees nothing');
RESET ROLE;

SET session_replication_role = replica;
UPDATE public.org_entitlements SET enabled = true
 WHERE org_id = 'a05e0000-0000-4000-8000-000000002001' AND feature = 'run_of_show';
SET session_replication_role = DEFAULT;

-- ── 6. Capability off: producer writes and share links refused, admin unaffected
SET session_replication_role = replica;
INSERT INTO public.org_capabilities (org_id, capability, enabled)
VALUES ('a05e0000-0000-4000-8000-000000002001','producer_can_edit_run_of_show',false);
SET session_replication_role = DEFAULT;

SELECT set_config('request.jwt.claims','{"sub":"a05e0000-0000-4000-8000-000000000102","role":"authenticated"}',true);
SET LOCAL ROLE authenticated;
SELECT throws_ok(
  $$ INSERT INTO public.run_of_show_rows (sheet_id, position, kind, title, duration_seconds)
     VALUES ('a05e0000-0000-4000-8000-000000007001',9,'item','No cap',10) $$,
  '42501', NULL, 'capability off: a producer cannot insert a row');
UPDATE public.run_of_show_rows SET title = 'Changed' WHERE id = 'a05e0000-0000-4000-8000-000000008001';
SELECT is((SELECT title FROM public.run_of_show_rows WHERE id = 'a05e0000-0000-4000-8000-000000008001'), 'Doors',
  'capability off: a producer update is a no-op');
SELECT is((SELECT count(*)::int FROM public.run_of_show_rows WHERE sheet_id = 'a05e0000-0000-4000-8000-000000007001'), 3,
  'capability off: a producer still reads the rows');
SELECT is((SELECT count(*)::int FROM public.run_of_show_share_links), 0,
  'capability off: a producer reads no share links');
RESET ROLE;

SELECT set_config('request.jwt.claims','{"sub":"a05e0000-0000-4000-8000-000000000101","role":"authenticated"}',true);
SET LOCAL ROLE authenticated;
SELECT lives_ok(
  $$ INSERT INTO public.run_of_show_rows (id, sheet_id, position, kind, title, duration_seconds)
     VALUES ('a05e0000-0000-4000-8000-000000008009','a05e0000-0000-4000-8000-000000007001',3,'note','Admin note',null) $$,
  'capability off: an admin still inserts a row');
SELECT is((SELECT count(*)::int FROM public.run_of_show_share_links), 1,
  'an admin reads the share links of their org');
RESET ROLE;

SET session_replication_role = replica;
DELETE FROM public.org_capabilities
 WHERE org_id = 'a05e0000-0000-4000-8000-000000002001' AND capability = 'producer_can_edit_run_of_show';
SET session_replication_role = DEFAULT;

SELECT set_config('request.jwt.claims','{"sub":"a05e0000-0000-4000-8000-000000000102","role":"authenticated"}',true);
SET LOCAL ROLE authenticated;
SELECT is((SELECT count(*)::int FROM public.run_of_show_share_links), 1,
  'capability on: a producer reads the share links');

-- ── 7. RPCs (as the producer) ───────────────────────────────────────────────
SELECT public.set_run_of_show_cell('a05e0000-0000-4000-8000-000000008001','audio','Mic 1');
SELECT public.set_run_of_show_cell('a05e0000-0000-4000-8000-000000008001','light','Blue');
SELECT is((SELECT cells FROM public.run_of_show_rows WHERE id = 'a05e0000-0000-4000-8000-000000008001'),
  '{"audio":"Mic 1","light":"Blue"}'::jsonb, 'two set_run_of_show_cell calls on different keys both survive');

SELECT public.set_run_of_show_cell('a05e0000-0000-4000-8000-000000008001','light',null);
SELECT is((SELECT cells FROM public.run_of_show_rows WHERE id = 'a05e0000-0000-4000-8000-000000008001'),
  '{"audio":"Mic 1"}'::jsonb, 'set_run_of_show_cell with a null value removes the key');

SELECT throws_ok(
  $$ SELECT public.set_run_of_show_cell('a05e0000-0000-4000-8000-000000008001','smell','x') $$,
  '22023', NULL, 'set_run_of_show_cell with a key that is not a column raises');

SELECT public.update_run_of_show_column('a05e0000-0000-4000-8000-000000007001','audio','{"label":"Sound"}');
SELECT public.update_run_of_show_column('a05e0000-0000-4000-8000-000000007001','light','{"width":200}');
SELECT ok(
  (SELECT columns @> '[{"key":"audio","label":"Sound"},{"key":"light","width":200}]'::jsonb
     FROM public.run_of_show_sheets WHERE id = 'a05e0000-0000-4000-8000-000000007001'),
  'update_run_of_show_column on two different keys: both edits survive');
SELECT throws_ok(
  $$ SELECT public.update_run_of_show_column('a05e0000-0000-4000-8000-000000007001','nope','{"label":"x"}') $$,
  '22023', NULL, 'update_run_of_show_column with an unknown key raises');

-- Column removal strips the key from every row; a plain title edit beside it survives.
SELECT public.set_run_of_show_cell('a05e0000-0000-4000-8000-000000008001','video','V1');
SELECT public.set_run_of_show_cell('a05e0000-0000-4000-8000-000000008003','video','V3');
UPDATE public.run_of_show_rows SET title = 'Opening number' WHERE id = 'a05e0000-0000-4000-8000-000000008003';
SELECT public.set_run_of_show_columns(
  'a05e0000-0000-4000-8000-000000007001',
  (SELECT jsonb_agg(c ORDER BY o) FROM public.run_of_show_sheets s, jsonb_array_elements(s.columns) WITH ORDINALITY t(c, o)
    WHERE s.id = 'a05e0000-0000-4000-8000-000000007001' AND c->>'key' <> 'video'));
SELECT is(
  (SELECT count(*)::int FROM public.run_of_show_rows
    WHERE sheet_id = 'a05e0000-0000-4000-8000-000000007001' AND cells ? 'video'),
  0, 'removing a column with set_run_of_show_columns deletes that key from every row');
SELECT is(
  (SELECT title FROM public.run_of_show_rows WHERE id = 'a05e0000-0000-4000-8000-000000008003'),
  'Opening number', 'a plain title edit and a column removal both complete');
SELECT is(
  (SELECT cells FROM public.run_of_show_rows WHERE id = 'a05e0000-0000-4000-8000-000000008001'),
  '{"audio":"Mic 1"}'::jsonb, 'cells of kept columns survive a column removal');

-- Kind switch.
SELECT public.set_run_of_show_row_kind('a05e0000-0000-4000-8000-000000008003','section',600);
SELECT ok(
  (SELECT kind = 'section' AND duration_seconds IS NULL FROM public.run_of_show_rows
    WHERE id = 'a05e0000-0000-4000-8000-000000008003'),
  'set_run_of_show_row_kind: item to section clears the duration');
SELECT throws_ok(
  $$ SELECT public.set_run_of_show_row_kind('a05e0000-0000-4000-8000-000000008003','item',null) $$,
  '22023', NULL, 'set_run_of_show_row_kind to item without a duration raises');
SELECT public.set_run_of_show_row_kind('a05e0000-0000-4000-8000-000000008003','item',600);

-- Insert after a row: later rows shift, the new row lands right after.
SELECT lives_ok(
  $$ SELECT public.insert_run_of_show_row('a05e0000-0000-4000-8000-000000007001','a05e0000-0000-4000-8000-000000008001','item',120) $$,
  'insert_run_of_show_row succeeds for an item with a duration');
SELECT is(
  (SELECT array_agg(coalesce(title, '') ORDER BY position) FROM public.run_of_show_rows
    WHERE sheet_id = 'a05e0000-0000-4000-8000-000000007001'),
  ARRAY['Doors','','Act one','Opening number','Admin note'],
  'insert_run_of_show_row puts the row after the anchor and shifts the rest');
SELECT is(
  (SELECT array_agg(position ORDER BY position) FROM public.run_of_show_rows
    WHERE sheet_id = 'a05e0000-0000-4000-8000-000000007001'),
  ARRAY[0,1,2,3,4], 'positions stay dense after an insert');
SELECT throws_ok(
  $$ SELECT public.insert_run_of_show_row('a05e0000-0000-4000-8000-000000007001',null,'item',null) $$,
  '22023', NULL, 'insert_run_of_show_row raises for an item without a duration');
SELECT lives_ok(
  $$ SELECT public.insert_run_of_show_row('a05e0000-0000-4000-8000-000000007001',null,'note') $$,
  'insert_run_of_show_row appends a note when no anchor row is given');
SELECT is(
  (SELECT kind || ':' || position FROM public.run_of_show_rows
    WHERE sheet_id = 'a05e0000-0000-4000-8000-000000007001' ORDER BY position DESC LIMIT 1),
  'note:5', 'a null anchor appends at the end');

-- Reorder.
SELECT throws_ok(
  $$ SELECT public.reorder_run_of_show_rows('a05e0000-0000-4000-8000-000000007001',
       ARRAY['a05e0000-0000-4000-8000-000000008001','a05e0000-0000-4000-8000-000000008002']::uuid[]) $$,
  '22023', NULL, 'reorder_run_of_show_rows with a missing id raises');
SELECT lives_ok(
  $$ SELECT public.reorder_run_of_show_rows('a05e0000-0000-4000-8000-000000007001',
       (SELECT array_agg(id ORDER BY position DESC) FROM public.run_of_show_rows
         WHERE sheet_id = 'a05e0000-0000-4000-8000-000000007001')) $$,
  'reorder_run_of_show_rows accepts a full permutation');
SELECT is(
  (SELECT position FROM public.run_of_show_rows WHERE id = 'a05e0000-0000-4000-8000-000000008001'),
  5, 'reorder_run_of_show_rows rewrites positions to the array order');

-- Row artists.
SELECT public.set_run_of_show_row_artists('a05e0000-0000-4000-8000-000000008002',
  ARRAY['a05e0000-0000-4000-8000-000000005001','a05e0000-0000-4000-8000-000000005002']::uuid[]);
SELECT public.set_run_of_show_row_artists('a05e0000-0000-4000-8000-000000008002',
  ARRAY['a05e0000-0000-4000-8000-000000005002','a05e0000-0000-4000-8000-000000005003']::uuid[]);
SELECT is(
  (SELECT array_agg(artist_id ORDER BY artist_id) FROM public.run_of_show_row_artists
    WHERE row_id = 'a05e0000-0000-4000-8000-000000008002'),
  ARRAY['a05e0000-0000-4000-8000-000000005002','a05e0000-0000-4000-8000-000000005003']::uuid[],
  'set_run_of_show_row_artists from [a,b] to [b,c] leaves exactly [b,c]');
RESET ROLE;

-- ── 8. The sheet version moves on every child write ─────────────────────────
-- now() is constant inside this test transaction, so each case first back-dates the
-- sheet with triggers off and then checks the write moved it forward.
SET session_replication_role = replica;
UPDATE public.run_of_show_sheets SET updated_at = '2000-01-01' WHERE id = 'a05e0000-0000-4000-8000-000000007001';
SET session_replication_role = DEFAULT;
SELECT set_config('request.jwt.claims','{"sub":"a05e0000-0000-4000-8000-000000000102","role":"authenticated"}',true);
SET LOCAL ROLE authenticated;
SELECT public.set_run_of_show_cell('a05e0000-0000-4000-8000-000000008001','notes','Cue');
RESET ROLE;
SELECT ok((SELECT updated_at > '2000-01-02' FROM public.run_of_show_sheets WHERE id = 'a05e0000-0000-4000-8000-000000007001'),
  'editing a cell changes the sheet updated_at');

SET session_replication_role = replica;
UPDATE public.run_of_show_sheets SET updated_at = '2000-01-01' WHERE id = 'a05e0000-0000-4000-8000-000000007001';
SET session_replication_role = DEFAULT;
SELECT set_config('request.jwt.claims','{"sub":"a05e0000-0000-4000-8000-000000000102","role":"authenticated"}',true);
SET LOCAL ROLE authenticated;
SELECT public.update_run_of_show_column('a05e0000-0000-4000-8000-000000007001','notes','{"visible":false}');
RESET ROLE;
SELECT ok((SELECT updated_at > '2000-01-02' FROM public.run_of_show_sheets WHERE id = 'a05e0000-0000-4000-8000-000000007001'),
  'changing a column changes the sheet updated_at');

SET session_replication_role = replica;
UPDATE public.run_of_show_sheets SET updated_at = '2000-01-01' WHERE id = 'a05e0000-0000-4000-8000-000000007001';
SET session_replication_role = DEFAULT;
SELECT set_config('request.jwt.claims','{"sub":"a05e0000-0000-4000-8000-000000000102","role":"authenticated"}',true);
SET LOCAL ROLE authenticated;
DELETE FROM public.run_of_show_rows WHERE id = 'a05e0000-0000-4000-8000-000000008009';
RESET ROLE;
SELECT ok((SELECT updated_at > '2000-01-02' FROM public.run_of_show_sheets WHERE id = 'a05e0000-0000-4000-8000-000000007001'),
  'deleting a row changes the sheet updated_at');

SET session_replication_role = replica;
UPDATE public.run_of_show_sheets SET updated_at = '2000-01-01' WHERE id = 'a05e0000-0000-4000-8000-000000007001';
SET session_replication_role = DEFAULT;
DELETE FROM public.run_of_show_row_artists WHERE row_id = 'a05e0000-0000-4000-8000-000000008002';
SELECT ok((SELECT updated_at > '2000-01-02' FROM public.run_of_show_sheets WHERE id = 'a05e0000-0000-4000-8000-000000007001'),
  'removing a row artist link changes the sheet updated_at');

-- ── 9. Limits and checks ────────────────────────────────────────────────────
SELECT throws_ok(
  $$ UPDATE public.run_of_show_rows SET title = repeat('x', 201) WHERE id = 'a05e0000-0000-4000-8000-000000008001' $$,
  '23514', NULL, 'a 201-character title is refused');
SELECT throws_ok(
  $$ UPDATE public.run_of_show_sheets
        SET columns = (SELECT jsonb_agg(jsonb_build_object('key','k' || g,'label','K','width',100,'visible',true))
                         FROM generate_series(1, 13) g)
      WHERE id = 'a05e0000-0000-4000-8000-000000007001' $$,
  '23514', NULL, 'a 13th column is refused');
SELECT throws_ok(
  $$ UPDATE public.run_of_show_rows SET cells = jsonb_build_object('audio', repeat('x', 2001))
      WHERE id = 'a05e0000-0000-4000-8000-000000008001' $$,
  '23514', NULL, 'a cell value over 2000 characters is refused');
SELECT throws_ok(
  $$ INSERT INTO public.run_of_show_rows (sheet_id, position, kind, title, duration_seconds)
     VALUES ('a05e0000-0000-4000-8000-000000007005',0,'item','No duration',null) $$,
  '23514', NULL, 'an item row without a duration violates the check');
SELECT throws_ok(
  $$ INSERT INTO public.run_of_show_rows (sheet_id, position, kind, title, duration_seconds)
     VALUES ('a05e0000-0000-4000-8000-000000007005',0,'section','With duration',60) $$,
  '23514', NULL, 'a section row with a duration violates the check');
SELECT lives_ok(
  $$ INSERT INTO public.run_of_show_rows (sheet_id, position, kind, title, duration_seconds)
     SELECT 'a05e0000-0000-4000-8000-000000007005', g, 'item', 'Row ' || g, 60 FROM generate_series(0, 299) g $$,
  '300 rows fit on one sheet');
SELECT throws_ok(
  $$ INSERT INTO public.run_of_show_rows (sheet_id, position, kind, title, duration_seconds)
     VALUES ('a05e0000-0000-4000-8000-000000007005',300,'item','One too many',60) $$,
  '23514', 'run_of_show_row_limit', 'a 301st row is refused');
SET CONSTRAINTS public.run_of_show_rows_sheet_position_key IMMEDIATE;
SELECT throws_ok(
  $$ INSERT INTO public.run_of_show_rows (sheet_id, position, kind, title, duration_seconds)
     VALUES ('a05e0000-0000-4000-8000-000000007001',0,'note','Clash',null) $$,
  '23505', NULL, 'a row at an occupied position fails once the deferred unique check runs');
SET CONSTRAINTS public.run_of_show_rows_sheet_position_key DEFERRED;

-- ── 10. Sample org: every write to the four tables is refused ───────────────
-- As postgres with no JWT subject (the sample-ops path), so the touch triggers' editor
-- check (20261215150153) stays out of the way and the sample guard is what refuses.
SELECT set_config('request.jwt.claims', '{}', true);
SELECT throws_ok(
  $$ UPDATE public.run_of_show_sheets SET columns = '[]' WHERE id = 'a05e0000-0000-4000-8000-000000007008' $$,
  'P0001', 'sample_read_only', 'sample: sheet update refused');
SELECT throws_ok(
  $$ DELETE FROM public.run_of_show_sheets WHERE id = 'a05e0000-0000-4000-8000-000000007008' $$,
  'P0001', 'sample_read_only', 'sample: sheet delete refused');
SELECT throws_ok(
  $$ INSERT INTO public.run_of_show_rows (sheet_id, position, kind, title, duration_seconds)
     VALUES ('a05e0000-0000-4000-8000-000000007008',1,'note','x',null) $$,
  'P0001', 'sample_read_only', 'sample: row insert refused');
SELECT throws_ok(
  $$ UPDATE public.run_of_show_rows SET title = 'x' WHERE id = 'a05e0000-0000-4000-8000-000000008008' $$,
  'P0001', 'sample_read_only', 'sample: row update refused');
SELECT throws_ok(
  $$ DELETE FROM public.run_of_show_rows WHERE id = 'a05e0000-0000-4000-8000-000000008008' $$,
  'P0001', 'sample_read_only', 'sample: row delete refused');
SELECT throws_ok(
  $$ INSERT INTO public.run_of_show_row_artists (row_id, artist_id)
     VALUES ('a05e0000-0000-4000-8000-000000008008','a05e0000-0000-4000-8000-000000005006') $$,
  'P0001', 'sample_read_only', 'sample: row artist insert refused');
SELECT throws_ok(
  $$ DELETE FROM public.run_of_show_row_artists WHERE row_id = 'a05e0000-0000-4000-8000-000000008008' $$,
  'P0001', 'sample_read_only', 'sample: row artist delete refused');
SELECT throws_ok(
  $$ INSERT INTO public.run_of_show_share_links (sheet_id) VALUES ('a05e0000-0000-4000-8000-000000007008') $$,
  'P0001', 'sample_read_only', 'sample: share link insert refused');
SELECT throws_ok(
  $$ UPDATE public.run_of_show_share_links SET revoked_at = now() WHERE id = 'a05e0000-0000-4000-8000-000000009008' $$,
  'P0001', 'sample_read_only', 'sample: share link update refused');

-- ── 11. Delete guard and the bulk deleters ──────────────────────────────────
SELECT set_config('request.jwt.claims','{"sub":"a05e0000-0000-4000-8000-000000000101","role":"authenticated"}',true);
SET LOCAL ROLE authenticated;
SELECT throws_ok(
  $$ DELETE FROM public.show_dates WHERE id = 'a05e0000-0000-4000-8000-000000004003' $$,
  'P0001', 'run_of_show_not_empty', 'deleting a show date whose sheet has rows raises');
SELECT lives_ok(
  $$ DELETE FROM public.show_dates WHERE id = 'a05e0000-0000-4000-8000-000000004002' $$,
  'deleting a show date whose sheet is empty succeeds');
RESET ROLE;
SELECT ok(NOT EXISTS (SELECT 1 FROM public.run_of_show_sheets WHERE id = 'a05e0000-0000-4000-8000-000000007002'),
  'the empty sheet cascades with its date');
SELECT throws_ok(
  $$ DELETE FROM public.shows WHERE id = 'a05e0000-0000-4000-8000-000000003002' $$,
  'P0001', 'run_of_show_not_empty', 'deleting a show whose date has a populated sheet raises');

SELECT set_config('request.jwt.claims','{"sub":"a05e0000-0000-4000-8000-000000000108","role":"authenticated"}',true);
SET LOCAL ROLE authenticated;
SELECT lives_ok($$ SELECT public.delete_org('a05e0000-0000-4000-8000-000000002003') $$,
  'delete_org succeeds with a populated sheet');
RESET ROLE;
SELECT lives_ok($$ SELECT public.wipe_demo_org('a05e0000-0000-4000-8000-000000002004') $$,
  'the demo wipe (also the demo reset) succeeds with a populated sheet');
SELECT lives_ok($$ SELECT public.reseed_sample_org('a05e0000-0000-4000-8000-000000002005') $$,
  'the sample reseed succeeds with a populated sheet');
SELECT ok(NOT EXISTS (SELECT 1 FROM public.run_of_show_sheets
                       WHERE id IN ('a05e0000-0000-4000-8000-000000007006','a05e0000-0000-4000-8000-000000007007',
                                    'a05e0000-0000-4000-8000-000000007008')),
  'the bulk deleters removed their sheets');

SELECT ok(
  pg_get_functiondef('public.delete_org(uuid)'::regprocedure) ~ 'showflow\.bulk_delete'
  AND pg_get_functiondef('public.wipe_demo_org(uuid)'::regprocedure) ~ 'showflow\.bulk_delete',
  'delete_org and wipe_demo_org (demo wipe, demo reset, sample reseed) set showflow.bulk_delete');
SELECT is(
  (SELECT array_agg(p.oid::regprocedure::text ORDER BY 1)
     FROM pg_proc p JOIN pg_namespace n ON n.oid = p.pronamespace
    WHERE n.nspname = 'public'
      AND p.prosrc ~* 'delete\s+from\s+(only\s+)?(public\s*\.\s*)?"?(show_dates|shows)"?(\s|;|$)'
      AND p.prosrc !~ 'showflow\.bulk_delete'),
  NULL, 'no other function bulk-deletes show_dates or shows without setting showflow.bulk_delete');

-- ── 12. Lock order (structural; see the header) ─────────────────────────────
SELECT ok(
  (SELECT bool_and(
            strpos(prosrc, 'from public.run_of_show_rows') > 0
        AND strpos(prosrc, 'from public.run_of_show_rows') < strpos(prosrc, 'from public.run_of_show_sheets'))
     FROM pg_proc
    WHERE oid IN ('public.set_run_of_show_columns(uuid, jsonb)'::regprocedure,
                  'public.reorder_run_of_show_rows(uuid, uuid[])'::regprocedure,
                  'public.insert_run_of_show_row(uuid, uuid, text, integer)'::regprocedure,
                  'public.set_run_of_show_cell(uuid, text, text)'::regprocedure)),
  'every multi-row RPC and set_run_of_show_cell lock the rows before the sheet');
SELECT is(
  (SELECT count(*)::int FROM pg_trigger
    WHERE tgname = 'trg_touch_sheet' AND NOT tgisinternal
      AND tgrelid IN ('public.run_of_show_rows'::regclass, 'public.run_of_show_row_artists'::regclass)),
  2, 'the sheet version and lock trigger sits on rows and row artists');

SELECT * FROM finish();
ROLLBACK;
