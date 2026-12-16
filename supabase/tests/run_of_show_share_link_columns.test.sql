-- Run of show A2: link name, per-link columns, hashed tokens
-- (20261216220000_run_of_show_share_link_columns.sql and
-- 20261216220100_run_of_show_share_token_hash.sql; plan
-- docs/superpowers/plans/2026-12-16-run-of-show-link-columns.md, Task 1).
--
-- The visible link keys fixtures in section 5 are copied verbatim into the Deno test of
-- visibleLinkKeys (supabase/functions/_shared/shareLinks.test.ts); keep them in step.
-- The hash vector in section 8 is shared with hashShareToken in the same file.
--
-- UUID legend (test-only, rolled back), prefix a0a20000-0000-4000-8000-:
--   users 0000000001NN: 01 admin A, 02 producer A, 03 booked artist (confirmed), 05 admin B
--   orgs  00000000200N: 1 A, 2 B
--   show 000000003001, date 000000004001, artist 000000005001, booking 000000006001,
--   sheet 000000007001, share links 00000000900N
BEGIN;
CREATE EXTENSION IF NOT EXISTS pgtap WITH SCHEMA extensions;
SELECT plan(62);

-- ── Fixtures (triggers off) ─────────────────────────────────────────────────
SET session_replication_role = replica;
INSERT INTO auth.users (id, aud, role, email, email_confirmed_at, raw_app_meta_data, raw_user_meta_data, created_at, updated_at) VALUES
  ('a0a20000-0000-4000-8000-000000000101','authenticated','authenticated','rslc-admin@example.com',now(),'{"provider":"email"}','{}',now(),now()),
  ('a0a20000-0000-4000-8000-000000000102','authenticated','authenticated','rslc-producer@example.com',now(),'{"provider":"email"}','{}',now(),now()),
  ('a0a20000-0000-4000-8000-000000000103','authenticated','authenticated','rslc-booked@example.com',now(),'{"provider":"email"}','{}',now(),now()),
  ('a0a20000-0000-4000-8000-000000000105','authenticated','authenticated','rslc-admin-b@example.com',now(),'{"provider":"email"}','{}',now(),now());

INSERT INTO public.organizations (id, name, slug) VALUES
  ('a0a20000-0000-4000-8000-000000002001','RSLC Org A','rslc-org-a'),
  ('a0a20000-0000-4000-8000-000000002002','RSLC Org B','rslc-org-b');

INSERT INTO public.org_memberships (org_id, user_id, role) VALUES
  ('a0a20000-0000-4000-8000-000000002001','a0a20000-0000-4000-8000-000000000101','admin'),
  ('a0a20000-0000-4000-8000-000000002001','a0a20000-0000-4000-8000-000000000102','producer'),
  ('a0a20000-0000-4000-8000-000000002001','a0a20000-0000-4000-8000-000000000103','artist'),
  ('a0a20000-0000-4000-8000-000000002002','a0a20000-0000-4000-8000-000000000105','admin');

INSERT INTO public.org_entitlements (org_id, feature, enabled) VALUES
  ('a0a20000-0000-4000-8000-000000002001','run_of_show',true),
  ('a0a20000-0000-4000-8000-000000002002','run_of_show',true);

INSERT INTO public.shows (id, org_id, program) VALUES
  ('a0a20000-0000-4000-8000-000000003001','a0a20000-0000-4000-8000-000000002001','RSLC Show');
INSERT INTO public.show_dates (id, show_id, date, org_id, session_1) VALUES
  ('a0a20000-0000-4000-8000-000000004001','a0a20000-0000-4000-8000-000000003001','2099-05-01','a0a20000-0000-4000-8000-000000002001','19:00');
INSERT INTO public.artists (id, name, org_id, user_id) VALUES
  ('a0a20000-0000-4000-8000-000000005001','RSLC Booked','a0a20000-0000-4000-8000-000000002001','a0a20000-0000-4000-8000-000000000103');
INSERT INTO public.bookings (id, show_date_id, artist_id, status, is_understudy, org_id) VALUES
  ('a0a20000-0000-4000-8000-000000006001','a0a20000-0000-4000-8000-000000004001','a0a20000-0000-4000-8000-000000005001','confirmed',false,'a0a20000-0000-4000-8000-000000002001');
