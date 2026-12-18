-- Sport workspace type: CHECK widened, set_org_kind and provision_org accept it, sport
-- orgs get the sport starter catalog, the theatre sample card stays hidden, and no
-- automatic Everyone team is created.
BEGIN;
CREATE EXTENSION IF NOT EXISTS pgtap WITH SCHEMA extensions;
SELECT plan(23);

SET session_replication_role = replica;
INSERT INTO auth.users (id, aud, role, email, email_confirmed_at, raw_app_meta_data, raw_user_meta_data, created_at, updated_at) VALUES
  ('aaaaaaaa-0000-4000-a000-0000000005a1','authenticated','authenticated','sport-super@test.com',now(),'{"provider":"email"}','{}',now(),now()),
  ('aaaaaaaa-0000-4000-a000-0000000005a2','authenticated','authenticated','sport-admin@test.com',now(),'{"provider":"email"}','{}',now(),now());
INSERT INTO public.platform_admins (user_id) VALUES ('aaaaaaaa-0000-4000-a000-0000000005a1');
INSERT INTO public.organizations (id, name, slug) VALUES
  ('cccccccc-0000-4000-a000-0000000005c1','Sport Kind Org','sport-kind-org');
INSERT INTO public.org_memberships (org_id, user_id, role) VALUES
  ('cccccccc-0000-4000-a000-0000000005c1','aaaaaaaa-0000-4000-a000-0000000005a2','admin');
-- Deterministic theatre template (the production one is global and may be edited).
INSERT INTO public.app_settings (org_id, key, value) VALUES
  (NULL,'starter_catalog_template','{"skills":["Vocals","Dance","Acrobatics","Aerial","Juggling","Comedy","Magic","Live Music"],"cities":[],"casts":[{"name":"Main Cast","description":"Default cast"}]}'::jsonb)
ON CONFLICT (org_id, key) DO UPDATE SET value = EXCLUDED.value;
SET session_replication_role = DEFAULT;

CREATE OR REPLACE FUNCTION pg_temp.act_as(_uid text) RETURNS void LANGUAGE plpgsql AS $$
BEGIN
  PERFORM set_config('request.jwt.claims', json_build_object('sub',_uid,'role','authenticated')::text, true);
END $$;

-- CHECK constraint
SELECT lives_ok(
  $$ UPDATE public.organizations SET org_kind='sport' WHERE id='cccccccc-0000-4000-a000-0000000005c1' $$,
  'sport is an accepted org_kind');
SELECT throws_ok(
  $$ UPDATE public.organizations SET org_kind='circus' WHERE id='cccccccc-0000-4000-a000-0000000005c1' $$,
  '23514', NULL, 'unknown kind still rejected');

-- set_org_kind as org admin
UPDATE public.organizations SET org_kind='production' WHERE id='cccccccc-0000-4000-a000-0000000005c1';
SELECT pg_temp.act_as('aaaaaaaa-0000-4000-a000-0000000005a2');
SET LOCAL ROLE authenticated;
SELECT lives_ok(
  $$ SELECT public.set_org_kind('cccccccc-0000-4000-a000-0000000005c1','sport') $$,
  'org admin can set sport');
RESET ROLE;
SELECT is((SELECT org_kind FROM public.organizations WHERE id='cccccccc-0000-4000-a000-0000000005c1'),
  'sport', 'org_kind updated to sport');

-- provision_org sport / staffing
SELECT pg_temp.act_as('aaaaaaaa-0000-4000-a000-0000000005a1');
SET LOCAL ROLE authenticated;
SELECT lives_ok(
  $$ SELECT public.provision_org('Sport Prov','sport-prov','sport-first@test.com','admin','sport') $$,
  'provision_org accepts sport');
SELECT lives_ok(
  $$ SELECT public.provision_org('Staff Prov','staff-prov','staff-first@test.com','admin','staffing') $$,
  'provision_org still accepts staffing');
RESET ROLE;

