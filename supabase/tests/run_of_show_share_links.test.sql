-- Run of show share links (20261215195141_run_of_show_share_links.sql and the earlier
-- run of show migrations): who can see a share link, the per-IP throttle behind the
-- public run-of-show-view function (table + service-role-only claim RPC + hourly
-- prune clock), and the updated_at bumps the public view builds its ETag from.
--
-- Some share link visibility cases also live in run_of_show_rls.test.sql; they are
-- restated here next to the anon case so the share link guarantees live in one place.
--
-- UUID legend (test-only, rolled back), prefix a0600000-0000-4000-8000-:
--   users 0000000001NN: 01 admin A, 02 producer A, 03 booked artist (confirmed), 05 admin B
--   orgs  00000000200N: 1 A, 2 B
--   show 000000003001, date 000000004001, artist 000000005001, booking 000000006001,
--   sheet 000000007001, rows 00000000800N, share link 000000009001
BEGIN;
CREATE EXTENSION IF NOT EXISTS pgtap WITH SCHEMA extensions;
SELECT plan(31);

-- ── Fixtures (triggers off) ─────────────────────────────────────────────────
SET session_replication_role = replica;
INSERT INTO auth.users (id, aud, role, email, email_confirmed_at, raw_app_meta_data, raw_user_meta_data, created_at, updated_at) VALUES
  ('a0600000-0000-4000-8000-000000000101','authenticated','authenticated','rsl-admin@example.com',now(),'{"provider":"email"}','{}',now(),now()),
  ('a0600000-0000-4000-8000-000000000102','authenticated','authenticated','rsl-producer@example.com',now(),'{"provider":"email"}','{}',now(),now()),
  ('a0600000-0000-4000-8000-000000000103','authenticated','authenticated','rsl-booked@example.com',now(),'{"provider":"email"}','{}',now(),now()),
  ('a0600000-0000-4000-8000-000000000105','authenticated','authenticated','rsl-admin-b@example.com',now(),'{"provider":"email"}','{}',now(),now());

INSERT INTO public.organizations (id, name, slug) VALUES
  ('a0600000-0000-4000-8000-000000002001','RSL Org A','rsl-org-a'),
  ('a0600000-0000-4000-8000-000000002002','RSL Org B','rsl-org-b');

INSERT INTO public.org_memberships (org_id, user_id, role) VALUES
  ('a0600000-0000-4000-8000-000000002001','a0600000-0000-4000-8000-000000000101','admin'),
  ('a0600000-0000-4000-8000-000000002001','a0600000-0000-4000-8000-000000000102','producer'),
  ('a0600000-0000-4000-8000-000000002001','a0600000-0000-4000-8000-000000000103','artist'),
  ('a0600000-0000-4000-8000-000000002002','a0600000-0000-4000-8000-000000000105','admin');

INSERT INTO public.org_entitlements (org_id, feature, enabled) VALUES
  ('a0600000-0000-4000-8000-000000002001','run_of_show',true),
  ('a0600000-0000-4000-8000-000000002002','run_of_show',true);

INSERT INTO public.shows (id, org_id, program) VALUES
  ('a0600000-0000-4000-8000-000000003001','a0600000-0000-4000-8000-000000002001','RSL Show');
INSERT INTO public.show_dates (id, show_id, date, org_id, session_1) VALUES
  ('a0600000-0000-4000-8000-000000004001','a0600000-0000-4000-8000-000000003001','2099-04-01','a0600000-0000-4000-8000-000000002001','19:00');
INSERT INTO public.artists (id, name, org_id, user_id) VALUES
  ('a0600000-0000-4000-8000-000000005001','RSL Booked','a0600000-0000-4000-8000-000000002001','a0600000-0000-4000-8000-000000000103');
INSERT INTO public.bookings (id, show_date_id, artist_id, status, is_understudy, org_id) VALUES
  ('a0600000-0000-4000-8000-000000006001','a0600000-0000-4000-8000-000000004001','a0600000-0000-4000-8000-000000005001','confirmed',false,'a0600000-0000-4000-8000-000000002001');
