-- The demo seed's second cast: "Cast 2" at priority 2 in every city and for
-- every show, with four artists that only belong to it and stay free, so the
-- at-risk card can offer "Open it up to Cast 2" after the 17:00 cue.
-- Spec: docs/superpowers/specs/2026-12-04-demo-cast-2-ladder-design.md
begin;
select plan(19);

insert into auth.users (id, aud, role, email, email_confirmed_at, raw_app_meta_data, raw_user_meta_data, created_at, updated_at)
values ('22222222-2222-2222-2222-2222222222c2', 'authenticated', 'authenticated', 'cast2-actor@demo.invalid', now(), '{"provider":"email"}', '{}', now(), now());

insert into public.organizations (id, name, slug, status, is_demo) values
  ('c2c2c2c2-0000-0000-0000-0000000000f1', 'Cast Two Full', 'cast-two-full', 'active', true),
  ('c2c2c2c2-0000-0000-0000-0000000000f2', 'Cast Two Small', 'cast-two-small', 'active', true);

insert into public.org_memberships (org_id, user_id, role) values
  ('c2c2c2c2-0000-0000-0000-0000000000f1', '22222222-2222-2222-2222-2222222222c2', 'admin'),
  ('c2c2c2c2-0000-0000-0000-0000000000f2', '22222222-2222-2222-2222-2222222222c2', 'admin');

insert into public.org_entitlements (org_id, feature, enabled) values
  ('c2c2c2c2-0000-0000-0000-0000000000f1', 'hire_orders', true),
  ('c2c2c2c2-0000-0000-0000-0000000000f2', 'hire_orders', true);

select public.seed_demo_org('c2c2c2c2-0000-0000-0000-0000000000f1', 'full', '22222222-2222-2222-2222-2222222222c2');
select public.seed_demo_org('c2c2c2c2-0000-0000-0000-0000000000f2', 'small', null);

create function pg_temp.cast_id(p_org uuid, p_name text) returns uuid language sql as $$
  select id from public.casts where org_id = p_org and name = p_name
$$;

-- ── Full volume ─────────────────────────────────────────────────────────────
select is((select count(*)::int from public.casts where org_id = 'c2c2c2c2-0000-0000-0000-0000000000f1'),
  2, 'full: two casts');
select is((select description from public.casts where org_id = 'c2c2c2c2-0000-0000-0000-0000000000f1' and name = 'Cast 2'),
  'Demo second cast.', 'full: Cast 2 exists with its description');

select is((select count(*)::int from public.cast_city_priority
           where cast_id = pg_temp.cast_id('c2c2c2c2-0000-0000-0000-0000000000f1', 'Cast 2') and priority = 2),
  4, 'full: Cast 2 is priority 2 in all four cities');
select is((select count(*)::int from public.cast_city_priority
           where cast_id = pg_temp.cast_id('c2c2c2c2-0000-0000-0000-0000000000f1', 'Cast 2') and priority <> 2),
  0, 'full: Cast 2 has no other city priority');

select is((select count(*)::int from public.show_cast_eligibility
           where cast_id = pg_temp.cast_id('c2c2c2c2-0000-0000-0000-0000000000f1', 'Cast 2') and priority = 2),
  24, 'full: Cast 2 is priority 2 for every show and city (6 x 4)');

select is((select count(*)::int from public.cast_city_priority
           where cast_id = pg_temp.cast_id('c2c2c2c2-0000-0000-0000-0000000000f1', 'Ensemble') and priority = 1),
  4, 'full: Ensemble keeps priority 1 in all four cities');
select is((select count(*)::int from public.show_cast_eligibility
           where cast_id = pg_temp.cast_id('c2c2c2c2-0000-0000-0000-0000000000f1', 'Ensemble') and priority = 1),
  24, 'full: Ensemble keeps priority 1 for every show and city');

select set_eq(
  $$select a.name from public.cast_members cm join public.artists a on a.id = cm.artist_id
    where cm.cast_id = pg_temp.cast_id('c2c2c2c2-0000-0000-0000-0000000000f1', 'Cast 2')$$,
  array['Clara Wendt', 'Felix Ortmann', 'Ida Brenner', 'Noah Petersen'],
  'full: Cast 2 has exactly the four named artists');
select is((select count(*)::int from public.cast_members cm
           where cm.cast_id = pg_temp.cast_id('c2c2c2c2-0000-0000-0000-0000000000f1', 'Ensemble')
             and cm.artist_id in (select artist_id from public.cast_members
                                  where cast_id = pg_temp.cast_id('c2c2c2c2-0000-0000-0000-0000000000f1', 'Cast 2'))),
  0, 'full: no Cast 2 artist is also in Ensemble');
select is((select count(*)::int from public.artists
           where org_id = 'c2c2c2c2-0000-0000-0000-0000000000f1' and email like 'artist-c2-%@demo.invalid' and status = 'active'),
  4, 'full: the four Cast 2 artists are active with non-routable emails');

select is((select count(*)::int from public.bookings b
           join public.cast_members cm on cm.artist_id = b.artist_id
           where b.org_id = 'c2c2c2c2-0000-0000-0000-0000000000f1'
             and cm.cast_id = pg_temp.cast_id('c2c2c2c2-0000-0000-0000-0000000000f1', 'Cast 2')),
  0, 'full: Cast 2 artists have no bookings, so they are free for tier 2');

-- The season itself is unchanged.
select is((select count(*)::int from public.show_dates where org_id = 'c2c2c2c2-0000-0000-0000-0000000000f1'),
  24, 'full: still 24 dates');
select is((select count(*)::int from public.show_dates where org_id = 'c2c2c2c2-0000-0000-0000-0000000000f1' and status = 'fully_filled'),
  16, 'full: still 16 fully filled');
select is((select count(*)::int from public.show_date_offer_tiers where org_id = 'c2c2c2c2-0000-0000-0000-0000000000f1'),
  8, 'full: tier rows on 8 dates');
select is((select count(*)::int from public.show_date_offer_tiers where org_id = 'c2c2c2c2-0000-0000-0000-0000000000f1' and tier <> 1),
  0, 'full: no tier 2 is open after seeding');

-- ── Small volume ────────────────────────────────────────────────────────────
select is((select count(*)::int from public.casts where org_id = 'c2c2c2c2-0000-0000-0000-0000000000f2'),
  2, 'small: two casts');
select is((select count(*)::int from public.cast_members
           where cast_id = pg_temp.cast_id('c2c2c2c2-0000-0000-0000-0000000000f2', 'Cast 2')),
  4, 'small: Cast 2 has four members');
select is((select count(*)::int from public.show_cast_eligibility
           where cast_id = pg_temp.cast_id('c2c2c2c2-0000-0000-0000-0000000000f2', 'Cast 2') and priority = 2),
  12, 'small: Cast 2 is priority 2 for every show and city (3 x 4)');

-- The shared samples reuse this seed: the version bump reseeds them.
select is(public.sample_seed_version(), 2, 'sample_seed_version is 2');

select * from finish();
rollback;
