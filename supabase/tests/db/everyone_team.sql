-- Automatic "Everyone" team for staffing orgs. The sync is ADD-ONLY: it never updates or
-- deletes rows and never touches an existing ranking.
-- Spec: docs/superpowers/specs/2026-12-02-quick-start-per-workspace-type-design.md
BEGIN;
CREATE EXTENSION IF NOT EXISTS pgtap WITH SCHEMA extensions;
SELECT plan(35);

SET session_replication_role = replica;
INSERT INTO auth.users (id, aud, role, email, email_confirmed_at, raw_app_meta_data, raw_user_meta_data, created_at, updated_at) VALUES
  ('bbbbbbbb-0000-4000-a000-0000000000e1','authenticated','authenticated','ev-admin@test.com',now(),'{"provider":"email"}','{}',now(),now()),
  ('bbbbbbbb-0000-4000-a000-0000000000e2','authenticated','authenticated','ev-outsider@test.com',now(),'{"provider":"email"}','{}',now(),now());

INSERT INTO public.organizations (id, name, slug, org_kind, status) VALUES
  ('cccccccc-0000-4000-a000-0000000000a1','ev-main','ev-main','staffing','active'),
  ('cccccccc-0000-4000-a000-0000000000a2','ev-agency','ev-agency','staffing','active'),
  ('cccccccc-0000-4000-a000-0000000000a3','ev-manual','ev-manual','staffing','active'),
  ('cccccccc-0000-4000-a000-0000000000a4','ev-kind','ev-kind','staffing','active'),
  ('cccccccc-0000-4000-a000-0000000000a5','ev-prod','ev-prod','production','active'),
  ('cccccccc-0000-4000-a000-0000000000a6','ev-hascast','ev-hascast','staffing','active');

INSERT INTO public.org_memberships (org_id, user_id, role) VALUES
  ('cccccccc-0000-4000-a000-0000000000a1','bbbbbbbb-0000-4000-a000-0000000000e1','admin'),
  ('cccccccc-0000-4000-a000-0000000000a3','bbbbbbbb-0000-4000-a000-0000000000e1','admin');

INSERT INTO public.cities (id, org_id, name) VALUES
  ('dddddddd-0000-4000-a000-0000000000c1','cccccccc-0000-4000-a000-0000000000a1','Berlin'),
  ('dddddddd-0000-4000-a000-0000000000c2','cccccccc-0000-4000-a000-0000000000a1','Hamburg'),
  ('dddddddd-0000-4000-a000-0000000000c3','cccccccc-0000-4000-a000-0000000000a2','Cologne');
SET session_replication_role = DEFAULT;

CREATE OR REPLACE FUNCTION pg_temp.act_as(_uid text) RETURNS void LANGUAGE plpgsql AS $$
BEGIN
  PERFORM set_config('request.jwt.claims', json_build_object('sub',_uid,'role','authenticated')::text, true);
END $$;

-- ===== Main org: staffing, two cities, no casts =====
INSERT INTO public.artists (id, org_id, name, status) VALUES
  ('ffffffff-0000-4000-a000-0000000000a1','cccccccc-0000-4000-a000-0000000000a1','Ann','active');

SELECT is((SELECT count(*)::int FROM public.casts WHERE org_id='cccccccc-0000-4000-a000-0000000000a1' AND auto_kind='everyone'),
  1, 'first active artist of a staffing org creates one Everyone team');
SELECT results_eq($$SELECT name, auto_sync FROM public.casts WHERE org_id='cccccccc-0000-4000-a000-0000000000a1' AND auto_kind='everyone'$$,
  $$VALUES ('Everyone'::text, true)$$, 'Everyone is named Everyone and syncs automatically');
SELECT is((SELECT count(*)::int FROM public.cast_members m JOIN public.casts c ON c.id=m.cast_id
  WHERE c.auto_kind='everyone' AND c.org_id='cccccccc-0000-4000-a000-0000000000a1' AND m.artist_id='ffffffff-0000-4000-a000-0000000000a1'),
  1, 'the first artist is a member');
