-- Run of show settings (20261216014500_run_of_show_settings.sql): the value guard on
-- app_settings, who may write the four keys, the artist access switch on the booked
-- artist read path, the share links switch revoking live links, the "Turn off all
-- links" RPC and the starting columns in ensure_run_of_show_sheet.
--
-- UUID legend (test-only, rolled back), prefix a0700000-0000-4000-8000-:
--   users 0000000001NN: 01 admin A, 02 producer A, 03 booked artist A, 05 admin B
--   orgs  00000000200N: 1 A, 2 B, 3 C (guard cases only, no links)
--   show 000000003001 (A), 000000003002 (B)
--   dates 00000000400N: 1 A (has the sheet), 2 to 6 A (no sheet), 7 B
--   artist 000000005001, booking 000000006001
--   sheets 000000007001 (A), 000000007002 (B)
--   rows 00000000800N, row artist 000000008101
--   share links 00000000900N: 1, 2 live A; 3 expired A; 4 revoked A; 5 live B;
--     6 A, created while sharing is off; 7, 8 live A for the RPC
BEGIN;
CREATE EXTENSION IF NOT EXISTS pgtap WITH SCHEMA extensions;
SELECT plan(84);

-- ── Fixtures (triggers off) ─────────────────────────────────────────────────
SET session_replication_role = replica;
INSERT INTO auth.users (id, aud, role, email, email_confirmed_at, raw_app_meta_data, raw_user_meta_data, created_at, updated_at) VALUES
  ('a0700000-0000-4000-8000-000000000101','authenticated','authenticated','ross-admin@example.com',now(),'{"provider":"email"}','{}',now(),now()),
  ('a0700000-0000-4000-8000-000000000102','authenticated','authenticated','ross-producer@example.com',now(),'{"provider":"email"}','{}',now(),now()),
  ('a0700000-0000-4000-8000-000000000103','authenticated','authenticated','ross-booked@example.com',now(),'{"provider":"email"}','{}',now(),now()),
  ('a0700000-0000-4000-8000-000000000105','authenticated','authenticated','ross-admin-b@example.com',now(),'{"provider":"email"}','{}',now(),now());

INSERT INTO public.organizations (id, name, slug) VALUES
  ('a0700000-0000-4000-8000-000000002001','ROSS Org A','ross-org-a'),
  ('a0700000-0000-4000-8000-000000002002','ROSS Org B','ross-org-b'),
  ('a0700000-0000-4000-8000-000000002003','ROSS Org C','ross-org-c');

INSERT INTO public.org_memberships (org_id, user_id, role) VALUES
  ('a0700000-0000-4000-8000-000000002001','a0700000-0000-4000-8000-000000000101','admin'),
  ('a0700000-0000-4000-8000-000000002001','a0700000-0000-4000-8000-000000000102','producer'),
  ('a0700000-0000-4000-8000-000000002001','a0700000-0000-4000-8000-000000000103','artist'),
  ('a0700000-0000-4000-8000-000000002002','a0700000-0000-4000-8000-000000000105','admin');

INSERT INTO public.org_entitlements (org_id, feature, enabled) VALUES
  ('a0700000-0000-4000-8000-000000002001','run_of_show',true),
  ('a0700000-0000-4000-8000-000000002002','run_of_show',true);

INSERT INTO public.shows (id, org_id, program) VALUES
  ('a0700000-0000-4000-8000-000000003001','a0700000-0000-4000-8000-000000002001','ROSS Show A'),
  ('a0700000-0000-4000-8000-000000003002','a0700000-0000-4000-8000-000000002002','ROSS Show B');