-- Producers lose Edit run of show for now; section 9 turns it back on.
INSERT INTO public.org_capabilities (org_id, capability, enabled)
VALUES ('a0a20000-0000-4000-8000-000000002001','producer_can_edit_run_of_show',false);
SET session_replication_role = DEFAULT;

-- Sheet and link as postgres (the org_id derivation trigger fills org_id).
INSERT INTO public.run_of_show_sheets (id, show_date_id) VALUES
  ('a0a20000-0000-4000-8000-000000007001','a0a20000-0000-4000-8000-000000004001');
INSERT INTO public.run_of_show_share_links (id, sheet_id) VALUES
  ('a0a20000-0000-4000-8000-000000009001','a0a20000-0000-4000-8000-000000007001');

-- ── 1. defaults: name null, columns ["title"], kind sheet, share_files false ──
SELECT ok(
  (SELECT name IS NULL AND columns = '["title"]'::jsonb AND kind = 'sheet' AND share_files = false
     FROM public.run_of_show_share_links WHERE id = 'a0a20000-0000-4000-8000-000000009001'),
  'defaults: name null, columns ["title"], kind sheet, share_files false');
SELECT col_not_null('public', 'run_of_show_share_links', 'columns', 'columns is NOT NULL');
SELECT col_not_null('public', 'run_of_show_share_links', 'kind', 'kind is NOT NULL');
SELECT col_not_null('public', 'run_of_show_share_links', 'share_files', 'share_files is NOT NULL');
SELECT col_is_null('public', 'run_of_show_share_links', 'name', 'name is nullable');

-- ── 2. invalid_kind at the table ────────────────────────────────────────────
SELECT throws_ok(
  $$ INSERT INTO public.run_of_show_share_links (sheet_id, kind)
     VALUES ('a0a20000-0000-4000-8000-000000007001', 'bogus') $$,
  '23514', NULL, 'invalid_kind at the table: kind ''bogus'' refused 23514');
SELECT lives_ok(
  $$ INSERT INTO public.run_of_show_share_links (id, sheet_id, kind)
     VALUES ('a0a20000-0000-4000-8000-000000009002', 'a0a20000-0000-4000-8000-000000007001', 'timer') $$,
  'invalid_kind at the table: ''timer'' accepted by the check (the edge refuses it until B2)');

-- ── 3. columns shape ─────────────────────────────────────────────────────────
SELECT throws_ok(
  $$ INSERT INTO public.run_of_show_share_links (sheet_id, columns)
     VALUES ('a0a20000-0000-4000-8000-000000007001', '["time"]') $$,
  '23514', NULL, 'columns shape: missing title refused');
SELECT throws_ok(
  $$ INSERT INTO public.run_of_show_share_links (sheet_id, columns)
     VALUES ('a0a20000-0000-4000-8000-000000007001', '["title","artists"]') $$,
  '23514', NULL, 'columns shape: artists refused');
SELECT throws_ok(
  $$ INSERT INTO public.run_of_show_share_links (sheet_id, columns)
     VALUES ('a0a20000-0000-4000-8000-000000007001', '{"title":true}') $$,
  '23514', NULL, 'columns shape: not an array refused');
SELECT throws_ok(
  $$ INSERT INTO public.run_of_show_share_links (sheet_id, columns)
     VALUES ('a0a20000-0000-4000-8000-000000007001', '["title","time","time"]') $$,
  '23514', NULL, 'columns shape: duplicate refused');
SELECT throws_ok(
  $$ INSERT INTO public.run_of_show_share_links (sheet_id, columns)
     VALUES ('a0a20000-0000-4000-8000-000000007001', '["title",""]') $$,
  '23514', NULL, 'columns shape: empty key refused');
SELECT throws_ok(
  $$ INSERT INTO public.run_of_show_share_links (sheet_id, columns)
     VALUES ('a0a20000-0000-4000-8000-000000007001',
             (SELECT '["title"]'::jsonb || jsonb_agg('k' || i) FROM generate_series(1, 16) i)) $$,
  '23514', NULL, 'columns shape: 17 entries refused');
SELECT throws_ok(
  $$ INSERT INTO public.run_of_show_share_links (sheet_id, columns)
     VALUES ('a0a20000-0000-4000-8000-000000007001', '["title",5]') $$,
  '23514', NULL, 'columns shape: a non-string entry refused');
SELECT throws_ok(
  $$ INSERT INTO public.run_of_show_share_links (sheet_id, columns)
     VALUES ('a0a20000-0000-4000-8000-000000007001', jsonb_build_array('title', repeat('x', 65))) $$,
  '23514', NULL, 'columns shape: a 65 character key refused');