SET session_replication_role = DEFAULT;

-- Sheet, rows and link as postgres (the org_id derivation trigger fills org_id).
INSERT INTO public.run_of_show_sheets (id, show_date_id) VALUES
  ('a0600000-0000-4000-8000-000000007001','a0600000-0000-4000-8000-000000004001');
INSERT INTO public.run_of_show_rows (id, sheet_id, position, kind, title, duration_seconds) VALUES
  ('a0600000-0000-4000-8000-000000008001','a0600000-0000-4000-8000-000000007001',0,'item','Doors',300),
  ('a0600000-0000-4000-8000-000000008002','a0600000-0000-4000-8000-000000007001',1,'item','Opening',600);
INSERT INTO public.run_of_show_share_links (id, sheet_id) VALUES
  ('a0600000-0000-4000-8000-000000009001','a0600000-0000-4000-8000-000000007001');

-- ── 1. Share link visibility ────────────────────────────────────────────────
SELECT ok(NOT has_table_privilege('anon', 'public.run_of_show_share_links', 'SELECT'),
  'anon has no SELECT privilege on run_of_show_share_links');
SET LOCAL ROLE anon;
SELECT throws_ok(
  $$ SELECT count(*) FROM public.run_of_show_share_links $$,
  '42501', NULL, 'a SELECT on share links as anon is refused');
RESET ROLE;

SELECT set_config('request.jwt.claims','{"sub":"a0600000-0000-4000-8000-000000000103","role":"authenticated"}',true);
SET LOCAL ROLE authenticated;
SELECT is((SELECT count(*)::int FROM public.run_of_show_sheets), 1,
  'the booked artist does see the sheet (so the next zero is the link policy, not the fixture)');
SELECT is((SELECT count(*)::int FROM public.run_of_show_share_links), 0,
  'a booked (confirmed) artist sees no share links');
RESET ROLE;

SET session_replication_role = replica;
INSERT INTO public.org_capabilities (org_id, capability, enabled)
VALUES ('a0600000-0000-4000-8000-000000002001','producer_can_edit_run_of_show',false);
SET session_replication_role = DEFAULT;
SELECT set_config('request.jwt.claims','{"sub":"a0600000-0000-4000-8000-000000000102","role":"authenticated"}',true);
SET LOCAL ROLE authenticated;
SELECT is((SELECT count(*)::int FROM public.run_of_show_share_links), 0,
  'a producer without Edit run of show sees no share links');
RESET ROLE;

SET session_replication_role = replica;
DELETE FROM public.org_capabilities
 WHERE org_id = 'a0600000-0000-4000-8000-000000002001' AND capability = 'producer_can_edit_run_of_show';
SET session_replication_role = DEFAULT;
SELECT set_config('request.jwt.claims','{"sub":"a0600000-0000-4000-8000-000000000102","role":"authenticated"}',true);
SET LOCAL ROLE authenticated;
SELECT is((SELECT count(*)::int FROM public.run_of_show_share_links), 1,
  'a producer with Edit run of show sees the share link');
RESET ROLE;

SELECT set_config('request.jwt.claims','{"sub":"a0600000-0000-4000-8000-000000000101","role":"authenticated"}',true);
SET LOCAL ROLE authenticated;
SELECT is((SELECT count(*)::int FROM public.run_of_show_share_links), 1,
  'an admin sees the share link of their org');
RESET ROLE;

SELECT set_config('request.jwt.claims','{"sub":"a0600000-0000-4000-8000-000000000105","role":"authenticated"}',true);
SET LOCAL ROLE authenticated;
SELECT is((SELECT count(*)::int FROM public.run_of_show_share_links), 0,
  'an admin of another org sees no share links');
RESET ROLE;

-- ── 2. Throttle structure and grants ────────────────────────────────────────
SELECT ok(
  (SELECT relrowsecurity FROM pg_class WHERE oid = 'public.public_link_throttle'::regclass)
  AND NOT EXISTS (SELECT 1 FROM pg_policies WHERE schemaname = 'public' AND tablename = 'public_link_throttle'),
  'public_link_throttle has RLS enabled and no policies (deny-all outside the service role)');