INSERT INTO public.show_dates (id, show_id, date, org_id, session_1) VALUES
  ('a0700000-0000-4000-8000-000000004001','a0700000-0000-4000-8000-000000003001','2099-05-01','a0700000-0000-4000-8000-000000002001','19:00'),
  ('a0700000-0000-4000-8000-000000004002','a0700000-0000-4000-8000-000000003001','2099-05-02','a0700000-0000-4000-8000-000000002001','19:00'),
  ('a0700000-0000-4000-8000-000000004003','a0700000-0000-4000-8000-000000003001','2099-05-03','a0700000-0000-4000-8000-000000002001','19:00'),
  ('a0700000-0000-4000-8000-000000004004','a0700000-0000-4000-8000-000000003001','2099-05-04','a0700000-0000-4000-8000-000000002001','19:00'),
  ('a0700000-0000-4000-8000-000000004005','a0700000-0000-4000-8000-000000003001','2099-05-05','a0700000-0000-4000-8000-000000002001','19:00'),
  ('a0700000-0000-4000-8000-000000004006','a0700000-0000-4000-8000-000000003001','2099-05-06','a0700000-0000-4000-8000-000000002001','19:00'),
  ('a0700000-0000-4000-8000-000000004007','a0700000-0000-4000-8000-000000003002','2099-05-07','a0700000-0000-4000-8000-000000002002','19:00');
INSERT INTO public.artists (id, name, org_id, user_id) VALUES
  ('a0700000-0000-4000-8000-000000005001','ROSS Booked','a0700000-0000-4000-8000-000000002001','a0700000-0000-4000-8000-000000000103');
INSERT INTO public.bookings (id, show_date_id, artist_id, status, is_understudy, org_id) VALUES
  ('a0700000-0000-4000-8000-000000006001','a0700000-0000-4000-8000-000000004001','a0700000-0000-4000-8000-000000005001','confirmed',false,'a0700000-0000-4000-8000-000000002001');
SET session_replication_role = DEFAULT;

-- Sheets, rows, a row artist and share links as postgres (org_id is derived).
INSERT INTO public.run_of_show_sheets (id, show_date_id) VALUES
  ('a0700000-0000-4000-8000-000000007001','a0700000-0000-4000-8000-000000004001'),
  ('a0700000-0000-4000-8000-000000007002','a0700000-0000-4000-8000-000000004007');
INSERT INTO public.run_of_show_rows (id, sheet_id, position, kind, title, duration_seconds) VALUES
  ('a0700000-0000-4000-8000-000000008001','a0700000-0000-4000-8000-000000007001',0,'item','Doors',300),
  ('a0700000-0000-4000-8000-000000008002','a0700000-0000-4000-8000-000000007001',1,'item','Opening',600);
INSERT INTO public.run_of_show_row_artists (id, row_id, artist_id) VALUES
  ('a0700000-0000-4000-8000-000000008101','a0700000-0000-4000-8000-000000008002','a0700000-0000-4000-8000-000000005001');
INSERT INTO public.run_of_show_share_links (id, sheet_id, expires_at, revoked_at) VALUES
  ('a0700000-0000-4000-8000-000000009001','a0700000-0000-4000-8000-000000007001', now() + interval '3 days', null),
  ('a0700000-0000-4000-8000-000000009002','a0700000-0000-4000-8000-000000007001', now() + interval '5 days', null),
  ('a0700000-0000-4000-8000-000000009003','a0700000-0000-4000-8000-000000007001', now() - interval '1 day', null),
  ('a0700000-0000-4000-8000-000000009004','a0700000-0000-4000-8000-000000007001', now() + interval '5 days', '2000-01-01T00:00:00Z'),
  ('a0700000-0000-4000-8000-000000009005','a0700000-0000-4000-8000-000000007002', now() + interval '5 days', null);

-- ── 1. Capability map ───────────────────────────────────────────────────────
SELECT is(public.app_setting_capability('run_of_show_columns'), 'producer_can_edit_run_of_show',
  'run_of_show_columns maps to producer_can_edit_run_of_show');
SELECT is(public.app_setting_capability('run_of_show_defaults'), 'producer_can_edit_run_of_show',
  'run_of_show_defaults maps to producer_can_edit_run_of_show');
SELECT is(public.app_setting_capability('run_of_show_share_links'), NULL,
  'run_of_show_share_links stays unmapped (admin only)');
SELECT is(public.app_setting_capability('run_of_show_artist_access'), NULL,
  'run_of_show_artist_access stays unmapped (admin only)');