SELECT lives_ok(
  $$ INSERT INTO public.run_of_show_share_links (sheet_id, columns)
     VALUES ('a0a20000-0000-4000-8000-000000007001',
             (SELECT '["title"]'::jsonb || jsonb_agg('k' || i) FROM generate_series(1, 15) i)) $$,
  'columns shape: 16 entries with title accepted');
SELECT lives_ok(
  $$ INSERT INTO public.run_of_show_share_links (sheet_id, columns)
     VALUES ('a0a20000-0000-4000-8000-000000007001', '["light","title","gone_key"]') $$,
  'columns shape: title anywhere, keys no longer on the sheet allowed');
SELECT ok(
  (SELECT provolatile = 'i' FROM pg_proc WHERE oid = 'public.run_of_show_link_columns_valid(jsonb)'::regprocedure),
  'run_of_show_link_columns_valid is immutable');

-- ── 4. name shape ────────────────────────────────────────────────────────────
SELECT throws_ok(
  $$ INSERT INTO public.run_of_show_share_links (sheet_id, name)
     VALUES ('a0a20000-0000-4000-8000-000000007001', '') $$,
  '23514', NULL, 'name shape: blank refused');
SELECT throws_ok(
  $$ INSERT INTO public.run_of_show_share_links (sheet_id, name)
     VALUES ('a0a20000-0000-4000-8000-000000007001', '   ') $$,
  '23514', NULL, 'name shape: spaces only refused');
SELECT throws_ok(
  $$ INSERT INTO public.run_of_show_share_links (sheet_id, name)
     VALUES ('a0a20000-0000-4000-8000-000000007001', ' Lighting desk') $$,
  '23514', NULL, 'name shape: untrimmed refused');
SELECT throws_ok(
  $$ INSERT INTO public.run_of_show_share_links (sheet_id, name)
     VALUES ('a0a20000-0000-4000-8000-000000007001', repeat('n', 61)) $$,
  '23514', NULL, 'name shape: 61 characters refused');
SELECT lives_ok(
  $$ INSERT INTO public.run_of_show_share_links (sheet_id, name)
     VALUES ('a0a20000-0000-4000-8000-000000007001', repeat('n', 60)) $$,
  'name shape: 60 characters accepted');
SELECT lives_ok(
  $$ UPDATE public.run_of_show_share_links SET name = 'Lighting desk'
      WHERE id = 'a0a20000-0000-4000-8000-000000009001' $$,
  'name shape: ''Lighting desk'' accepted');

-- ── 5. visible link keys (fixtures shared with the Deno test) ───────────────
SELECT is(public.run_of_show_visible_link_keys('[]', '{}'),
  '["time","duration","title"]'::jsonb,
  'visible link keys: default sheet gives time, duration, title');
SELECT is(public.run_of_show_visible_link_keys(
    '[{"key":"light","label":"Light","width":160,"visible":true},{"key":"sound","label":"Sound","width":160,"visible":false},{"key":"cam","label":"Camera","width":120,"visible":true}]',
    '{"duration":{"visible":false}}'),
  '["time","title","light","cam"]'::jsonb,
  'visible link keys: hidden Length and hidden department column left out, department keys in sheet array order');
SELECT is(public.run_of_show_visible_link_keys('[]', '{"title":{"visible":false},"time":{"label":"Clock"}}'),
  '["time","duration","title"]'::jsonb,
  'visible link keys: Title hidden still gives title');
SELECT is(public.run_of_show_visible_link_keys(
    '[{"key":"artists","label":"A","width":160,"visible":true}]',
    '{"artists":{"visible":true}}'),
  '["time","duration","title"]'::jsonb,
  'visible link keys: artists never');
SELECT is(public.run_of_show_visible_link_keys('null', 'null'),
  '["time","duration","title"]'::jsonb,
  'visible link keys: bad shapes read as the default sheet');
SELECT ok(
  (SELECT provolatile = 'i' FROM pg_proc WHERE oid = 'public.run_of_show_visible_link_keys(jsonb, jsonb)'::regprocedure),
  'run_of_show_visible_link_keys is immutable');

-- ── 6. backfill ──────────────────────────────────────────────────────────────
SELECT is(
  (SELECT count(*)::int FROM public.run_of_show_share_links
    WHERE NOT columns ? 'title' OR columns ? 'artists'),
  0, 'every existing link has title and no artists after the backfill');

