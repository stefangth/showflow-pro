begin;
select plan(60);

-- Fresh demo org + a real auth user as the actor (artists.user_id FKs auth.users).
insert into auth.users (id, aud, role, email, email_confirmed_at, raw_app_meta_data, raw_user_meta_data, created_at, updated_at)
values ('22222222-2222-2222-2222-222222222222', 'authenticated', 'authenticated', 'seed-actor@demo.invalid', now(), '{"provider":"email"}', '{}', now(), now());

insert into public.organizations (id, name, slug, status, is_demo)
values ('5eedf011-0000-0000-0000-0000000000f0', 'Season Co', 'season-co', 'active', true);

-- The rep is an org admin (as createSeededDemoOrg / provisioning leave them).
insert into public.org_memberships (org_id, user_id, role)
values ('5eedf011-0000-0000-0000-0000000000f0', '22222222-2222-2222-2222-222222222222', 'admin');

-- hire_orders ON before seeding, as flag_and_seed does: without the guard each
-- of the 16 fully_filled dates would queue a generate-hire-orders dispatch.
insert into public.org_entitlements (org_id, feature, enabled)
values ('5eedf011-0000-0000-0000-0000000000f0', 'hire_orders', true);

select public.seed_demo_org('5eedf011-0000-0000-0000-0000000000f0', 'full', '22222222-2222-2222-2222-222222222222');

-- One-line fingerprint of everything the brief pins, so the wipe + re-seed run
-- can be compared against the first seed in a single assertion.
create function pg_temp.fingerprint(p_org uuid) returns text language sql as $$
  select concat_ws('|',
    (select count(*) from public.show_dates where org_id = p_org),
    (select count(*) from public.show_dates where org_id = p_org and status = 'fully_filled'),
    (select count(*) from public.show_dates where org_id = p_org and status = 'partially_filled'),
    (select count(*) from public.show_dates where org_id = p_org and status = 'open'),
    (select count(*) from public.show_cast_eligibility where org_id = p_org),
    (select count(*) from public.cast_city_priority where org_id = p_org),
    (select count(*) from public.bookings b join public.artists a on a.id = b.artist_id
       where b.org_id = p_org and b.status = 'suggested' and a.name = 'Yasmin Aydın'),
    (select count(*) from public.bookings b join public.demo_state ds on ds.org_id = p_org
       where b.org_id = p_org and b.status = 'suggested'
         and b.id in (select jsonb_array_elements_text(ds.cue_targets->'lapse_offers')::uuid)
         and b.offer_expires_at = (ds.cue_targets->>'lapse_deadline')::timestamptz),
    (select count(*) from public.bookings where org_id = p_org and status = 'soft_booked'),
    (select count(*) from public.artists where org_id = p_org and name = 'Lena Hoffmann' and user_id = '22222222-2222-2222-2222-222222222222'),
    (select count(*) from public.notifications where org_id = p_org and type = 'demo_cue')
  )
$$;


-- SQL mirror of the shared at-risk rule (Today's computeTierAttention, the
-- Dates board's openToOfferSlots, and the server's _shared/tierFill.ts).
-- fetchTierAttention (src/data/bookings.ts) reads dates with an open tier
-- (closed_at is null) that are upcoming and not cancelled; a date is at risk
-- when the bookings covering it (confirmed, soft_booked, or suggested with no
-- deadline or one still ahead; any tier, by hand too, understudies included)
-- are fewer than main_cast_slots. Today's extra "an ask is due within 24h"
-- flag is left out here: it depends on the clock, not on the seed.
-- Returns the day offsets (date - today) of the at-risk dates, soonest first.
create function pg_temp.at_risk_days(p_org uuid) returns int[] language sql as $$
  select coalesce(array_agg(d.date - (now() at time zone 'Europe/Berlin')::date order by d.date), '{}')
  from public.show_dates d
  join public.shows s on s.id = d.show_id
  where d.org_id = p_org
    and exists (select 1 from public.show_date_offer_tiers t where t.show_date_id = d.id and t.closed_at is null)
    and d.date >= (now() at time zone 'Europe/Berlin')::date and d.status <> 'cancelled'
    and (select count(*) from public.bookings b
          where b.show_date_id = d.id
            and (b.status in ('soft_booked', 'confirmed')
                 or (b.status = 'suggested' and (b.offer_expires_at is null or b.offer_expires_at > now()))))
        < s.main_cast_slots