-- ── 2. Value guard (as postgres, org C, which has no links) ─────────────────
CREATE TEMP TABLE ross_guard_cases (key text, value text, good boolean, label text) ON COMMIT DROP;
INSERT INTO ross_guard_cases VALUES
  ('run_of_show_columns', '[{"key":"cue","label":"Cue","width":120,"visible":true}]', true, 'one column'),
  ('run_of_show_columns', '[]', true, 'an empty array'),
  ('run_of_show_columns', '{"key":"cue"}', false, 'an object'),
  ('run_of_show_columns', '[{"key":"cue","label":"   ","width":120,"visible":true}]', false, 'a blank label'),
  ('run_of_show_columns', '[{"key":"cue","label":"Cue","width":120,"visible":true},{"key":"cue","label":"Cue 2","width":120,"visible":true}]', false, 'a duplicate key'),
  ('run_of_show_columns', '[{"key":"cue","label":"Cue","visible":true}]', false, 'a column without width'),
  ('run_of_show_columns', (SELECT jsonb_agg(jsonb_build_object('key','k'||i,'label','L'||i,'width',100,'visible',true))::text FROM generate_series(1,13) i), false, '13 columns'),
  ('run_of_show_defaults', '{"item_seconds":300,"share_expiry":"week_after"}', true, 'both fields'),
  ('run_of_show_defaults', '{"item_seconds":0,"share_expiry":"show_day"}', true, 'zero seconds and show_day'),
  ('run_of_show_defaults', '{"share_expiry":"day_after"}', true, 'share_expiry alone'),
  ('run_of_show_defaults', '{"item_seconds":86401,"share_expiry":"day_after"}', false, 'item_seconds over a day'),
  ('run_of_show_defaults', '{"item_seconds":-1,"share_expiry":"day_after"}', false, 'negative item_seconds'),
  ('run_of_show_defaults', '{"item_seconds":1.5,"share_expiry":"day_after"}', false, 'fractional item_seconds'),
  ('run_of_show_defaults', '{"item_seconds":"300","share_expiry":"day_after"}', false, 'item_seconds as a string'),
  ('run_of_show_defaults', '{"item_seconds":300,"share_expiry":"month_after"}', false, 'an unknown share_expiry'),
  ('run_of_show_defaults', '{"item_seconds":300,"share_expiry":"day_after","extra":1}', false, 'an unknown field'),
  ('run_of_show_defaults', '[300]', false, 'an array'),
  ('run_of_show_share_links', 'true', true, 'true'),
  ('run_of_show_share_links', '"yes"', false, 'a string'),
  ('run_of_show_share_links', '1', false, 'a number'),
  ('run_of_show_artist_access', 'false', true, 'false'),
  ('run_of_show_artist_access', '{}', false, 'an object');

SELECT CASE WHEN c.good
  THEN lives_ok(
    format($q$ INSERT INTO public.app_settings (org_id, key, value)
               VALUES ('a0700000-0000-4000-8000-000000002003', %L, %L::jsonb)
               ON CONFLICT (org_id, key) DO UPDATE SET value = excluded.value $q$, c.key, c.value),
    format('%s accepts %s', c.key, c.label))
  ELSE throws_ok(
    format($q$ INSERT INTO public.app_settings (org_id, key, value)
               VALUES ('a0700000-0000-4000-8000-000000002003', %L, %L::jsonb)
               ON CONFLICT (org_id, key) DO UPDATE SET value = excluded.value $q$, c.key, c.value),
    '22023', 'run_of_show_setting_invalid',
    format('%s refuses %s', c.key, c.label))
  END
FROM ross_guard_cases c;

SELECT throws_ok(
  $$ UPDATE public.app_settings SET value = '"nope"'::jsonb
      WHERE org_id = 'a0700000-0000-4000-8000-000000002003' AND key = 'run_of_show_share_links' $$,
  '22023', 'run_of_show_setting_invalid', 'the guard also runs on UPDATE');
SELECT lives_ok(
  $$ UPDATE public.app_settings SET value = 'null'::jsonb
      WHERE org_id = 'a0700000-0000-4000-8000-000000002003' AND key = 'run_of_show_columns' $$,
  'a jsonb null (no override) passes the guard');
SELECT lives_ok(
  $$ INSERT INTO public.app_settings (org_id, key, value)
     VALUES ('a0700000-0000-4000-8000-000000002003', 'ross_unrelated_key', '"anything"'::jsonb) $$,
  'other keys are not touched by the guard');
DELETE FROM public.app_settings WHERE org_id = 'a0700000-0000-4000-8000-000000002003';