SELECT results_eq(
  $$ SELECT s.name FROM public.skills s JOIN public.organizations o ON o.id=s.org_id WHERE o.slug='sport-prov' ORDER BY s.name COLLATE "C" $$,
  $$ VALUES ('Anthem singer'::text),('DJ'),('Dance team'),('Half time act'),('MC'),('Mascot') $$,
  'sport org gets the sport roles');
SELECT results_eq(
  $$ SELECT c.name FROM public.casts c JOIN public.organizations o ON o.id=c.org_id WHERE o.slug='sport-prov' $$,
  $$ VALUES ('Main roster'::text) $$,
  'sport org gets exactly one Main roster');
SELECT results_eq(
  $$ SELECT (SELECT count(*)::int FROM public.skills s WHERE s.org_id=o.id),
            (SELECT string_agg(c.name, ',') FROM public.casts c WHERE c.org_id=o.id)
       FROM public.organizations o WHERE o.slug='staff-prov' $$,
  $$ VALUES (8, 'Main Cast'::text) $$,
  'staffing org still gets the eight theatre skills and Main Cast');

-- sample card and Everyone team
SELECT is(public.sample_available('sport','en'), false, 'no sample for sport, so the card stays hidden');
INSERT INTO public.artists (org_id, name, status) VALUES ('cccccccc-0000-4000-a000-0000000005c1','Sport Ann','active');
SELECT is((SELECT count(*)::int FROM public.casts WHERE org_id='cccccccc-0000-4000-a000-0000000005c1' AND auto_kind='everyone'),
  0, 'sport org gets no automatic Everyone team');

-- German starter roster rename (sport_starter_roster_de)
SET session_replication_role = replica;
INSERT INTO public.organizations (id, name, slug, org_kind) VALUES
  ('cccccccc-0000-4000-a000-0000000005d1','Sport De','sport-de','sport'),
  ('cccccccc-0000-4000-a000-0000000005d2','Sport Renamed','sport-renamed','sport'),
  ('cccccccc-0000-4000-a000-0000000005d3','Sport Clash','sport-clash','sport'),
  ('cccccccc-0000-4000-a000-0000000005d4','Prod Roster','prod-roster','production'),
  ('cccccccc-0000-4000-a000-0000000005d5','Sport En','sport-en','sport');
INSERT INTO public.casts (org_id, name, description) VALUES
  ('cccccccc-0000-4000-a000-0000000005d1','Main roster','Default roster'),
  ('cccccccc-0000-4000-a000-0000000005d2','A-Team','Default roster'),
  ('cccccccc-0000-4000-a000-0000000005d3','Main roster','Default roster'),
  ('cccccccc-0000-4000-a000-0000000005d3','Stammkader','Own'),
  ('cccccccc-0000-4000-a000-0000000005d4','Main roster','Default roster'),
  ('cccccccc-0000-4000-a000-0000000005d5','Main roster','Default roster');
SET session_replication_role = DEFAULT;

INSERT INTO public.app_settings (org_id, key, value) VALUES ('cccccccc-0000-4000-a000-0000000005d1','org_language','"de"'::jsonb);
SELECT results_eq(
  $$ SELECT name, description FROM public.casts WHERE org_id='cccccccc-0000-4000-a000-0000000005d1' $$,
  $$ VALUES ('Stammkader'::text,'Standardkader'::text) $$,
  'sport org choosing German gets Stammkader');

UPDATE public.app_settings SET value='"en"'::jsonb WHERE org_id='cccccccc-0000-4000-a000-0000000005d1' AND key='org_language';
UPDATE public.app_settings SET value='"de"'::jsonb WHERE org_id='cccccccc-0000-4000-a000-0000000005d1' AND key='org_language';
SELECT results_eq(
  $$ SELECT count(*)::int, min(name) FROM public.casts WHERE org_id='cccccccc-0000-4000-a000-0000000005d1' $$,
  $$ VALUES (1, 'Stammkader'::text) $$,
  'switching en then de again keeps one Stammkader');

