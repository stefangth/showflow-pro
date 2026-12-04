-- Shared sample workspace, final review fixes (20261204120000_sample_final_review_fixes.sql).
-- UUID legend (test-only, rolled back): 5a3e0000-…-0000000000f1 real org, -f2 sample production EN
-- (seeded today), -f3 sample staffing DE (never seeded). users …0001-…f1 member of the real org.

begin;

create extension if not exists pgtap with schema extensions;

select plan(14);

set session_replication_role = replica;
insert into auth.users (id, aud, role, email, email_confirmed_at, raw_app_meta_data, raw_user_meta_data, created_at, updated_at)
values ('5a3e0000-0000-0000-0001-0000000000f1','authenticated','authenticated','fix-admin@example.com',now(),'{"provider":"email"}','{}',now(),now());
insert into public.organizations (id, name, slug, status, org_kind)
values ('5a3e0000-0000-0000-0000-0000000000f1', 'Fix Real Org', 'fix-real-org-test', 'active', 'production');
insert into public.org_memberships (org_id, user_id, role)
values ('5a3e0000-0000-0000-0000-0000000000f1', '5a3e0000-0000-0000-0001-0000000000f1', 'admin');
set session_replication_role = origin;

-- Start from a clean slate for samples (a stack where sample-ops already ran has them).
select set_config('showflow.sample_write', 'on', true);
delete from public.organizations where sample_kind is not null;
insert into public.organizations (id, name, slug, status, sample_kind, sample_lang) values
  ('5a3e0000-0000-0000-0000-0000000000f2', 'Fix Sample Prod EN', 'fix-sample-prod-en-test', 'active', 'production', 'en'),
  ('5a3e0000-0000-0000-0000-0000000000f3', 'Fix Sample Staff DE', 'fix-sample-staff-de-test', 'active', 'staffing', 'de');
insert into public.sample_state (org_id, artist_name, seeded_on, seed_version) values
  ('5a3e0000-0000-0000-0000-0000000000f2', 'Lena', (now() at time zone 'Europe/Berlin')::date, public.sample_seed_version()),
  ('5a3e0000-0000-0000-0000-0000000000f3', 'Mila', null, 0);
select set_config('showflow.sample_write', 'off', true);

-- sample_available
select is(public.sample_available('production', 'en'), true, 'available for a seeded sample');
select is(public.sample_available('production', 'de'), true, 'German falls back to the English sample');
select is(public.sample_available('staffing', 'de'), false, 'a provisioned but never seeded sample is not available');
select is(public.sample_available('staffing', 'en'), false, 'no sample for the kind and language');
select is(has_function_privilege('authenticated', 'public.sample_available(text,text)', 'execute'), true, 'authenticated can call sample_available');
select is(has_function_privilege('service_role', 'public.sample_available(text,text)', 'execute'), true, 'service_role can call sample_available');
select is(has_function_privilege('anon', 'public.sample_available(text,text)', 'execute'), false, 'anon cannot call sample_available');

-- sample_stale_samples
select is(public.sample_stale_samples(), array['staffing/de'], 'only the never-seeded sample is stale');
select set_config('showflow.sample_write', 'on', true);
update public.sample_state set seeded_on = (now() at time zone 'Europe/Berlin')::date - 1
 where org_id = '5a3e0000-0000-0000-0000-0000000000f2';
select set_config('showflow.sample_write', 'off', true);
select is(public.sample_stale_samples(), array['production/en', 'staffing/de'], 'yesterday counts as stale');
select is(has_function_privilege('authenticated', 'public.sample_stale_samples()', 'execute'), false, 'authenticated cannot call sample_stale_samples');

-- sample_until guard
select throws_ok(
  $$insert into public.org_memberships (org_id, user_id, role, sample_until)
    values ('5a3e0000-0000-0000-0000-0000000000f1', '5a3e0000-0000-0000-0001-0000000000f1', 'producer', now() + interval '1 day')$$,
  'P0001', 'sample_until is set by the sample functions only', 'cannot insert a hidden member into a real org');
select throws_ok(
  $$update public.org_memberships set sample_until = now() + interval '1 day'
     where org_id = '5a3e0000-0000-0000-0000-0000000000f1'$$,
  'P0001', 'sample_until is set by the sample functions only', 'cannot hide an existing member');
select set_config('showflow.sample_write', 'on', true);
select lives_ok(
  $$insert into public.org_memberships (org_id, user_id, role, sample_until)
    values ('5a3e0000-0000-0000-0000-0000000000f2', '5a3e0000-0000-0000-0001-0000000000f1', 'admin', now() + interval '1 day')$$,
  'the sample functions (switch on) can set it');
select set_config('showflow.sample_write', 'off', true);
select lives_ok(
  $$update public.org_memberships set role = 'producer'
     where org_id = '5a3e0000-0000-0000-0000-0000000000f1'$$,
  'ordinary membership edits are unaffected');

select * from finish();
rollback;