-- ── 3. Who may write ────────────────────────────────────────────────────────
SELECT set_config('request.jwt.claims','{"sub":"a0700000-0000-4000-8000-000000000102","role":"authenticated"}',true);
SET LOCAL ROLE authenticated;
SELECT lives_ok(
  $$ INSERT INTO public.app_settings (org_id, key, value) VALUES
     ('a0700000-0000-4000-8000-000000002001','run_of_show_defaults','{"item_seconds":120,"share_expiry":"week_after"}') $$,
  'a producer with Edit run of show writes run_of_show_defaults');
SELECT lives_ok(
  $$ INSERT INTO public.app_settings (org_id, key, value) VALUES
     ('a0700000-0000-4000-8000-000000002001','run_of_show_columns','[{"key":"cue","label":"Cue","width":140,"visible":true}]') $$,
  'a producer with Edit run of show writes run_of_show_columns');
SELECT throws_ok(
  $$ INSERT INTO public.app_settings (org_id, key, value) VALUES
     ('a0700000-0000-4000-8000-000000002001','run_of_show_share_links','false') $$,
  '42501', NULL, 'a producer cannot write run_of_show_share_links');
SELECT throws_ok(
  $$ INSERT INTO public.app_settings (org_id, key, value) VALUES
     ('a0700000-0000-4000-8000-000000002001','run_of_show_artist_access','false') $$,
  '42501', NULL, 'a producer cannot write run_of_show_artist_access');
RESET ROLE;

SET session_replication_role = replica;
INSERT INTO public.org_capabilities (org_id, capability, enabled)
VALUES ('a0700000-0000-4000-8000-000000002001','producer_can_edit_run_of_show',false);
SET session_replication_role = DEFAULT;
SELECT set_config('request.jwt.claims','{"sub":"a0700000-0000-4000-8000-000000000102","role":"authenticated"}',true);
SET LOCAL ROLE authenticated;
UPDATE public.app_settings SET value = '[]'::jsonb
 WHERE org_id = 'a0700000-0000-4000-8000-000000002001' AND key = 'run_of_show_columns';
RESET ROLE;
SELECT is(
  (SELECT value FROM public.app_settings
    WHERE org_id = 'a0700000-0000-4000-8000-000000002001' AND key = 'run_of_show_columns'),
  '[{"key":"cue","label":"Cue","width":140,"visible":true}]'::jsonb,
  'a producer without Edit run of show cannot change run_of_show_columns');
RESET ROLE;
SET session_replication_role = replica;
DELETE FROM public.org_capabilities
 WHERE org_id = 'a0700000-0000-4000-8000-000000002001' AND capability = 'producer_can_edit_run_of_show';
SET session_replication_role = DEFAULT;

-- ── 4. Artist access switch ─────────────────────────────────────────────────
SELECT set_config('request.jwt.claims','{"sub":"a0700000-0000-4000-8000-000000000103","role":"authenticated"}',true);
SET LOCAL ROLE authenticated;
SELECT is((SELECT count(*)::int FROM public.run_of_show_sheets), 1, 'access on: the booked artist reads the sheet');
SELECT is((SELECT count(*)::int FROM public.run_of_show_rows), 2, 'access on: the booked artist reads the rows');
SELECT is((SELECT count(*)::int FROM public.run_of_show_row_artists), 1, 'access on: the booked artist reads the row artists');
SELECT is((SELECT count(*)::int FROM public.run_of_show_artist_names('a0700000-0000-4000-8000-000000007001')), 1,
  'access on: run_of_show_artist_names answers the booked artist');
RESET ROLE;

SELECT set_config('request.jwt.claims','{"sub":"a0700000-0000-4000-8000-000000000101","role":"authenticated"}',true);
SET LOCAL ROLE authenticated;
SELECT lives_ok(
  $$ INSERT INTO public.app_settings (org_id, key, value) VALUES
     ('a0700000-0000-4000-8000-000000002001','run_of_show_artist_access','false') $$,
  'an admin switches artist access off');
RESET ROLE;
SELECT ok(NOT public.run_of_show_artists_allowed('a0700000-0000-4000-8000-000000002001'),
  'run_of_show_artists_allowed is false for org A');