SELECT ok(NOT has_table_privilege('anon', 'public.public_link_throttle', 'SELECT'),
  'anon cannot SELECT public_link_throttle');
SELECT ok(NOT has_table_privilege('authenticated', 'public.public_link_throttle', 'SELECT'),
  'authenticated cannot SELECT public_link_throttle');
SELECT ok(has_table_privilege('service_role', 'public.public_link_throttle', 'SELECT'),
  'service_role can SELECT public_link_throttle');
SELECT ok(NOT has_function_privilege('anon', 'public.claim_public_link_slot(text, integer, integer)', 'execute'),
  'anon cannot execute claim_public_link_slot');
SELECT ok(NOT has_function_privilege('authenticated', 'public.claim_public_link_slot(text, integer, integer)', 'execute'),
  'authenticated cannot execute claim_public_link_slot');
SELECT ok(has_function_privilege('service_role', 'public.claim_public_link_slot(text, integer, integer)', 'execute'),
  'service_role can execute claim_public_link_slot');
SELECT ok(
  (SELECT prosecdef AND proconfig @> ARRAY['search_path=public'] FROM pg_proc
    WHERE oid = 'public.claim_public_link_slot(text, integer, integer)'::regprocedure),
  'claim_public_link_slot is security definer with a pinned search_path');

SELECT set_config('request.jwt.claims','{"sub":"a0600000-0000-4000-8000-000000000101","role":"authenticated"}',true);
SET LOCAL ROLE authenticated;
SELECT throws_ok(
  $$ SELECT public.claim_public_link_slot('rsl-bucket-x', 100, 60) $$,
  '42501', NULL, 'an authenticated caller gets a permission error calling claim_public_link_slot');
RESET ROLE;

-- ── 3. Throttle behaviour (as service_role) ─────────────────────────────────
SET LOCAL ROLE service_role;
SELECT ok(public.claim_public_link_slot(p_bucket => 'rsl-bucket-a', p_limit => 2, p_window_seconds => 60),
  'first claim in a window is allowed');
SELECT ok(public.claim_public_link_slot(p_bucket => 'rsl-bucket-a', p_limit => 2, p_window_seconds => 60),
  'second claim (at the limit) is allowed');
SELECT ok(NOT public.claim_public_link_slot(p_bucket => 'rsl-bucket-a', p_limit => 2, p_window_seconds => 60),
  'third claim (over the limit) is refused');
SELECT ok(public.claim_public_link_slot(p_bucket => 'rsl-bucket-b', p_limit => 2, p_window_seconds => 60),
  'a different bucket is independent');
RESET ROLE;

SELECT is((SELECT hits FROM public.public_link_throttle WHERE bucket = 'rsl-bucket-a'), 3,
  'the other bucket did not touch the first bucket count');
SELECT is((SELECT hits FROM public.public_link_throttle WHERE bucket = 'rsl-bucket-b'), 1,
  'the other bucket counted its own single claim');

-- now() is constant inside the test transaction: move the window into the past instead.
UPDATE public.public_link_throttle SET window_start = now() - interval '61 seconds' WHERE bucket = 'rsl-bucket-a';
SET LOCAL ROLE service_role;
SELECT ok(public.claim_public_link_slot(p_bucket => 'rsl-bucket-a', p_limit => 2, p_window_seconds => 60),
  'once the window is over, the next claim is allowed');
RESET ROLE;
SELECT ok(
  (SELECT hits = 1 AND window_start = now() FROM public.public_link_throttle WHERE bucket = 'rsl-bucket-a'),
  'an expired window restarts at hits 1 from now');

-- ── 4. Prune clock ──────────────────────────────────────────────────────────
SELECT is(
  (SELECT count(*)::int FROM cron.job
    WHERE jobname = 'prune-public-link-throttle' AND schedule = '47 * * * *'
      AND command ILIKE '%delete from public.public_link_throttle%'
      AND command ILIKE '%interval ''30 minutes''%'),
  1, 'prune-public-link-throttle runs hourly and deletes windows older than 30 minutes');

