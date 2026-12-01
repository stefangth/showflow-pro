begin;
select plan(34);

-- Scene + sim-clock columns (Phase 2) exist on demo_state.
select has_column('public', 'demo_state', 'sim_now', 'demo_state.sim_now exists');
select has_column('public', 'demo_state', 'current_scene_id', 'demo_state.current_scene_id exists');
select has_column('public', 'demo_state', 'script_id', 'demo_state.script_id exists');

-- Privilege regression guard: the demo RPCs are SECURITY DEFINER and revoke
-- EXECUTE from public, but the demo-ops edge function calls them via the
-- service-role client, so service_role must retain EXECUTE explicitly.
-- pgTAP itself runs as postgres (superuser, bypasses grants), so only an
-- explicit has_function_privilege check catches a missing grant.
select ok(
  has_function_privilege('service_role', 'public.run_demo_cue(uuid,text,uuid,text)', 'EXECUTE'),
  'service_role can execute run_demo_cue'
);
select ok(
  has_function_privilege('service_role', 'public.seed_demo_org(uuid, text, uuid, text)', 'EXECUTE'),
  'service_role can execute seed_demo_org'
);
select ok(
  has_function_privilege('service_role', 'public.wipe_demo_org(uuid)', 'EXECUTE'),
  'service_role can execute wipe_demo_org'
);

-- Guard: refuses a non-demo org (the bootstrap org always exists, is_demo = false).
select throws_ok(
  $$ select public.run_demo_cue('00000000-0000-0000-0000-00000000b007', 'drop_notifications', null) $$,
  'P0001',
  'run_demo_cue refused: 00000000-0000-0000-0000-00000000b007 is not a demo org',
  'run_demo_cue refuses non-demo org'
);

-- Set up a demo org and seed it (the scene-03 story: Yasmin's offer to accept,
-- two unanswered offers that lapse at 17:00, one date at 2-of-3 confirmed main).
insert into public.organizations (id, name, slug, status, is_demo)
values ('5eedc0e0-0000-0000-0000-0000000000c0', 'Cue Co', 'cue-co', 'active', true)
on conflict (id) do update set is_demo = true;
select public.seed_demo_org('5eedc0e0-0000-0000-0000-0000000000c0', 'full', null);

-- artist_accepts_offer: promotes the staged target (Yasmin's offer, from
-- demo_state.cue_targets) to soft_booked. Lena's suggested offer is NOT the
-- target, so it must stay suggested, even on a second click.
select lives_ok(
  $$ select public.run_demo_cue('5eedc0e0-0000-0000-0000-0000000000c0', 'artist_accepts_offer', null) $$,
  'artist_accepts_offer runs'
);
select is(
  (select b.status::text from public.bookings b
    where b.id = (select (cue_targets->>'artist_accepts_offer')::uuid from public.demo_state where org_id = '5eedc0e0-0000-0000-0000-0000000000c0')),
  'soft_booked', 'artist_accepts_offer: the targeted booking (Yasmin) is soft_booked'
);
select is(
  (select count(*)::int from public.bookings b join public.artists a on a.id = b.artist_id
    where b.org_id = '5eedc0e0-0000-0000-0000-0000000000c0' and a.name = 'Lena Hoffmann' and b.status = 'suggested'),
  1, 'artist_accepts_offer: Lena''s suggested offer is untouched'
);
select is(
  (select count(*)::int from public.bookings where org_id = '5eedc0e0-0000-0000-0000-0000000000c0' and status = 'soft_booked'),
  2, 'artist_accepts_offer: soft_booked count grows to 2 (Lena''s hold + 1 promoted)'
);