SELECT is((SELECT count(*)::int FROM public.cast_city_priority p JOIN public.casts c ON c.id=p.cast_id
  WHERE c.auto_kind='everyone' AND c.org_id='cccccccc-0000-4000-a000-0000000000a1' AND p.priority=1),
  2, 'Everyone is priority 1 in each existing city');

-- Two first artists inserted at once both reach the insert; the loser must get the
-- winner's id back instead of failing on casts_one_everyone_per_org.
SELECT is(public.ensure_everyone_team('cccccccc-0000-4000-a000-0000000000a1'),
  (SELECT id FROM public.casts WHERE org_id='cccccccc-0000-4000-a000-0000000000a1' AND auto_kind='everyone'),
  'ensure_everyone_team returns the existing Everyone id without error');
SELECT ok(pg_get_functiondef('public.ensure_everyone_team(uuid)'::regprocedure)
  ~* 'insert into public\.casts[^;]*on conflict do nothing',
  'the Everyone insert tolerates a concurrent insert of the same team');
SELECT ok(NOT has_function_privilege('authenticated', 'public.ensure_everyone_team(uuid)', 'execute'),
  'authenticated still cannot call ensure_everyone_team');
SELECT ok(pg_get_functiondef('public.everyone_sync_artist()'::regprocedure)
  ~* 'pg_advisory_xact_lock',
  'two first artists in one org serialize on a per-org lock');
SELECT ok(has_function_privilege('service_role', 'public.ensure_everyone_team(uuid)', 'execute'),
  'service_role can still call ensure_everyone_team');

INSERT INTO public.artists (id, org_id, name, status) VALUES
  ('ffffffff-0000-4000-a000-0000000000a2','cccccccc-0000-4000-a000-0000000000a1','Ben','active');
SELECT is((SELECT count(*)::int FROM public.cast_members WHERE artist_id='ffffffff-0000-4000-a000-0000000000a2'),
  1, 'a second active artist joins Everyone');
SELECT is((SELECT count(*)::int FROM public.casts WHERE org_id='cccccccc-0000-4000-a000-0000000000a1' AND auto_kind='everyone'),
  1, 'still exactly one Everyone');

INSERT INTO public.artists (id, org_id, name, status) VALUES
  ('ffffffff-0000-4000-a000-0000000000a3','cccccccc-0000-4000-a000-0000000000a1','Cy','inactive');
SELECT is((SELECT count(*)::int FROM public.cast_members WHERE artist_id='ffffffff-0000-4000-a000-0000000000a3'),
  0, 'an artist inserted inactive is not a member');
UPDATE public.artists SET status='active' WHERE id='ffffffff-0000-4000-a000-0000000000a3';
SELECT is((SELECT count(*)::int FROM public.cast_members WHERE artist_id='ffffffff-0000-4000-a000-0000000000a3'),
  1, 'the artist joins when updated to active');

UPDATE public.artists SET status='inactive' WHERE id='ffffffff-0000-4000-a000-0000000000a1';
SELECT is((SELECT count(*)::int FROM public.cast_members WHERE artist_id='ffffffff-0000-4000-a000-0000000000a1'),
  1, 'a member set to inactive stays a member');

-- bulk import as the org admin
SELECT pg_temp.act_as('bbbbbbbb-0000-4000-a000-0000000000e1');
SET LOCAL ROLE authenticated;
SELECT lives_ok($$SELECT public.bulk_import_artists('cccccccc-0000-4000-a000-0000000000a1',
  '[{"name":"Di","email":"di@ev.test"},{"name":"Ed","email":"ed@ev.test"},{"name":"Flo","email":"flo@ev.test"}]'::jsonb)$$,
  'bulk import runs as admin');
RESET ROLE;
SELECT is((SELECT count(*)::int FROM public.cast_members m JOIN public.casts c ON c.id=m.cast_id
  WHERE c.auto_kind='everyone' AND c.org_id='cccccccc-0000-4000-a000-0000000000a1'),
  6, 'bulk import adds 3 new members');
SELECT is((SELECT count(DISTINCT artist_id)::int FROM public.cast_members m JOIN public.casts c ON c.id=m.cast_id
  WHERE c.auto_kind='everyone' AND c.org_id='cccccccc-0000-4000-a000-0000000000a1'),
  6, 'no duplicate memberships');

