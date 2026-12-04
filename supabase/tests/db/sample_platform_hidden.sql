-- Sample orgs are hidden from the Platform console RPCs; a real org that opened a sample
-- reports sample_opened_at in the onboarding funnel.
BEGIN;
CREATE EXTENSION IF NOT EXISTS pgtap WITH SCHEMA extensions;
SELECT plan(5);

SET session_replication_role = replica;
INSERT INTO auth.users (id, aud, role, email, email_confirmed_at, raw_app_meta_data, raw_user_meta_data, created_at, updated_at) VALUES
  ('bbbbbbbb-0000-4000-a000-0000000000c1','authenticated','authenticated','sp-super@test.com',now(),'{"provider":"email"}','{}',now(),now());
INSERT INTO public.platform_admins (user_id) VALUES ('bbbbbbbb-0000-4000-a000-0000000000c1');
SELECT set_config('showflow.sample_write', 'on', true);
INSERT INTO public.organizations (id, name, slug, org_kind, is_demo, status, sample_kind, sample_lang, sample_opened_at) VALUES
  ('cccccccc-0000-4000-a000-0000000000c1','sp-real','sp-real','production',false,'active',NULL,NULL,'2026-03-01T00:00:00Z'),
  ('cccccccc-0000-4000-a000-0000000000c2','sp-sample','sp-sample','production',false,'active','production','en',NULL);
SET session_replication_role = DEFAULT;

CREATE OR REPLACE FUNCTION pg_temp.act_as(uid uuid) RETURNS void LANGUAGE plpgsql AS $$
BEGIN
  PERFORM set_config('request.jwt.claims', json_build_object('sub', uid, 'role', 'authenticated')::text, true);
END $$;
GRANT EXECUTE ON FUNCTION pg_temp.act_as(uuid) TO PUBLIC;

SELECT pg_temp.act_as('bbbbbbbb-0000-4000-a000-0000000000c1');
SET LOCAL ROLE authenticated;
CREATE TEMP TABLE s AS SELECT * FROM public.platform_org_stats();
CREATE TEMP TABLE m AS SELECT * FROM public.platform_onboarding_milestones();
RESET ROLE;

SELECT is((SELECT count(*)::int FROM s WHERE name = 'sp-real'), 1, 'stats returns the real org');
SELECT is((SELECT count(*)::int FROM s WHERE name = 'sp-sample'), 0, 'stats hides the sample org');
SELECT is((SELECT count(*)::int FROM m WHERE name = 'sp-real'), 1, 'milestones returns the real org');
SELECT is((SELECT count(*)::int FROM m WHERE name = 'sp-sample'), 0, 'milestones hides the sample org');
SELECT is((SELECT sample_opened_at FROM m WHERE name = 'sp-real'), '2026-03-01T00:00:00Z'::timestamptz, 'sample_opened_at is returned');

SELECT * FROM finish();
ROLLBACK;