SELECT set_config('request.jwt.claims','{"sub":"a0700000-0000-4000-8000-000000000105","role":"authenticated"}',true);
SET LOCAL ROLE authenticated;
SELECT ok(public.run_of_show_artists_allowed('a0700000-0000-4000-8000-000000002001'),
  'a non-member asking about org A only ever gets true (no cross-org probe)');
SELECT ok(public.run_of_show_share_links_allowed('a0700000-0000-4000-8000-000000002001'),
  'run_of_show_share_links_allowed answers a non-member true as well');
RESET ROLE;
SELECT set_config('request.jwt.claims','{"sub":"a0700000-0000-4000-8000-000000000101","role":"authenticated"}',true);
SET LOCAL ROLE authenticated;
SELECT ok(NOT public.run_of_show_artists_allowed('a0700000-0000-4000-8000-000000002001'),
  'a member of org A gets the real value');
RESET ROLE;
SELECT set_config('request.jwt.claims','{"sub":"a0700000-0000-4000-8000-000000000101","role":"authenticated"}',true);
SELECT ok(public.run_of_show_artists_allowed('a0700000-0000-4000-8000-000000002002'),
  'run_of_show_artists_allowed defaults to true for org B');

SELECT set_config('request.jwt.claims','{"sub":"a0700000-0000-4000-8000-000000000103","role":"authenticated"}',true);
SET LOCAL ROLE authenticated;
SELECT is((SELECT count(*)::int FROM public.run_of_show_sheets), 0, 'access off: the booked artist reads no sheet');
SELECT is((SELECT count(*)::int FROM public.run_of_show_rows), 0, 'access off: the booked artist reads no rows');
SELECT is((SELECT count(*)::int FROM public.run_of_show_row_artists), 0, 'access off: the booked artist reads no row artists');
SELECT is((SELECT count(*)::int FROM public.run_of_show_artist_names('a0700000-0000-4000-8000-000000007001')), 0,
  'access off: run_of_show_artist_names answers nothing to the booked artist');
RESET ROLE;

SELECT set_config('request.jwt.claims','{"sub":"a0700000-0000-4000-8000-000000000102","role":"authenticated"}',true);
SET LOCAL ROLE authenticated;
SELECT is((SELECT count(*)::int FROM public.run_of_show_rows), 2, 'access off: the producer still reads the rows');
SELECT is((SELECT count(*)::int FROM public.run_of_show_artist_names('a0700000-0000-4000-8000-000000007001')), 1,
  'access off: run_of_show_artist_names still answers the producer');
RESET ROLE;

-- A platform default false applies when the org has no row; an org row true wins.
DELETE FROM public.app_settings
 WHERE org_id = 'a0700000-0000-4000-8000-000000002001' AND key = 'run_of_show_artist_access';
DELETE FROM public.app_settings WHERE org_id IS NULL AND key = 'run_of_show_artist_access';
INSERT INTO public.app_settings (org_id, key, value) VALUES (NULL, 'run_of_show_artist_access', 'false');
SELECT set_config('request.jwt.claims','{"sub":"a0700000-0000-4000-8000-000000000103","role":"authenticated"}',true);
SET LOCAL ROLE authenticated;
SELECT is((SELECT count(*)::int FROM public.run_of_show_rows), 0, 'a platform default false also hides the rows');
RESET ROLE;
INSERT INTO public.app_settings (org_id, key, value)
VALUES ('a0700000-0000-4000-8000-000000002001', 'run_of_show_artist_access', 'true');
SELECT set_config('request.jwt.claims','{"sub":"a0700000-0000-4000-8000-000000000103","role":"authenticated"}',true);
SET LOCAL ROLE authenticated;
SELECT is((SELECT count(*)::int FROM public.run_of_show_rows), 2, 'an org row true wins over the platform default false');
RESET ROLE;
DELETE FROM public.app_settings WHERE org_id IS NULL AND key = 'run_of_show_artist_access';

-- ── 5. Share links switch ───────────────────────────────────────────────────
SELECT ok(public.run_of_show_share_links_allowed('a0700000-0000-4000-8000-000000002001'),
  'run_of_show_share_links_allowed defaults to true');