-- Idempotent: the target is no longer suggested, so a second click changes
-- nothing and does NOT fall through to Lena's offer.
select lives_ok(
  $$ select public.run_demo_cue('5eedc0e0-0000-0000-0000-0000000000c0', 'artist_accepts_offer', null) $$,
  'artist_accepts_offer idempotent'
);
select is(
  (select count(*)::int from public.bookings b join public.artists a on a.id = b.artist_id
    where b.org_id = '5eedc0e0-0000-0000-0000-0000000000c0' and a.name = 'Lena Hoffmann' and b.status = 'suggested'),
  1, 'artist_accepts_offer idempotent: Lena''s offer is still suggested'
);
select is(
  (select count(*)::int from public.bookings where org_id = '5eedc0e0-0000-0000-0000-0000000000c0' and status = 'soft_booked'),
  2, 'artist_accepts_offer idempotent: soft_booked count unchanged at 2'
);

-- run_clock_to_1700: the two staged unanswered offers (cue_targets.lapse_offers,
-- status suggested) lapse exactly the way the hourly expire_soft_bookings()
-- sweep lapses an offer: status cancelled, cancellation_reason 'offer_expired',
-- cancelled_at stamped. Accepted holds never expire, so Lena's hold and the
-- offer Yasmin just accepted stay soft_booked.
create temp table cue_lapse_targets as
select jsonb_array_elements_text(cue_targets->'lapse_offers')::uuid as id
from public.demo_state where org_id = '5eedc0e0-0000-0000-0000-0000000000c0';

select lives_ok(
  $$ select public.run_demo_cue('5eedc0e0-0000-0000-0000-0000000000c0', 'run_clock_to_1700', null) $$,
  'run_clock_to_1700 runs'
);
select is(
  (select count(*)::int from public.bookings
    where id in (select id from cue_lapse_targets)
      and status = 'cancelled' and cancellation_reason = 'offer_expired' and cancelled_at is not null),
  2, 'run_clock_to_1700: both lapse targets are cancelled as offer_expired, like the sweep'
);
select is(
  (select count(*)::int from public.bookings where org_id = '5eedc0e0-0000-0000-0000-0000000000c0'
    and status = 'cancelled' and cancellation_reason = 'offer_expired'),
  2, 'run_clock_to_1700: nothing but the 2 targets is lapsed'
);
select is(
  (select count(*)::int from public.bookings b join public.artists a on a.id = b.artist_id
    where b.org_id = '5eedc0e0-0000-0000-0000-0000000000c0' and a.name = 'Lena Hoffmann' and b.status = 'soft_booked'),
  1, 'run_clock_to_1700: Lena''s accepted hold is untouched (holds never expire)'
);
select is(
  (select count(*)::int from public.bookings where org_id = '5eedc0e0-0000-0000-0000-0000000000c0' and status = 'soft_booked'),
  2, 'run_clock_to_1700: both soft_booked rows survive'
);

-- Idempotent: already-cancelled rows are untouched, no error, no double-apply.
select lives_ok(
  $$ select public.run_demo_cue('5eedc0e0-0000-0000-0000-0000000000c0', 'run_clock_to_1700', null) $$,
  'run_clock_to_1700 idempotent'
);
select is(
  (select count(*)::int from public.bookings where org_id = '5eedc0e0-0000-0000-0000-0000000000c0'
    and status = 'cancelled' and cancellation_reason = 'offer_expired'),
  2, 'run_clock_to_1700 idempotent: still exactly 2 lapsed offers'
);

-- drop_notifications: inserts 3 unread notifications of type demo_cue for the
-- given actor. Idempotent: re-running replaces rather than duplicating them.
-- notifications.user_id FKs to auth.users, so the actor needs a real row.
insert into auth.users (id, aud, role, email, email_confirmed_at, raw_app_meta_data, raw_user_meta_data, created_at, updated_at)
values ('11111111-1111-1111-1111-111111111111', 'authenticated', 'authenticated', 'cue-actor@demo.invalid', now(), '{"provider":"email"}', '{}', now(), now());