$$;

-- Fingerprint taken now, compared after the wipe + re-seed below.
create temp table first_seed as
select pg_temp.fingerprint('5eedf011-0000-0000-0000-0000000000f0') as fp;

select is((select count(*)::int from public.show_dates where org_id = '5eedf011-0000-0000-0000-0000000000f0'),
  24, '24 show_dates');
select is((select count(*)::int from public.show_dates where org_id = '5eedf011-0000-0000-0000-0000000000f0' and status = 'fully_filled'),
  16, '16 fully_filled');
select is((select count(*)::int from public.show_dates where org_id = '5eedf011-0000-0000-0000-0000000000f0' and status = 'partially_filled'),
  8, '8 partially_filled (5 staged + 3 with offers out)');
select is((select count(*)::int from public.show_dates where org_id = '5eedf011-0000-0000-0000-0000000000f0' and status = 'open'),
  0, '0 open: every non-full date has a booking or an offer');
select is((select count(*)::int from public.shows where org_id = '5eedf011-0000-0000-0000-0000000000f0' and main_cast_slots = 3 and understudy_slots = 1),
  6, 'every show has 3 main + 1 understudy slots');
select is(
  (select count(*)::int from public.show_dates where org_id = '5eedf011-0000-0000-0000-0000000000f0'
    and date between (now() at time zone 'Europe/Berlin')::date and (now() at time zone 'Europe/Berlin')::date + 70),
  24, 'all 24 dates fall in the next 70 days');

-- Coverage: ladder + eligibility.
select is(
  (select count(*)::int from public.shows s cross join public.casts c
    where s.org_id = '5eedf011-0000-0000-0000-0000000000f0' and c.org_id = s.org_id
      and not exists (select 1 from public.show_cast_eligibility e where e.show_id = s.id and e.cast_id = c.id)),
  0, 'every (show, cast) pair has an eligibility row');
select is(
  -- Some cast is first choice for every date. Since Cast 2 joined the ladder at
  -- priority 2, not every cast is: that is the ladder.
  (select count(*)::int from public.show_dates d
    where d.org_id = '5eedf011-0000-0000-0000-0000000000f0'
      and not exists (select 1 from public.show_cast_eligibility e
        where e.show_id = d.show_id and e.city_id = d.city_id and e.priority = 1)),
  0, 'every date (show, city) has a priority-1 eligibility row');
select is(
  (select count(*)::int from public.cities ci cross join public.casts c
    where ci.org_id = '5eedf011-0000-0000-0000-0000000000f0' and c.org_id = ci.org_id
      and not exists (select 1 from public.cast_city_priority p where p.cast_id = c.id and p.city_id = ci.id)),
  0, 'every (cast, city) pair has a cast_city_priority row');

-- Offer tiers: every non-full date has a tier-1 row.
select is(
  (select count(*)::int from public.show_dates d
    where d.org_id = '5eedf011-0000-0000-0000-0000000000f0' and d.status <> 'fully_filled'
      and not exists (select 1 from public.show_date_offer_tiers t where t.show_date_id = d.id and t.tier = 1)),
  0, 'every non-full date has a tier 1 row');

-- Cue staging.
select is(
  (select count(*)::int from public.bookings b join public.artists a on a.id = b.artist_id
    where b.org_id = '5eedf011-0000-0000-0000-0000000000f0' and b.status = 'suggested' and a.name = 'Yasmin Aydın'),
  1, 'exactly one suggested booking for Yasmin Aydın');
select is(
  (select count(*)::int from public.bookings b join public.show_dates d on d.id = b.show_date_id
    join public.artists a on a.id = b.artist_id
    where b.org_id = '5eedf011-0000-0000-0000-0000000000f0' and a.name = 'Yasmin Aydın' and b.status = 'suggested'
      and d.date = (now() at time zone 'Europe/Berlin')::date + 3 and b.offer_tier = 1
      and b.offer_expires_at = ((now() at time zone 'Europe/Berlin')::date + 1 + time '23:00') at time zone 'Europe/Berlin'),
  1, 'Yasmin''s offer is on today+3, tier 1, expiring tomorrow 23:00 Berlin');