INSERT INTO public.cities (id, org_id, name) VALUES
  ('dddddddd-0000-4000-a000-0000000000c4','cccccccc-0000-4000-a000-0000000000a1','Munich');
SELECT is((SELECT p.priority FROM public.cast_city_priority p JOIN public.casts c ON c.id=p.cast_id
  WHERE c.auto_kind='everyone' AND p.city_id='dddddddd-0000-4000-a000-0000000000c4'),
  1, 'a new city ranks Everyone first');

-- ===== Agency org: own team ranked first, Everyone second =====
INSERT INTO public.artists (id, org_id, name, status) VALUES
  ('ffffffff-0000-4000-a000-0000000000b1','cccccccc-0000-4000-a000-0000000000a2','Gus','active');
INSERT INTO public.casts (id, org_id, name) VALUES
  ('99999999-0000-4000-a000-0000000000b1','cccccccc-0000-4000-a000-0000000000a2','Agency team');
UPDATE public.cast_city_priority SET priority = 2
  WHERE city_id='dddddddd-0000-4000-a000-0000000000c3';
INSERT INTO public.cast_city_priority (cast_id, city_id, priority) VALUES
  ('99999999-0000-4000-a000-0000000000b1','dddddddd-0000-4000-a000-0000000000c3',1);
INSERT INTO public.artists (id, org_id, name, status) VALUES
  ('ffffffff-0000-4000-a000-0000000000b2','cccccccc-0000-4000-a000-0000000000a2','Hal','active');
INSERT INTO public.cities (id, org_id, name) VALUES
  ('dddddddd-0000-4000-a000-0000000000c5','cccccccc-0000-4000-a000-0000000000a2','Dresden');
SELECT results_eq($$SELECT c.name, p.priority FROM public.cast_city_priority p JOIN public.casts c ON c.id=p.cast_id
  WHERE p.city_id='dddddddd-0000-4000-a000-0000000000c3' ORDER BY p.priority$$,
  $$VALUES ('Agency team'::text, 1), ('Everyone'::text, 2)$$, 'the agency ranking in an existing city is untouched');
SELECT is((SELECT count(*)::int FROM public.cast_members m JOIN public.casts c ON c.id=m.cast_id
  WHERE c.auto_kind='everyone' AND m.artist_id='ffffffff-0000-4000-a000-0000000000b2'),
  1, 'a new artist still joins Everyone');
SELECT is((SELECT p.priority FROM public.cast_city_priority p JOIN public.casts c ON c.id=p.cast_id
  WHERE c.auto_kind='everyone' AND p.city_id='dddddddd-0000-4000-a000-0000000000c5'),
  1, 'a new city ranks Everyone first');
SELECT is((SELECT auto_sync FROM public.casts WHERE auto_kind='everyone' AND org_id='cccccccc-0000-4000-a000-0000000000a2'),
  true, 'the agency ranking does not stop the sync');

-- ===== Manual switch =====
INSERT INTO public.artists (id, org_id, name, status) VALUES
  ('ffffffff-0000-4000-a000-0000000000c1','cccccccc-0000-4000-a000-0000000000a3','Ida','active');
SELECT pg_temp.act_as('bbbbbbbb-0000-4000-a000-0000000000e2');
SET LOCAL ROLE authenticated;
SELECT throws_ok($$SELECT public.set_everyone_manual('cccccccc-0000-4000-a000-0000000000a3')$$,
  '42501', NULL, 'an outsider cannot switch Everyone to manual');
RESET ROLE;
SELECT pg_temp.act_as('bbbbbbbb-0000-4000-a000-0000000000e1');
SET LOCAL ROLE authenticated;
SELECT lives_ok($$SELECT public.set_everyone_manual('cccccccc-0000-4000-a000-0000000000a3')$$,
  'an admin can switch Everyone to manual');
RESET ROLE;
SELECT is((SELECT auto_sync FROM public.casts WHERE auto_kind='everyone' AND org_id='cccccccc-0000-4000-a000-0000000000a3'),
  false, 'auto_sync is off after the switch');