-- A platform default false revokes nothing (no org row was written).
DELETE FROM public.app_settings WHERE org_id IS NULL AND key = 'run_of_show_share_links';
INSERT INTO public.app_settings (org_id, key, value) VALUES (NULL, 'run_of_show_share_links', 'false');
SELECT is((SELECT count(*)::int FROM public.run_of_show_share_links
            WHERE id IN ('a0700000-0000-4000-8000-000000009001','a0700000-0000-4000-8000-000000009002',
                         'a0700000-0000-4000-8000-000000009005')
              AND revoked_at IS NULL), 3,
  'a platform default false revokes no link');
SELECT set_config('request.jwt.claims','',true);
SELECT ok(NOT public.run_of_show_share_links_allowed('a0700000-0000-4000-8000-000000002002'),
  'the platform default false makes sharing off for an org without a row');
DELETE FROM public.app_settings WHERE org_id IS NULL AND key = 'run_of_show_share_links';

SELECT set_config('request.jwt.claims','{"sub":"a0700000-0000-4000-8000-000000000101","role":"authenticated"}',true);
SET LOCAL ROLE authenticated;
SELECT lives_ok(
  $$ INSERT INTO public.app_settings (org_id, key, value) VALUES
     ('a0700000-0000-4000-8000-000000002001','run_of_show_share_links','true') $$,
  'an admin writes run_of_show_share_links true');
RESET ROLE;
SELECT is((SELECT count(*)::int FROM public.run_of_show_share_links
            WHERE org_id = 'a0700000-0000-4000-8000-000000002001' AND revoked_at IS NULL), 3,
  'writing true revokes nothing');

SELECT set_config('request.jwt.claims','{"sub":"a0700000-0000-4000-8000-000000000101","role":"authenticated"}',true);
SET LOCAL ROLE authenticated;
SELECT lives_ok(
  $$ UPDATE public.app_settings SET value = 'false'
      WHERE org_id = 'a0700000-0000-4000-8000-000000002001' AND key = 'run_of_show_share_links' $$,
  'an admin switches share links off');
RESET ROLE;
SELECT ok(NOT public.run_of_show_share_links_allowed('a0700000-0000-4000-8000-000000002001'),
  'run_of_show_share_links_allowed is false for org A');
SELECT is((SELECT count(*)::int FROM public.run_of_show_share_links
            WHERE id IN ('a0700000-0000-4000-8000-000000009001','a0700000-0000-4000-8000-000000009002')
              AND revoked_at IS NOT NULL), 2,
  'switching off revokes both live links of the org');
SELECT is((SELECT revoked_at FROM public.run_of_show_share_links WHERE id = 'a0700000-0000-4000-8000-000000009003'),
  NULL::timestamptz, 'an expired link is left as it is');
SELECT is((SELECT revoked_at FROM public.run_of_show_share_links WHERE id = 'a0700000-0000-4000-8000-000000009004'),
  '2000-01-01T00:00:00Z'::timestamptz, 'an already revoked link keeps its first revoked_at');
SELECT is((SELECT revoked_at FROM public.run_of_show_share_links WHERE id = 'a0700000-0000-4000-8000-000000009005'),
  NULL::timestamptz, 'the live link of another org stays live');

-- Saving false again does not revoke a link that exists now (only the switch does).
INSERT INTO public.run_of_show_share_links (id, sheet_id, expires_at) VALUES
  ('a0700000-0000-4000-8000-000000009006','a0700000-0000-4000-8000-000000007001', now() + interval '2 days');
UPDATE public.app_settings SET value = 'false'
 WHERE org_id = 'a0700000-0000-4000-8000-000000002001' AND key = 'run_of_show_share_links';
SELECT is((SELECT revoked_at FROM public.run_of_show_share_links WHERE id = 'a0700000-0000-4000-8000-000000009006'),
  NULL::timestamptz, 'saving false over false revokes nothing');

-- An INSERT straight to false (org B, no row yet) revokes that org's live links.
INSERT INTO public.app_settings (org_id, key, value)
VALUES ('a0700000-0000-4000-8000-000000002002', 'run_of_show_share_links', 'false');
SELECT isnt((SELECT revoked_at FROM public.run_of_show_share_links WHERE id = 'a0700000-0000-4000-8000-000000009005'),
  NULL::timestamptz, 'inserting false for org B revokes its live link');