-- Scene 3: two unanswered OFFERS (not holds: accepted holds never expire in
-- the product) from Elisa and Marco, asked yesterday 19:00, staged in
-- cue_targets for the 17:00 cue.
create temp table lapse_targets as
select jsonb_array_elements_text(cue_targets->'lapse_offers')::uuid as id
from public.demo_state where org_id = '5eedf011-0000-0000-0000-0000000000f0';
create temp table lapse_deadline as
select (cue_targets->>'lapse_deadline')::timestamptz as at
from public.demo_state where org_id = '5eedf011-0000-0000-0000-0000000000f0';

select is(
  (select count(*)::int from public.bookings b
    where b.id in (select id from lapse_targets) and b.org_id = '5eedf011-0000-0000-0000-0000000000f0'
      and b.status = 'suggested' and b.offer_tier = 1
      and b.offered_at = ((now() at time zone 'Europe/Berlin')::date - 1 + time '19:00') at time zone 'Europe/Berlin'
      and b.offer_expires_at = (select at from lapse_deadline)),
  2, 'cue_targets.lapse_offers: 2 suggested tier-1 offers, asked yesterday 19:00, due at lapse_deadline');
select is(
  (select array_agg(a.name || '@' || (d.date - (now() at time zone 'Europe/Berlin')::date) order by d.date)
     from public.bookings b join public.show_dates d on d.id = b.show_date_id
     join public.artists a on a.id = b.artist_id
    where b.id in (select id from lapse_targets)),
  array['Elisa Brandt@9', 'Marco Reinsdorf@25'], 'the lapsing offers are Elisa on today+9 and Marco on today+25');
select is(
  (select to_char((select at from lapse_deadline) at time zone 'Europe/Berlin', 'HH24:MI')),
  '17:00', 'the lapse deadline is 17:00 Berlin');
select is(
  (select at from lapse_deadline),
  ((now() at time zone 'Europe/Berlin')::date + 2 + time '17:00') at time zone 'Europe/Berlin',
  'the lapse deadline is 17:00 Berlin on the Berlin day + 2, whatever the seed hour');
select ok(
  (select at - interval '24 hours' from lapse_deadline)
    >= ((now() at time zone 'Europe/Berlin')::date + 1)::timestamp at time zone 'Europe/Berlin',
  'expires soon (due within 24 hours) cannot fire on the seed day, DST included');
select cmp_ok(
  (select extract(epoch from ((select at from lapse_deadline) - now())) / 3600),
  '>', 39::numeric, 'the lapse deadline is at least about 40 hours after seeding (seeded 23:59, DST included)');
select cmp_ok(
  (select extract(epoch from ((select at from lapse_deadline) - now())) / 3600),
  '<', 67::numeric, 'the lapse deadline is at most about 65 hours after seeding (seeded 00:00, DST included)');
select is(
  (select count(*)::int from public.bookings
    where org_id = '5eedf011-0000-0000-0000-0000000000f0' and status = 'soft_booked'),
  1, 'the only soft_booked row is Lena''s own hold');

-- today+12: 2 of 3 main confirmed, no understudy yet (an understudy booking
-- would cover the third main part under the shared at-risk rule).
select is(
  (select count(*)::int from public.bookings b join public.show_dates d on d.id = b.show_date_id
    where d.org_id = '5eedf011-0000-0000-0000-0000000000f0' and d.date = (now() at time zone 'Europe/Berlin')::date + 12
      and b.status = 'confirmed' and not b.is_understudy),
  2, 'today+12 has 2 confirmed main');
select is(
  (select count(*)::int from public.bookings b join public.show_dates d on d.id = b.show_date_id
    where d.org_id = '5eedf011-0000-0000-0000-0000000000f0' and d.date = (now() at time zone 'Europe/Berlin')::date + 12
      and b.status = 'confirmed' and b.is_understudy),
  0, 'today+12 has no understudy yet, so it is short of a main part');

-- cue_targets.
select is(
  (select (cue_targets->>'artist_accepts_offer')::uuid from public.demo_state where org_id = '5eedf011-0000-0000-0000-0000000000f0'),
  (select b.id from public.bookings b join public.artists a on a.id = b.artist_id
    where b.org_id = '5eedf011-0000-0000-0000-0000000000f0' and a.name = 'Yasmin Aydın' and b.status = 'suggested'),
  'cue_targets.artist_accepts_offer is Yasmin''s suggested booking');