-- ── 7. no plaintext token; token_hash ────────────────────────────────────────
SELECT hasnt_column('public', 'run_of_show_share_links', 'token', 'no plaintext token: hasnt_column token');
SELECT is(
  (SELECT array_agg(column_name::text ORDER BY column_name) FROM information_schema.columns
    WHERE table_schema = 'public' AND table_name = 'run_of_show_share_links'
      AND column_name LIKE '%token%'),
  ARRAY['token_hash'],
  'no plaintext token: the only column whose name contains token is token_hash');
SELECT col_not_null('public', 'run_of_show_share_links', 'token_hash', 'token_hash is NOT NULL');
SELECT ok(
  (SELECT token_hash ~ '^[0-9a-f]{64}$' FROM public.run_of_show_share_links
    WHERE id = 'a0a20000-0000-4000-8000-000000009001'),
  'token_hash: default fills it with 64 lowercase hex');
SELECT isnt(
  (SELECT token_hash FROM public.run_of_show_share_links WHERE id = 'a0a20000-0000-4000-8000-000000009001'),
  (SELECT token_hash FROM public.run_of_show_share_links WHERE id = 'a0a20000-0000-4000-8000-000000009002'),
  'token_hash: two defaults differ');
SELECT throws_ok(
  $$ INSERT INTO public.run_of_show_share_links (sheet_id, token_hash)
     VALUES ('a0a20000-0000-4000-8000-000000007001', upper(repeat('ab', 32))) $$,
  '23514', NULL, 'token_hash: shape check refuses uppercase');
SELECT throws_ok(
  $$ INSERT INTO public.run_of_show_share_links (sheet_id, token_hash)
     VALUES ('a0a20000-0000-4000-8000-000000007001', repeat('a', 63)) $$,
  '23514', NULL, 'token_hash: shape check refuses 63 characters');
SELECT lives_ok(
  $$ INSERT INTO public.run_of_show_share_links (sheet_id, token_hash)
     VALUES ('a0a20000-0000-4000-8000-000000007001', repeat('ab', 32)) $$,
  'token_hash: an explicit lowercase hash is accepted');
SELECT throws_ok(
  $$ INSERT INTO public.run_of_show_share_links (sheet_id, token_hash)
     VALUES ('a0a20000-0000-4000-8000-000000007001', repeat('ab', 32)) $$,
  '23505', NULL, 'token_hash: duplicate refused 23505');
SELECT has_index('public', 'run_of_show_share_links', 'run_of_show_share_links_token_hash_key',
  'token_hash has the unique index run_of_show_share_links_token_hash_key');

-- ── 8. run_of_show_share_token_hash ──────────────────────────────────────────
SELECT is(public.run_of_show_share_token_hash(repeat('0123456789abcdef', 4)),
  'a8ae6e6ee929abea3afcfc5258c8ccd6f85273e0d4626d26c7279f3250f77c8e',
  'run_of_show_share_token_hash matches the shared vector');
SELECT ok(
  (SELECT provolatile = 'i' FROM pg_proc WHERE oid = 'public.run_of_show_share_token_hash(text)'::regprocedure),
  'run_of_show_share_token_hash is immutable');
SELECT ok(NOT has_function_privilege('anon', 'public.run_of_show_share_token_hash(text)', 'execute'),
  'anon cannot execute run_of_show_share_token_hash');
SELECT ok(NOT has_function_privilege('authenticated', 'public.run_of_show_share_token_hash(text)', 'execute'),
  'authenticated cannot execute run_of_show_share_token_hash');
SELECT ok(has_function_privilege('service_role', 'public.run_of_show_share_token_hash(text)', 'execute'),
  'service_role can execute run_of_show_share_token_hash');

-- ── 9. reads and column privileges ───────────────────────────────────────────
SELECT ok(NOT has_column_privilege('authenticated', 'public.run_of_show_share_links', 'token_hash', 'SELECT'),
  'authenticated has no SELECT on token_hash');
SELECT ok(has_column_privilege('service_role', 'public.run_of_show_share_links', 'token_hash', 'SELECT'),
  'service_role keeps SELECT on token_hash');
SELECT ok(NOT has_table_privilege('anon', 'public.run_of_show_share_links', 'SELECT'),
  'anon has no SELECT privilege on run_of_show_share_links');

