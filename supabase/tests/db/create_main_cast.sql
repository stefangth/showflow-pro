-- create_main_cast: names one main cast, adds artists, ranks it priority 1 only in
-- cities that have no priority 1 yet. Never touches existing rankings.
BEGIN;
CREATE EXTENSION IF NOT EXISTS pgtap WITH SCHEMA extensions;
SELECT plan(14);

SET session_replication_role = replica;
INSERT INTO auth.users (id, aud, role, email, email_confirmed_at, raw_app_meta_data, raw_user_meta_data, created_at, updated_at) VALUES
  ('bbbbbbbb-0000-4000-a000-0000000000f1','authenticated','authenticated','mc-admin@test.com',now(),'{"provider":"email"}','{}',now(),now()),
  ('bbbbbbbb-0000-4000-a000-0000000000f2','authenticated','authenticated','mc-producer@test.com',now(),'{"provider":"email"}','{}',now(),now()),
  ('bbbbbbbb-0000-4000-a000-0000000000f3','authenticated','authenticated','mc-outsider@test.com',now(),'{"provider":"email"}','{}',now(),now());
INSERT INTO public.organizations (id, name, slug, org_kind, status) VALUES
  ('cccccccc-0000-4000-a000-0000000000b1','mc-main','mc-main','production','active'),
  ('cccccccc-0000-4000-a000-0000000000b2','mc-other','mc-other','production','active');
INSERT INTO public.org_memberships (org_id, user_id, role) VALUES
  ('cccccccc-0000-4000-a000-0000000000b1','bbbbbbbb-0000-4000-a000-0000000000f1','admin'),
  ('cccccccc-0000-4000-a000-0000000000b1','bbbbbbbb-0000-4000-a000-0000000000f2','producer');
INSERT INTO public.cities (id, org_id, name) VALUES
  ('dddddddd-0000-4000-a000-0000000000d1','cccccccc-0000-4000-a000-0000000000b1','Berlin'),
  ('dddddddd-0000-4000-a000-0000000000d2','cccccccc-0000-4000-a000-0000000000b1','Hamburg');
INSERT INTO public.artists (id, org_id, name, status) VALUES
  ('ffffffff-0000-4000-a000-0000000000b1','cccccccc-0000-4000-a000-0000000000b1','Ann','active'),
  ('ffffffff-0000-4000-a000-0000000000b2','cccccccc-0000-4000-a000-0000000000b1','Ben','active'),
  ('ffffffff-0000-4000-a000-0000000000b3','cccccccc-0000-4000-a000-0000000000b2','Zed','active');
-- Hamburg already has an agency cast at priority 1
INSERT INTO public.casts (id, org_id, name) VALUES
  ('eeeeeeee-0000-4000-a000-0000000000b1','cccccccc-0000-4000-a000-0000000000b1','Existing');
INSERT INTO public.cast_city_priority (cast_id, city_id, priority, org_id) VALUES
  ('eeeeeeee-0000-4000-a000-0000000000b1','dddddddd-0000-4000-a000-0000000000d2',1,'cccccccc-0000-4000-a000-0000000000b1');
-- producer lacks manage_casts
INSERT INTO public.org_capability_policies (org_id, capability, enabled) VALUES
  ('cccccccc-0000-4000-a000-0000000000b1','producer_can_manage_casts',false);
SET session_replication_role = DEFAULT;

CREATE OR REPLACE FUNCTION pg_temp.act_as(_uid text) RETURNS void LANGUAGE plpgsql AS $$
BEGIN
  PERFORM set_config('request.jwt.claims', json_build_object('sub',_uid,'role','authenticated')::text, true);
END $$;

-- producer without capability, outsider
SELECT pg_temp.act_as('bbbbbbbb-0000-4000-a000-0000000000f2');
SET LOCAL ROLE authenticated;
SELECT throws_ok($$SELECT public.create_main_cast('cccccccc-0000-4000-a000-0000000000b1','Main cast',ARRAY['ffffffff-0000-4000-a000-0000000000b1']::uuid[])$$,
  '42501', NULL, 'producer without manage_casts is rejected');