select lives_ok(
  $$ select public.run_demo_cue('5eedc0e0-0000-0000-0000-0000000000c0', 'drop_notifications', '11111111-1111-1111-1111-111111111111') $$,
  'drop_notifications runs'
);
select is(
  (select count(*)::int from public.notifications where org_id = '5eedc0e0-0000-0000-0000-0000000000c0'
    and user_id = '11111111-1111-1111-1111-111111111111' and type = 'demo_cue' and read = false),
  3, 'drop_notifications: 3 unread demo_cue notifications for the actor'
);
select lives_ok(
  $$ select public.run_demo_cue('5eedc0e0-0000-0000-0000-0000000000c0', 'drop_notifications', '11111111-1111-1111-1111-111111111111') $$,
  'drop_notifications idempotent'
);
select is(
  (select count(*)::int from public.notifications where org_id = '5eedc0e0-0000-0000-0000-0000000000c0'
    and user_id = '11111111-1111-1111-1111-111111111111' and type = 'demo_cue'),
  3, 'drop_notifications idempotent: still exactly 3 (replaced, not duplicated)'
);

-- fill_date: confirm the remaining main + understudy slots on the date that
-- already has one confirmed non-understudy booking (partially_filled), so it
-- reaches fully_filled synchronously. (The dispatch_hire_order_drafts trigger
-- this fires does an ASYNC net.http_post -- we do not assert a draft hire
-- order here, only the synchronous show_dates status transition.)
create temp table cue_fill_target as
select (cue_targets->>'fill_date')::uuid as id from public.demo_state
where org_id = '5eedc0e0-0000-0000-0000-0000000000c0';

-- How many confirmed bookings the seed already staged on the target date.
create temp table cue_fill_before as
select count(*)::int as n from public.bookings
where show_date_id = (select id from cue_fill_target) and status = 'confirmed';

select is(
  public.run_demo_cue('5eedc0e0-0000-0000-0000-0000000000c0', 'fill_date', null),
  jsonb_build_object('affected', 4 - (select n from cue_fill_before)),
  'fill_date: affected = bookings confirmed by the cue (slots 3 main + 1 understudy, minus already filled)'
);
-- The Today board's Done-for-you feed reads suggested -> confirmed audit rows,
-- so the cue must go through an offer: one such row per newly filled booking.
select is(
  (select count(*)::int from public.booking_audit_log l
    join public.bookings b on b.id = l.booking_id
    where b.show_date_id = (select id from cue_fill_target)
      and l.old_status = 'suggested' and l.new_status = 'confirmed'),
  4 - (select n from cue_fill_before), 'fill_date: one suggested -> confirmed audit row per new booking'
);
select is(
  (select count(*)::int from public.bookings
    where show_date_id = (select id from cue_fill_target)
      and status = 'confirmed' and offered_at is not null and offer_tier is not null),
  4 - (select n from cue_fill_before), 'fill_date: new bookings carry the offer tier and offered_at'
);
select is(
  (select status::text from public.show_dates where id = (select id from cue_fill_target)),
  'fully_filled', 'fill_date: target date reaches fully_filled'
);
select is(
  (select count(*)::int from public.bookings where show_date_id = (select id from cue_fill_target)
    and status = 'confirmed' and is_understudy = false),
  3, 'fill_date: 3 confirmed non-understudy bookings (main_cast_slots)'
);
select is(
  (select count(*)::int from public.bookings where show_date_id = (select id from cue_fill_target)
    and status = 'confirmed' and is_understudy = true),
  1, 'fill_date: 1 confirmed understudy booking'
);

-- Idempotent: the date is already fully_filled, so a second run is a no-op
-- (no error, no overshoot past main_cast_slots).
select is(
  public.run_demo_cue('5eedc0e0-0000-0000-0000-0000000000c0', 'fill_date', null),
  '{"affected":0}'::jsonb, 'fill_date idempotent: second click affects 0'
);
select is(
  (select count(*)::int from public.bookings where show_date_id = (select id from cue_fill_target)
    and status = 'confirmed' and is_understudy = false),
  3, 'fill_date idempotent: still exactly 3 confirmed non-understudy bookings'
);

-- Unknown cue raises.
select throws_ok(
  $$ select public.run_demo_cue('5eedc0e0-0000-0000-0000-0000000000c0', 'not_a_real_cue', null) $$,
  'P0001',
  'run_demo_cue: unknown cue not_a_real_cue',
  'run_demo_cue refuses an unknown cue'
);

select * from finish();
rollback;