-- ── 5. ETag sources move (the public view builds its ETag from these) ───────
-- now() is constant inside the test transaction, so each case first back-dates the
-- timestamp with triggers off and then checks the write moved it forward.
SET session_replication_role = replica;
UPDATE public.run_of_show_sheets SET updated_at = '2000-01-01' WHERE id = 'a0600000-0000-4000-8000-000000007001';
SET session_replication_role = DEFAULT;
SELECT set_config('request.jwt.claims','{"sub":"a0600000-0000-4000-8000-000000000101","role":"authenticated"}',true);
SET LOCAL ROLE authenticated;
DELETE FROM public.run_of_show_rows WHERE id = 'a0600000-0000-4000-8000-000000008002';
RESET ROLE;
SELECT ok((SELECT updated_at > '2000-01-02' FROM public.run_of_show_sheets WHERE id = 'a0600000-0000-4000-8000-000000007001'),
  'deleting a row bumps the sheet updated_at');

SET session_replication_role = replica;
UPDATE public.run_of_show_sheets SET updated_at = '2000-01-01' WHERE id = 'a0600000-0000-4000-8000-000000007001';
SET session_replication_role = DEFAULT;
SELECT set_config('request.jwt.claims','{"sub":"a0600000-0000-4000-8000-000000000101","role":"authenticated"}',true);
SET LOCAL ROLE authenticated;
SELECT public.update_run_of_show_column('a0600000-0000-4000-8000-000000007001','audio','{"label":"Sound"}');
RESET ROLE;
SELECT ok((SELECT updated_at > '2000-01-02' FROM public.run_of_show_sheets WHERE id = 'a0600000-0000-4000-8000-000000007001'),
  'renaming a column bumps the sheet updated_at');

SET session_replication_role = replica;
UPDATE public.run_of_show_sheets SET updated_at = '2000-01-01' WHERE id = 'a0600000-0000-4000-8000-000000007001';
SET session_replication_role = DEFAULT;
SELECT set_config('request.jwt.claims','{"sub":"a0600000-0000-4000-8000-000000000101","role":"authenticated"}',true);
SET LOCAL ROLE authenticated;
SELECT public.insert_run_of_show_row('a0600000-0000-4000-8000-000000007001',null,'note');
RESET ROLE;
SELECT ok((SELECT updated_at > '2000-01-02' FROM public.run_of_show_sheets WHERE id = 'a0600000-0000-4000-8000-000000007001'),
  'inserting a row bumps the sheet updated_at');

SET session_replication_role = replica;
UPDATE public.show_dates SET updated_at = '2000-01-01' WHERE id = 'a0600000-0000-4000-8000-000000004001';
SET session_replication_role = DEFAULT;
SELECT set_config('request.jwt.claims','{"sub":"a0600000-0000-4000-8000-000000000101","role":"authenticated"}',true);
SET LOCAL ROLE authenticated;
UPDATE public.show_dates SET session_1 = '20:00' WHERE id = 'a0600000-0000-4000-8000-000000004001';
RESET ROLE;
SELECT ok((SELECT session_1 = '20:00' AND updated_at > '2000-01-02' FROM public.show_dates WHERE id = 'a0600000-0000-4000-8000-000000004001'),
  'moving a session time bumps the show date updated_at');

SET session_replication_role = replica;
UPDATE public.shows SET updated_at = '2000-01-01' WHERE id = 'a0600000-0000-4000-8000-000000003001';
SET session_replication_role = DEFAULT;
SELECT set_config('request.jwt.claims','{"sub":"a0600000-0000-4000-8000-000000000101","role":"authenticated"}',true);
SET LOCAL ROLE authenticated;
UPDATE public.shows SET program = 'RSL Show Renamed' WHERE id = 'a0600000-0000-4000-8000-000000003001';
RESET ROLE;
SELECT ok((SELECT program = 'RSL Show Renamed' AND updated_at > '2000-01-02' FROM public.shows WHERE id = 'a0600000-0000-4000-8000-000000003001'),
  'renaming the show bumps the show updated_at');

SELECT * FROM finish();
ROLLBACK;