-- The switch is one-way: the client cannot write the auto flags directly, only rename.
SET LOCAL ROLE authenticated;
SELECT throws_ok($$UPDATE public.casts SET auto_sync = true
  WHERE auto_kind='everyone' AND org_id='cccccccc-0000-4000-a000-0000000000a3'$$,
  '42501', NULL, 'a client cannot turn the sync back on');
SELECT throws_ok($$UPDATE public.casts SET auto_kind = NULL
  WHERE auto_kind='everyone' AND org_id='cccccccc-0000-4000-a000-0000000000a3'$$,
  '42501', NULL, 'a client cannot clear auto_kind');
SELECT throws_ok($$INSERT INTO public.casts (org_id, name, auto_sync)
  VALUES ('cccccccc-0000-4000-a000-0000000000a3', 'Sneaky', true)$$,
  '42501', NULL, 'a client cannot create a syncing cast');
UPDATE public.casts SET name = 'Alle'
  WHERE auto_kind='everyone' AND org_id='cccccccc-0000-4000-a000-0000000000a3';
RESET ROLE;
SELECT is((SELECT name FROM public.casts WHERE auto_kind='everyone' AND org_id='cccccccc-0000-4000-a000-0000000000a3'),
  'Alle', 'a client can still rename Everyone');
INSERT INTO public.artists (id, org_id, name, status) VALUES
  ('ffffffff-0000-4000-a000-0000000000c2','cccccccc-0000-4000-a000-0000000000a3','Jo','active');
SELECT is((SELECT count(*)::int FROM public.cast_members WHERE artist_id='ffffffff-0000-4000-a000-0000000000c2'),
  0, 'the next artist is not added in manual mode');

-- ===== Kind change =====
INSERT INTO public.artists (id, org_id, name, status) VALUES
  ('ffffffff-0000-4000-a000-0000000000d1','cccccccc-0000-4000-a000-0000000000a4','Kai','active');
UPDATE public.organizations SET org_kind='production' WHERE id='cccccccc-0000-4000-a000-0000000000a4';
SELECT is((SELECT auto_sync FROM public.casts WHERE auto_kind='everyone' AND org_id='cccccccc-0000-4000-a000-0000000000a4'),
  false, 'leaving staffing stops the sync');

-- ===== Production org =====
INSERT INTO public.artists (id, org_id, name, status) VALUES
  ('ffffffff-0000-4000-a000-0000000000e1','cccccccc-0000-4000-a000-0000000000a5','Lou','active');
SELECT is((SELECT count(*)::int FROM public.casts WHERE org_id='cccccccc-0000-4000-a000-0000000000a5' AND auto_kind='everyone'),
  0, 'a production org gets no Everyone');
INSERT INTO public.casts (org_id, name) VALUES ('cccccccc-0000-4000-a000-0000000000a5','Own team');
UPDATE public.organizations SET org_kind='staffing' WHERE id='cccccccc-0000-4000-a000-0000000000a5';
INSERT INTO public.artists (id, org_id, name, status) VALUES
  ('ffffffff-0000-4000-a000-0000000000e2','cccccccc-0000-4000-a000-0000000000a5','Moe','active');
SELECT is((SELECT count(*)::int FROM public.casts WHERE org_id='cccccccc-0000-4000-a000-0000000000a5' AND auto_kind='everyone'),
  0, 'switching to staffing with a cast and adding an artist creates no Everyone');

-- ===== Staffing org that already has a cast =====
INSERT INTO public.casts (org_id, name) VALUES ('cccccccc-0000-4000-a000-0000000000a6','Existing team');
INSERT INTO public.artists (id, org_id, name, status) VALUES
  ('ffffffff-0000-4000-a000-0000000000f1','cccccccc-0000-4000-a000-0000000000a6','Nia','active');
SELECT is((SELECT count(*)::int FROM public.casts WHERE org_id='cccccccc-0000-4000-a000-0000000000a6' AND auto_kind='everyone'),
  0, 'a staffing org that already has a cast gets no Everyone');
SELECT is((SELECT count(*)::int FROM public.casts WHERE org_id='cccccccc-0000-4000-a000-0000000000a6'),
  1, 'its cast list is untouched');

SELECT * FROM finish();
ROLLBACK;