INSERT INTO public.app_settings (org_id, key, value) VALUES ('cccccccc-0000-4000-a000-0000000005d2','org_language','"de"'::jsonb);
SELECT results_eq(
  $$ SELECT name FROM public.casts WHERE org_id='cccccccc-0000-4000-a000-0000000005d2' $$,
  $$ VALUES ('A-Team'::text) $$,
  'an admin-renamed roster is left alone');

INSERT INTO public.app_settings (org_id, key, value) VALUES ('cccccccc-0000-4000-a000-0000000005d3','org_language','"de"'::jsonb);
SELECT results_eq(
  $$ SELECT name FROM public.casts WHERE org_id='cccccccc-0000-4000-a000-0000000005d3' ORDER BY name COLLATE "C" $$,
  $$ VALUES ('Main roster'::text),('Stammkader') $$,
  'an existing Stammkader blocks the rename');

INSERT INTO public.app_settings (org_id, key, value) VALUES ('cccccccc-0000-4000-a000-0000000005d4','org_language','"de"'::jsonb);
SELECT results_eq(
  $$ SELECT name FROM public.casts WHERE org_id='cccccccc-0000-4000-a000-0000000005d4' $$,
  $$ VALUES ('Main roster'::text) $$,
  'a production org is not renamed');

INSERT INTO public.app_settings (org_id, key, value) VALUES ('cccccccc-0000-4000-a000-0000000005d5','org_language','"en"'::jsonb);
SELECT results_eq(
  $$ SELECT name FROM public.casts WHERE org_id='cccccccc-0000-4000-a000-0000000005d5' $$,
  $$ VALUES ('Main roster'::text) $$,
  'English does not rename');

-- later German choice renames the roster (en first, then de)
UPDATE public.app_settings SET value='"de"'::jsonb WHERE org_id='cccccccc-0000-4000-a000-0000000005d5' AND key='org_language';
SELECT results_eq(
  $$ SELECT name FROM public.casts WHERE org_id='cccccccc-0000-4000-a000-0000000005d5' $$,
  $$ VALUES ('Stammkader'::text) $$,
  'en then de renames on the update');

-- a platform default row (org_id null) does nothing and does not error
SELECT lives_ok(
  $$ INSERT INTO public.app_settings (org_id, key, value) VALUES (NULL,'org_language','"de"'::jsonb) ON CONFLICT (org_id, key) DO UPDATE SET value=EXCLUDED.value $$,
  'platform default org_language row is ignored');

SELECT is(has_function_privilege('anon', 'public.seed_org_starter_catalog(uuid)', 'execute'), false, 'anon cannot execute seed_org_starter_catalog');
SELECT is(has_function_privilege('authenticated', 'public.seed_org_starter_catalog(uuid)', 'execute'), false, 'authenticated cannot execute seed_org_starter_catalog');
SELECT is(has_function_privilege('service_role', 'public.seed_org_starter_catalog(uuid)', 'execute'), true, 'service_role keeps execute on seed_org_starter_catalog');

-- the real sport template and the German rename agree on the seeded roster name
INSERT INTO public.organizations (id, name, slug, org_kind) VALUES
  ('cccccccc-0000-4000-a000-0000000005e1','Sport Seeded De','sport-seeded-de','sport');
SELECT public.seed_org_starter_catalog('cccccccc-0000-4000-a000-0000000005e1');
INSERT INTO public.app_settings (org_id, key, value) VALUES ('cccccccc-0000-4000-a000-0000000005e1','org_language','"de"'::jsonb);
SELECT results_eq(
  $$ SELECT name FROM public.casts WHERE org_id='cccccccc-0000-4000-a000-0000000005e1' $$,
  $$ VALUES ('Stammkader'::text) $$,
  'a sport org seeded from the real template gets Stammkader when it chooses German');

SELECT * FROM finish();
ROLLBACK;