SELECT set_config('request.jwt.claims','{"sub":"a0a20000-0000-4000-8000-000000000101","role":"authenticated"}',true);
SET LOCAL ROLE authenticated;
SELECT is(
  (SELECT name || ' ' || columns::text || ' ' || kind FROM public.run_of_show_share_links
    WHERE id = 'a0a20000-0000-4000-8000-000000009001'),
  'Lighting desk ["title"] sheet',
  'editor selects id, name, columns, kind');
SELECT lives_ok(
  $$ SELECT id, org_id, sheet_id, name, columns, kind, share_files, expires_at, revoked_at, created_by, created_at
       FROM public.run_of_show_share_links $$,
  'editor selects every granted column');
SELECT throws_ok(
  $$ SELECT token_hash FROM public.run_of_show_share_links $$,
  '42501', NULL, 'editor selecting token_hash gives 42501');
SELECT throws_ok(
  $$ SELECT * FROM public.run_of_show_share_links $$,
  '42501', NULL, 'editor selecting * gives 42501');
SELECT ok(
  (SELECT count(*) FROM public.run_of_show_share_links
    WHERE id = 'a0a20000-0000-4000-8000-000000009001') = 1,
  'reads: admin A sees the org A link');

-- ── 10. no direct writes ─────────────────────────────────────────────────────
SELECT throws_ok(
  $$ INSERT INTO public.run_of_show_share_links (sheet_id, org_id)
     VALUES ('a0a20000-0000-4000-8000-000000007001', 'a0a20000-0000-4000-8000-000000002001') $$,
  '42501', NULL, 'no direct writes: admin insert refused (no write policy)');
UPDATE public.run_of_show_share_links SET name = 'Hijacked'
 WHERE id = 'a0a20000-0000-4000-8000-000000009001';
RESET ROLE;
SELECT is(
  (SELECT name FROM public.run_of_show_share_links WHERE id = 'a0a20000-0000-4000-8000-000000009001'),
  'Lighting desk', 'no direct writes: admin update refused (no write policy, the row is unchanged)');

SELECT set_config('request.jwt.claims','{"sub":"a0a20000-0000-4000-8000-000000000105","role":"authenticated"}',true);
SET LOCAL ROLE authenticated;
SELECT is((SELECT count(*)::int FROM public.run_of_show_share_links), 0,
  'reads: admin B reads zero link rows');
RESET ROLE;

SELECT set_config('request.jwt.claims','{"sub":"a0a20000-0000-4000-8000-000000000102","role":"authenticated"}',true);
SET LOCAL ROLE authenticated;
SELECT is((SELECT count(*)::int FROM public.run_of_show_share_links), 0,
  'reads: producer without the capability reads zero link rows');
RESET ROLE;

SELECT set_config('request.jwt.claims','{"sub":"a0a20000-0000-4000-8000-000000000103","role":"authenticated"}',true);
SET LOCAL ROLE authenticated;
SELECT is((SELECT count(*)::int FROM public.run_of_show_share_links), 0,
  'reads: the booked artist reads zero link rows');
RESET ROLE;

SET session_replication_role = replica;
DELETE FROM public.org_capabilities
 WHERE org_id = 'a0a20000-0000-4000-8000-000000002001' AND capability = 'producer_can_edit_run_of_show';
SET session_replication_role = DEFAULT;
SELECT set_config('request.jwt.claims','{"sub":"a0a20000-0000-4000-8000-000000000102","role":"authenticated"}',true);
SET LOCAL ROLE authenticated;
SELECT ok(
  (SELECT count(*) FROM public.run_of_show_share_links WHERE id = 'a0a20000-0000-4000-8000-000000009001') = 1,
  'reads: a producer with the capability sees the link (and still not its hash)');
RESET ROLE;

SET LOCAL ROLE anon;
SELECT throws_ok(
  $$ SELECT id FROM public.run_of_show_share_links $$,
  '42501', NULL, 'reads: anon gets 42501 on select');
RESET ROLE;

-- ── 11. sample guard ─────────────────────────────────────────────────────────
SELECT ok(
  EXISTS (SELECT 1 FROM pg_trigger
           WHERE tgrelid = 'public.run_of_show_share_links'::regclass
             AND tgname = 'zz_sample_readonly_guard' AND NOT tgisinternal),
  'sample guard still attached');

SELECT * FROM finish();
ROLLBACK;