-- ── 6. revoke_run_of_show_share_links ───────────────────────────────────────
UPDATE public.app_settings SET value = 'true'
 WHERE org_id = 'a0700000-0000-4000-8000-000000002001' AND key = 'run_of_show_share_links';
INSERT INTO public.run_of_show_share_links (id, sheet_id, expires_at) VALUES
  ('a0700000-0000-4000-8000-000000009007','a0700000-0000-4000-8000-000000007001', now() + interval '2 days'),
  ('a0700000-0000-4000-8000-000000009008','a0700000-0000-4000-8000-000000007001', now() + interval '4 days');

SELECT ok(NOT has_function_privilege('anon', 'public.revoke_run_of_show_share_links(uuid)', 'execute'),
  'anon cannot execute revoke_run_of_show_share_links');
SELECT ok(
  (SELECT prosecdef AND proconfig @> ARRAY['search_path=public'] FROM pg_proc
    WHERE oid = 'public.revoke_run_of_show_share_links(uuid)'::regprocedure),
  'revoke_run_of_show_share_links is security definer with a pinned search_path');

SELECT set_config('request.jwt.claims','{"sub":"a0700000-0000-4000-8000-000000000103","role":"authenticated"}',true);
SET LOCAL ROLE authenticated;
SELECT throws_ok(
  $$ SELECT public.revoke_run_of_show_share_links('a0700000-0000-4000-8000-000000002001') $$,
  '42501', 'run_of_show_forbidden', 'an artist cannot turn off all links');
RESET ROLE;

SELECT set_config('request.jwt.claims','{"sub":"a0700000-0000-4000-8000-000000000105","role":"authenticated"}',true);
SET LOCAL ROLE authenticated;
SELECT throws_ok(
  $$ SELECT public.revoke_run_of_show_share_links('a0700000-0000-4000-8000-000000002001') $$,
  '42501', 'run_of_show_forbidden', 'an admin of another org cannot turn off all links');
RESET ROLE;
SELECT is((SELECT count(*)::int FROM public.run_of_show_share_links
            WHERE org_id = 'a0700000-0000-4000-8000-000000002001' AND revoked_at IS NULL
              AND expires_at > now()), 3,
  'the refused calls revoked nothing');

SELECT set_config('request.jwt.claims','{"sub":"a0700000-0000-4000-8000-000000000101","role":"authenticated"}',true);
SET LOCAL ROLE authenticated;
SELECT is(public.revoke_run_of_show_share_links('a0700000-0000-4000-8000-000000002001'), 3,
  'an admin turns off all links and gets the count of live links revoked');
SELECT is((SELECT count(*)::int FROM public.run_of_show_share_links
            WHERE revoked_at IS NULL AND expires_at > now()), 0,
  'the admin now sees no live link of the org');
RESET ROLE;
SELECT is((SELECT revoked_at FROM public.run_of_show_share_links WHERE id = 'a0700000-0000-4000-8000-000000009003'),
  NULL::timestamptz, 'the expired link is not counted or stamped');

SELECT set_config('request.jwt.claims','{"sub":"a0700000-0000-4000-8000-000000000102","role":"authenticated"}',true);
SET LOCAL ROLE authenticated;
SELECT is(public.revoke_run_of_show_share_links('a0700000-0000-4000-8000-000000002001'), 0,
  'a producer with Edit run of show may call it; nothing is left to revoke');
RESET ROLE;

-- ── 7. ensure_run_of_show_sheet and the starting columns ────────────────────
-- Org A's run_of_show_columns row (written by the producer above) holds one column.
SELECT set_config('request.jwt.claims','{"sub":"a0700000-0000-4000-8000-000000000101","role":"authenticated"}',true);
SET LOCAL ROLE authenticated;
SELECT lives_ok(
  $$ SELECT public.ensure_run_of_show_sheet('a0700000-0000-4000-8000-000000004002', 'de') $$,
  'ensure_run_of_show_sheet creates the sheet of date 4002');
SELECT is(
  (SELECT columns FROM public.run_of_show_sheets
    WHERE show_date_id = 'a0700000-0000-4000-8000-000000004002'),
  '[{"key":"cue","label":"Cue","width":140,"visible":true}]'::jsonb,
  'a new sheet takes the org starting columns, labels as typed whatever the language');