select is(
  (select b.status::text from public.bookings b
    where b.id = (select (cue_targets->>'artist_accepts_offer')::uuid from public.demo_state where org_id = '5eedf011-0000-0000-0000-0000000000f0')),
  'suggested', 'the accept target is still suggested');
select is(
  (select d.date - (now() at time zone 'Europe/Berlin')::date from public.show_dates d
    where d.id = (select (cue_targets->>'fill_date')::uuid from public.demo_state where org_id = '5eedf011-0000-0000-0000-0000000000f0')),
  12, 'cue_targets.fill_date is the today+12 date');
select is(
  (select d.status::text from public.show_dates d
    where d.id = (select (cue_targets->>'fill_date')::uuid from public.demo_state where org_id = '5eedf011-0000-0000-0000-0000000000f0')),
  'partially_filled', 'the fill target is partially_filled');

-- Lena: linked to the actor, one hold, one offer, one blocked date.
select is(
  (select user_id from public.artists where org_id = '5eedf011-0000-0000-0000-0000000000f0' and name = 'Lena Hoffmann'),
  '22222222-2222-2222-2222-222222222222'::uuid, 'Lena Hoffmann is linked to the actor');
select is(
  (select count(*)::int from public.bookings b join public.artists a on a.id = b.artist_id
    where a.org_id = '5eedf011-0000-0000-0000-0000000000f0' and a.name = 'Lena Hoffmann' and b.status = 'suggested'),
  1, 'Lena holds one suggested offer');
select is(
  (select count(*)::int from public.bookings b join public.artists a on a.id = b.artist_id
    where a.org_id = '5eedf011-0000-0000-0000-0000000000f0' and a.name = 'Lena Hoffmann' and b.status = 'soft_booked'),
  1, 'Lena holds one soft_booked hold');
select is(
  (select count(*)::int from public.blocked_dates bd join public.artists a on a.id = bd.artist_id
    where a.org_id = '5eedf011-0000-0000-0000-0000000000f0' and a.name = 'Lena Hoffmann' and bd.date > (now() at time zone 'Europe/Berlin')::date),
  1, 'Lena has one future blocked date');

-- Story counts (what /today shows). At risk by the Today rule: Yasmin's date,
-- the fill target, Lena's offer date; nothing else.
select is(pg_temp.at_risk_days('5eedf011-0000-0000-0000-0000000000f0'), array[3, 12, 30],
  'at risk before any cue: today+3 (Yasmin), today+12 (fill target), today+30 (Lena offer)');
select is(
  (select count(*)::int from public.bookings b join public.show_date_offer_tiers t on t.show_date_id = b.show_date_id
    where b.org_id = '5eedf011-0000-0000-0000-0000000000f0' and b.offer_tier is null),
  0, 'every seeded booking on a tiered date carries an offer_tier');
select is(
  (select count(*)::int from public.bookings b
    where b.org_id = '5eedf011-0000-0000-0000-0000000000f0' and b.status = 'suggested'
      and b.offer_expires_at = ((now() at time zone 'Europe/Berlin')::date + 2 + time '23:00') at time zone 'Europe/Berlin'
      and b.offered_at = ((now() at time zone 'Europe/Berlin')::date - 1 + time '19:00') at time zone 'Europe/Berlin'),
  0 + 1 + 9, 'top-up offers match the main parts: 0 + 1 on the hold dates, 3 each on the 3 offer dates');
select is(
  (select count(*)::int from public.bookings b join public.artists a on a.id = b.artist_id
    where b.org_id = '5eedf011-0000-0000-0000-0000000000f0' and a.name = 'Lena Hoffmann'
      and b.offered_at = ((now() at time zone 'Europe/Berlin')::date - 1 + time '19:00') at time zone 'Europe/Berlin'),
  0, 'no top-up offer is given to Lena (her one offer and one hold are the staged ones)');
select is(
  (select count(*)::int from public.show_dates d
    where d.org_id = '5eedf011-0000-0000-0000-0000000000f0' and d.status = 'fully_filled'
      and exists (select 1 from public.show_date_offer_tiers t where t.show_date_id = d.id)),
  0, 'the 16 filled dates carry no tier row, so they are never at risk');

