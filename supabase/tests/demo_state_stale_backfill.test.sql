-- Demo orgs that existed before the season seed (production) got
-- demo_state.seeded_on = the deploy day from the column default and empty
-- cue_targets, so they looked freshly seeded while every cue was dead.
-- Migration 20261130232806_demo_offers_lapse stamps them stale so the demo
-- bar tells the rep to Reset.
--
-- A migration runs once, before any test, against a database that has no such
-- rows, so this test cannot observe the migration's own UPDATE. Instead it
-- recreates the pre-existing rows and runs the exact backfill statement from
-- the migration (kept verbatim below; update both together).
begin;
select plan(4);

insert into public.organizations (id, name, slug, status, is_demo) values
  ('5eedba0f-0000-0000-0000-0000000000a1', 'Old Prod Demo', 'old-prod-demo', 'active', true),
  ('5eedba0f-0000-0000-0000-0000000000a2', 'Old Branch Demo', 'old-branch-demo', 'active', true),
  ('5eedba0f-0000-0000-0000-0000000000a3', 'Fresh Demo', 'fresh-demo', 'active', true);

-- 1. A production row from before the season seed: column defaults only.
insert into public.demo_state (org_id) values ('5eedba0f-0000-0000-0000-0000000000a1');
-- 2. A row seeded by an earlier build: targets, but no lapse_offers.
insert into public.demo_state (org_id, cue_targets)
values ('5eedba0f-0000-0000-0000-0000000000a2',
        jsonb_build_object('artist_accepts_offer', gen_random_uuid(), 'fill_date', gen_random_uuid()));
-- 3. A current seed.
select public.seed_demo_org('5eedba0f-0000-0000-0000-0000000000a3', 'small', null);

select is(
  (select seeded_on from public.demo_state where org_id = '5eedba0f-0000-0000-0000-0000000000a1'),
  (now())::date, 'precondition: the pre-existing row looks seeded today');

-- The migration's backfill statement, verbatim.
update public.demo_state set seeded_on = date '2000-01-01'
where not (cue_targets ? 'lapse_offers');

select is(
  (select seeded_on from public.demo_state where org_id = '5eedba0f-0000-0000-0000-0000000000a1'),
  date '2000-01-01', 'a row with empty cue_targets is stamped stale');
select is(
  (select seeded_on from public.demo_state where org_id = '5eedba0f-0000-0000-0000-0000000000a2'),
  date '2000-01-01', 'a row seeded before the lapse_offers target is stamped stale');
select is(
  (select seeded_on from public.demo_state where org_id = '5eedba0f-0000-0000-0000-0000000000a3'),
  (now() at time zone 'Europe/Berlin')::date, 'a current seed keeps its seeded_on');

select * from finish();
rollback;