RESET ROLE;

UPDATE public.app_settings SET value = '[]'::jsonb
 WHERE org_id = 'a0700000-0000-4000-8000-000000002001' AND key = 'run_of_show_columns';
SELECT set_config('request.jwt.claims','{"sub":"a0700000-0000-4000-8000-000000000101","role":"authenticated"}',true);
SET LOCAL ROLE authenticated;
SELECT lives_ok(
  $$ SELECT public.ensure_run_of_show_sheet('a0700000-0000-4000-8000-000000004003', 'en') $$,
  'ensure_run_of_show_sheet creates the sheet of date 4003');
SELECT is(
  (SELECT columns FROM public.run_of_show_sheets
    WHERE show_date_id = 'a0700000-0000-4000-8000-000000004003'),
  '[]'::jsonb, 'an empty starting column list makes a sheet with no department columns');
RESET ROLE;

-- No org row: the platform default applies.
DELETE FROM public.app_settings
 WHERE org_id = 'a0700000-0000-4000-8000-000000002001' AND key = 'run_of_show_columns';
DELETE FROM public.app_settings WHERE org_id IS NULL AND key = 'run_of_show_columns';
INSERT INTO public.app_settings (org_id, key, value)
VALUES (NULL, 'run_of_show_columns', '[{"key":"stage","label":"Stage","width":200,"visible":false}]');
SELECT set_config('request.jwt.claims','{"sub":"a0700000-0000-4000-8000-000000000101","role":"authenticated"}',true);
SET LOCAL ROLE authenticated;
SELECT lives_ok(
  $$ SELECT public.ensure_run_of_show_sheet('a0700000-0000-4000-8000-000000004004', 'en') $$,
  'ensure_run_of_show_sheet creates the sheet of date 4004');
SELECT is(
  (SELECT columns FROM public.run_of_show_sheets
    WHERE show_date_id = 'a0700000-0000-4000-8000-000000004004'),
  '[{"key":"stage","label":"Stage","width":200,"visible":false}]'::jsonb,
  'without an org row the platform default starting columns apply');
RESET ROLE;
DELETE FROM public.app_settings WHERE org_id IS NULL AND key = 'run_of_show_columns';

-- No setting at all: the localized defaults.
SELECT set_config('request.jwt.claims','{"sub":"a0700000-0000-4000-8000-000000000101","role":"authenticated"}',true);
SET LOCAL ROLE authenticated;
SELECT lives_ok(
  $$ SELECT public.ensure_run_of_show_sheet('a0700000-0000-4000-8000-000000004005', 'de') $$,
  'ensure_run_of_show_sheet creates the sheet of date 4005');
SELECT is(
  (SELECT jsonb_path_query_array(columns, '$[*].label') FROM public.run_of_show_sheets
    WHERE show_date_id = 'a0700000-0000-4000-8000-000000004005'),
  '["Ton","Licht","Video","Notizen"]'::jsonb,
  'without a setting a new sheet gets the localized default columns');
RESET ROLE;

-- A bad stored value (written with triggers off, so past the guard) falls back too.
SET session_replication_role = replica;
INSERT INTO public.app_settings (org_id, key, value)
VALUES ('a0700000-0000-4000-8000-000000002001', 'run_of_show_columns', '{"not":"an array"}');
SET session_replication_role = DEFAULT;
SELECT set_config('request.jwt.claims','{"sub":"a0700000-0000-4000-8000-000000000101","role":"authenticated"}',true);
SET LOCAL ROLE authenticated;
SELECT lives_ok(
  $$ SELECT public.ensure_run_of_show_sheet('a0700000-0000-4000-8000-000000004006', 'en') $$,
  'ensure_run_of_show_sheet creates the sheet of date 4006');
SELECT is(
  (SELECT jsonb_path_query_array(columns, '$[*].label') FROM public.run_of_show_sheets
    WHERE show_date_id = 'a0700000-0000-4000-8000-000000004006'),
  '["Audio","Light","Video","Notes"]'::jsonb,
  'an invalid stored value falls back to the localized default columns');
RESET ROLE;

SELECT * FROM finish();
ROLLBACK;