RESET ROLE;
SELECT pg_temp.act_as('bbbbbbbb-0000-4000-a000-0000000000f3');
SET LOCAL ROLE authenticated;
SELECT throws_ok($$SELECT public.create_main_cast('cccccccc-0000-4000-a000-0000000000b1','Main cast',ARRAY['ffffffff-0000-4000-a000-0000000000b1']::uuid[])$$,
  '42501', NULL, 'outsider is rejected');
RESET ROLE;

-- admin validation
SELECT pg_temp.act_as('bbbbbbbb-0000-4000-a000-0000000000f1');
SET LOCAL ROLE authenticated;
SELECT throws_ok($$SELECT public.create_main_cast('cccccccc-0000-4000-a000-0000000000b1','Main cast',ARRAY['ffffffff-0000-4000-a000-0000000000b3']::uuid[])$$,
  '22023', NULL, 'an artist from another org is rejected');
SELECT throws_ok($$SELECT public.create_main_cast('cccccccc-0000-4000-a000-0000000000b1','Main cast',ARRAY[]::uuid[])$$,
  '22023', NULL, 'empty artist list is rejected');
SELECT throws_ok($$SELECT public.create_main_cast('cccccccc-0000-4000-a000-0000000000b1','Main cast',NULL)$$,
  '22023', NULL, 'null artist list is rejected');
SELECT throws_ok($$SELECT public.create_main_cast('cccccccc-0000-4000-a000-0000000000b1','   ',ARRAY['ffffffff-0000-4000-a000-0000000000b1']::uuid[])$$,
  '22023', NULL, 'blank name is rejected');
RESET ROLE;
SELECT is((SELECT count(*)::int FROM public.casts WHERE org_id='cccccccc-0000-4000-a000-0000000000b1' AND name<>'Existing'),
  0, 'failed calls created nothing');

-- happy path
SELECT pg_temp.act_as('bbbbbbbb-0000-4000-a000-0000000000f1');
SET LOCAL ROLE authenticated;
CREATE TEMP TABLE r AS SELECT public.create_main_cast('cccccccc-0000-4000-a000-0000000000b1','  Main cast ',
  ARRAY['ffffffff-0000-4000-a000-0000000000b1','ffffffff-0000-4000-a000-0000000000b2']::uuid[]) AS id;
GRANT SELECT ON r TO PUBLIC;
SELECT is((SELECT count(*)::int FROM public.casts c JOIN r ON r.id=c.id WHERE c.name='Main cast' AND c.org_id='cccccccc-0000-4000-a000-0000000000b1'),
  1, 'the cast exists with a trimmed name');
SELECT is((SELECT count(*)::int FROM public.cast_members m JOIN r ON r.id=m.cast_id),
  2, 'both artists are members');
SELECT is((SELECT priority FROM public.cast_city_priority p JOIN r ON r.id=p.cast_id WHERE p.city_id='dddddddd-0000-4000-a000-0000000000d1'),
  1, 'priority 1 in the city without one');
SELECT is((SELECT count(*)::int FROM public.cast_city_priority p JOIN r ON r.id=p.cast_id WHERE p.city_id='dddddddd-0000-4000-a000-0000000000d2'),
  0, 'no new row in the city that already has a priority 1');
SELECT is((SELECT cast_id FROM public.cast_city_priority WHERE city_id='dddddddd-0000-4000-a000-0000000000d2' AND priority=1),
  'eeeeeeee-0000-4000-a000-0000000000b1'::uuid, 'the existing priority 1 is unchanged');
RESET ROLE;

-- producer with capability
DELETE FROM public.org_capability_policies WHERE org_id='cccccccc-0000-4000-a000-0000000000b1';
SELECT pg_temp.act_as('bbbbbbbb-0000-4000-a000-0000000000f2');
SET LOCAL ROLE authenticated;
SELECT lives_ok($$SELECT public.create_main_cast('cccccccc-0000-4000-a000-0000000000b1','Second',ARRAY['ffffffff-0000-4000-a000-0000000000b1']::uuid[])$$,
  'producer with manage_casts can create');
RESET ROLE;
SELECT is((SELECT count(*)::int FROM public.cast_city_priority WHERE city_id='dddddddd-0000-4000-a000-0000000000d1' AND priority=1),
  1, 'still exactly one priority 1 per city');

SELECT * FROM finish();
ROLLBACK;