-- Notifications: none of the cue messages are seeded.
select is(
  (select count(*)::int from public.notifications where org_id = '5eedf011-0000-0000-0000-0000000000f0' and type = 'demo_cue'),
  0, 'no demo_cue notifications seeded');
select is(
  (select count(*)::int from public.notifications where org_id = '5eedf011-0000-0000-0000-0000000000f0'
    and (title in ('Angebot angenommen', 'Anfragen verfallen', 'Vertrag bereit', 'Offer accepted', 'Offers lapsed', 'Contract ready'))),
  0, 'no seeded notification duplicates a cue message');

-- demo_state + settings.
select is(
  (select seeded_on from public.demo_state where org_id = '5eedf011-0000-0000-0000-0000000000f0'),
  (now() at time zone 'Europe/Berlin')::date, 'demo_state.seeded_on is the Berlin day');
select is(
  (select value->>'mode' from public.app_settings where org_id = '5eedf011-0000-0000-0000-0000000000f0' and key = 'hire_order_countersign'),
  'manual', 'seed writes the countersign setting row');

-- Wipe, then seed again: everything above must still hold.
select public.wipe_demo_org('5eedf011-0000-0000-0000-0000000000f0');
select public.seed_demo_org('5eedf011-0000-0000-0000-0000000000f0', 'full', '22222222-2222-2222-2222-222222222222');
select is(pg_temp.fingerprint('5eedf011-0000-0000-0000-0000000000f0'), (select fp from first_seed),
  'wipe then re-seed reproduces the same season');
select is(
  (select (cue_targets->>'fill_date')::uuid is not null and (cue_targets->>'artist_accepts_offer')::uuid is not null
     from public.demo_state where org_id = '5eedf011-0000-0000-0000-0000000000f0'),
  true, 'cue_targets are rewritten after a re-seed');

-- Lapse the two 17:00 offers on the re-seeded org: both dates fall below
-- required and join the at-risk list.
select public.run_demo_cue('5eedf011-0000-0000-0000-0000000000f0', 'run_clock_to_1700', null);
select is(pg_temp.at_risk_days('5eedf011-0000-0000-0000-0000000000f0'), array[3, 9, 12, 25, 30],
  'after run_clock_to_1700 the lapsed-offer dates (today+9, today+25) are at risk too: 5 dates');

-- Small volume still stages every cue target.
insert into public.organizations (id, name, slug, status, is_demo)
values ('5eedf011-0000-0000-0000-0000000000f1', 'Season Small', 'season-small', 'active', true);
select public.seed_demo_org('5eedf011-0000-0000-0000-0000000000f1', 'small', null);
select is(
  (select count(*) filter (where status = 'partially_filled')::text || '/' || count(*) filter (where status = 'open')::text
     || '/' || count(*)::text
     from public.show_dates where org_id = '5eedf011-0000-0000-0000-0000000000f1'),
  '8/0/12', 'small volume: 12 dates, 8 partial, 0 open');
select is(
  (select count(*)::int from public.bookings b
    where b.org_id = '5eedf011-0000-0000-0000-0000000000f1' and b.status = 'suggested'
      and b.id in (select jsonb_array_elements_text(cue_targets->'lapse_offers')::uuid
                     from public.demo_state where org_id = '5eedf011-0000-0000-0000-0000000000f1')),
  2, 'small volume: 2 staged offers lapse at the 17:00 cue');

select isnt(current_setting('showflow.demo_seeding', true), 'on',
  'the demo_seeding flag is cleared after seeding');

-- The guard held: the seed queued no hire-order draft dispatch (net.http_post
-- rows stay visible in the queue inside this transaction).
select is(
  (select count(*)::int from net.http_request_queue
    where url like '%generate-hire-orders' and convert_from(body, 'utf8') like '%5eedf011-0000-0000-0000-0000000000f0%'),
  0, 'seeding 16 fully_filled dates queued no hire-order dispatch');

-- Outside the seed the trigger still dispatches: the fill_date cue moves the
-- today+12 date to fully_filled and must queue exactly one dispatch.
select public.run_demo_cue('5eedf011-0000-0000-0000-0000000000f0', 'fill_date', null);
select is(pg_temp.at_risk_days('5eedf011-0000-0000-0000-0000000000f0'), array[3, 9, 25, 30],
  'after fill_date the fill target (today+12) leaves the at-risk list (the lapsed offers remain)');
select is(
  (select count(*)::int from net.http_request_queue
    where url like '%generate-hire-orders' and convert_from(body, 'utf8') like '%5eedf011-0000-0000-0000-0000000000f0%'),
  1, 'a date filling outside the seed still queues a hire-order dispatch');

-- The guard is scoped to the seed: the function carries it, and unset (as in
-- every normal session) the condition is false, so drafting is not suppressed.
select ok(
  pg_get_functiondef('public.dispatch_hire_order_drafts'::regproc) like '%showflow.demo_seeding%',
  'dispatch_hire_order_drafts carries the demo_seeding guard');
select ok(
  coalesce(current_setting('showflow.demo_seeding', true), '') <> 'on',
  'with the setting unset the guard condition is false, drafting is not suppressed');

select ok(
  has_function_privilege('service_role', 'public.seed_demo_org(uuid, text, uuid, text)', 'execute'),
  'service_role can execute seed_demo_org');
select ok(
  not has_function_privilege('authenticated', 'public.seed_demo_org(uuid, text, uuid, text)', 'execute'),
  'authenticated cannot execute seed_demo_org');

-- The rep also holds the artist role so the client-side "view as artist"
-- persona can open /availability (ProtectedRoute checks real roles).
select is(
  (select array_agg(role::text order by role::text) from public.org_memberships
    where org_id = '5eedf011-0000-0000-0000-0000000000f0' and user_id = '22222222-2222-2222-2222-222222222222'),
  array['admin','artist'],
  'after seeding the actor holds both admin and artist memberships');

select public.wipe_demo_org('5eedf011-0000-0000-0000-0000000000f0');
select is(
  (select count(*)::int from public.org_memberships
    where org_id = '5eedf011-0000-0000-0000-0000000000f0' and user_id = '22222222-2222-2222-2222-222222222222' and role = 'admin'),
  1, 'wipe never removes the rep''s admin membership');
select public.seed_demo_org('5eedf011-0000-0000-0000-0000000000f0', 'full', '22222222-2222-2222-2222-222222222222');
select is(
  (select count(*)::int from public.org_memberships
    where org_id = '5eedf011-0000-0000-0000-0000000000f0' and user_id = '22222222-2222-2222-2222-222222222222'),
  2, 're-seeding does not duplicate the actor''s memberships');

-- Time safety: the accept target must survive the hourly expiry sweep.
select cmp_ok(
  (select extract(epoch from (b.offer_expires_at - now())) / 3600
     from public.bookings b
     where b.id = (select (cue_targets->>'artist_accepts_offer')::uuid
                     from public.demo_state where org_id = '5eedf011-0000-0000-0000-0000000000f0')),
  '>', 20::numeric, 'the accept target offer expires more than 20 hours after seeding');
select public.expire_soft_bookings();
select is(
  (select b.status::text from public.bookings b
     where b.id = (select (cue_targets->>'artist_accepts_offer')::uuid
                     from public.demo_state where org_id = '5eedf011-0000-0000-0000-0000000000f0')),
  'suggested', 'expire_soft_bookings right after seeding leaves the accept target suggested');
select is(
  (select count(*)::int from public.bookings
    where org_id = '5eedf011-0000-0000-0000-0000000000f0' and status = 'cancelled' and cancellation_reason = 'offer_expired'),
  0, 'expire_soft_bookings right after seeding cancels nothing: no staged offer is due');
select is(
  (select count(*)::int from public.bookings b
    where b.status = 'suggested'
      and b.id in (select jsonb_array_elements_text(cue_targets->'lapse_offers')::uuid
                     from public.demo_state where org_id = '5eedf011-0000-0000-0000-0000000000f0')),
  2, 'the two lapse targets survive the real sweep until the cue');
select is(
  (select seeded_on from public.demo_state where org_id = '5eedf011-0000-0000-0000-0000000000f0'),
  (now() at time zone 'Europe/Berlin')::date, 'seeded dates use the Berlin day');

select * from finish();
rollback;
