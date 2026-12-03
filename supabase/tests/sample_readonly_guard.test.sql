-- Shared sample workspace: the read-only guard (20261203120000_sample_readonly_guard.sql).
--
-- A sample org (organizations.sample_kind is not null) refuses every change to its rows,
-- for every caller, unless the transaction-local switch showflow.sample_write = 'on' is
-- set. Visitors hold an ordinary admin seat (org_memberships.sample_until is not null),
-- so the guard, not RLS, is what keeps the sample unchanged.
--
-- Also covers ruling R2: removing a visitor's seat (account deletion cascade, definer
-- cleanup) is never blocked, and the set-wide SQL jobs skip sample orgs so one sample row
-- can never abort them for real orgs.
--
-- UUID legend (test-only, rolled back):
--   5a3e0000-…-0000000000a1  sample org
--   00000000-…-00000000b007  bootstrap real org (from migrations)
--   5a3e0000-0000-0000-0001-…  users: 01 visitor A (seat), 02 sample admin (no seat),
--                                     03 visitor B (seat)

begin;

create extension if not exists pgtap with schema extensions;

select plan(33);

-- ── Fixtures ────────────────────────────────────────────────────────────────
set session_replication_role = replica;
insert into auth.users (id, aud, role, email, email_confirmed_at, raw_app_meta_data, raw_user_meta_data, created_at, updated_at)
values
  ('5a3e0000-0000-0000-0001-000000000001','authenticated','authenticated','sample-visitor-a@example.com',now(),'{"provider":"email"}','{}',now(),now()),
  ('5a3e0000-0000-0000-0001-000000000002','authenticated','authenticated','sample-admin@example.com',now(),'{"provider":"email"}','{}',now(),now()),
  ('5a3e0000-0000-0000-0001-000000000003','authenticated','authenticated','sample-visitor-b@example.com',now(),'{"provider":"email"}','{}',now(),now());

-- Real-org fixture for the expire_soft_bookings check (same shape as rpc/expire_soft_bookings.sql).
insert into public.shows (id, program, sub_program, org_id)
values ('5a3e0000-0000-0000-0002-0000000000b1', 'theatre', 'musical', '00000000-0000-0000-0000-00000000b007');
insert into public.show_dates (id, show_id, date, session_1, org_id)
values ('5a3e0000-0000-0000-0003-0000000000b1', '5a3e0000-0000-0000-0002-0000000000b1', '2099-07-01', '19:00'::time, '00000000-0000-0000-0000-00000000b007');
insert into public.artists (id, name, org_id)
values ('5a3e0000-0000-0000-0004-0000000000b1', 'Real Artist', '00000000-0000-0000-0000-00000000b007');
insert into public.bookings (id, show_date_id, artist_id, status, is_understudy, offer_expires_at, org_id)
values ('5a3e0000-0000-0000-0005-0000000000b1', '5a3e0000-0000-0000-0003-0000000000b1', '5a3e0000-0000-0000-0004-0000000000b1',
        'suggested', false, now() - interval '1 hour', '00000000-0000-0000-0000-00000000b007');
set session_replication_role = default;

-- The sample org and everything in it is written with the switch on, the way the
-- reseed and provisioning functions will do it.
select set_config('showflow.sample_write', 'on', true);

insert into public.organizations (id, name, slug, status, sample_kind, sample_lang)
values ('5a3e0000-0000-0000-0000-0000000000a1', 'Sample Production', 'sample-production-en-test', 'active', 'production', 'en');

insert into public.org_memberships (org_id, user_id, role, sample_until) values
  ('5a3e0000-0000-0000-0000-0000000000a1', '5a3e0000-0000-0000-0001-000000000001', 'admin', now() + interval '1 day'),
  ('5a3e0000-0000-0000-0000-0000000000a1', '5a3e0000-0000-0000-0001-000000000002', 'admin', null),
  ('5a3e0000-0000-0000-0000-0000000000a1', '5a3e0000-0000-0000-0001-000000000003', 'admin', now() + interval '1 day');

insert into public.org_entitlements (org_id, feature, enabled)
values ('5a3e0000-0000-0000-0000-0000000000a1', 'booking_flow', true)
on conflict (org_id, feature) do update set enabled = true;

insert into public.shows (id, program, sub_program, org_id)
values ('5a3e0000-0000-0000-0002-0000000000a1', 'theatre', 'musical', '5a3e0000-0000-0000-0000-0000000000a1');
insert into public.show_dates (id, show_id, date, session_1, org_id)
values ('5a3e0000-0000-0000-0003-0000000000a1', '5a3e0000-0000-0000-0002-0000000000a1', '2099-07-01', '19:00'::time, '5a3e0000-0000-0000-0000-0000000000a1');
insert into public.artists (id, name, org_id)
values ('5a3e0000-0000-0000-0004-0000000000a1', 'Sample Artist', '5a3e0000-0000-0000-0000-0000000000a1');
-- A stale suggested offer: exactly what the hourly expiry sweep would try to cancel.
insert into public.bookings (id, show_date_id, artist_id, status, is_understudy, offer_expires_at, org_id)
values ('5a3e0000-0000-0000-0005-0000000000a1', '5a3e0000-0000-0000-0003-0000000000a1', '5a3e0000-0000-0000-0004-0000000000a1',
        'suggested', false, null, '5a3e0000-0000-0000-0000-0000000000a1');
update public.bookings set offer_expires_at = now() - interval '1 hour'
  where id = '5a3e0000-0000-0000-0005-0000000000a1';

-- Old log rows the nightly prunes would otherwise try to delete.
insert into public.email_send_log (message_id, template_name, recipient_email, status, org_id, created_at)
values ('5a3e0000-0000-0000-0007-0000000000a1', 'magic-link', 'nobody@example.com', 'sent', '5a3e0000-0000-0000-0000-0000000000a1', now() - interval '400 days');
insert into public.airtable_sync_log (id, sync_type, status, org_id)
values ('5a3e0000-0000-0000-0006-0000000000a1', 'poll', 'success', '5a3e0000-0000-0000-0000-0000000000a1');
insert into public.airtable_sync_record_log (sync_log_id, org_id, action, created_at)
values ('5a3e0000-0000-0000-0006-0000000000a1', '5a3e0000-0000-0000-0000-0000000000a1', 'updated', now() - interval '60 days');

select set_config('showflow.sample_write', 'off', true);

-- ── 1. Coverage: every org_id table carries the guard ───────────────────────
select is(
  (select count(*)::int
     from information_schema.columns c
     join information_schema.tables t using (table_schema, table_name)
    where c.table_schema = 'public' and c.column_name = 'org_id' and t.table_type = 'BASE TABLE'
      and not exists (
        select 1 from pg_trigger tg
         where tg.tgrelid = format('public.%I', c.table_name)::regclass
           and tg.tgname = 'zz_sample_readonly_guard' and not tg.tgisinternal)),
  0, 'every public table with an org_id column has zz_sample_readonly_guard');

select has_trigger('public', 'organizations', 'zz_sample_readonly_guard_org',
  'organizations has zz_sample_readonly_guard_org');

select ok(public.is_sample_org('5a3e0000-0000-0000-0000-0000000000a1'), 'is_sample_org: sample org');
select ok(not public.is_sample_org('00000000-0000-0000-0000-00000000b007'), 'is_sample_org: real org');
select ok(not public.sample_write_allowed(), 'sample_write_allowed is false with the switch off');

-- ── 2. An admin seat in the sample cannot change anything ──────────────────
select set_config('request.jwt.claims', '{"sub":"5a3e0000-0000-0000-0001-000000000001","role":"authenticated"}', true);
set local role authenticated;

select throws_ok(
  $$ insert into public.shows (program, sub_program, org_id) values ('theatre', 'drama', '5a3e0000-0000-0000-0000-0000000000a1') $$,
  'P0001', 'sample_read_only', 'visitor cannot insert a show into the sample');
select throws_ok(
  $$ update public.shows set description = 'x' where id = '5a3e0000-0000-0000-0002-0000000000a1' $$,
  'P0001', 'sample_read_only', 'visitor cannot update a sample show');
select throws_ok(
  $$ delete from public.shows where id = '5a3e0000-0000-0000-0002-0000000000a1' $$,
  'P0001', 'sample_read_only', 'visitor cannot delete a sample show');
select throws_ok(
  $$ select public.rename_org('5a3e0000-0000-0000-0000-0000000000a1', 'x') $$,
  'P0001', 'sample_read_only', 'rename_org (security definer) is refused for the sample');
select throws_ok(
  $$ select public.remove_org_member('5a3e0000-0000-0000-0000-0000000000a1', '5a3e0000-0000-0000-0001-000000000002') $$,
  'P0001', 'sample_read_only', 'remove_org_member (security definer) is refused for the sample');
-- A visitor cannot kick another visitor out with a direct write. Other visitors' seats
-- are not even visible (20261203120400), so the delete matches nothing; the guard would
-- refuse it anyway. Checked as postgres below.
delete from public.org_memberships
 where org_id = '5a3e0000-0000-0000-0000-0000000000a1'
   and user_id = '5a3e0000-0000-0000-0001-000000000003';

-- Not through a definer function either (I1): set_org_member_role runs as its owner.
select throws_ok(
  $$ select public.set_org_member_role('5a3e0000-0000-0000-0000-0000000000a1',
       '5a3e0000-0000-0000-0001-000000000003', 'admin', 'remove') $$,
  'P0001', 'sample_read_only', 'set_org_member_role cannot remove another visitor''s seat');

-- With the switch on the same insert passes (the sample functions set it).
select set_config('showflow.sample_write', 'on', true);
select lives_ok(
  $$ insert into public.shows (program, sub_program, org_id) values ('theatre', 'drama', '5a3e0000-0000-0000-0000-0000000000a1') $$,
  'with showflow.sample_write = on the insert succeeds');
select set_config('showflow.sample_write', 'off', true);

reset role;
select set_config('request.jwt.claims', null, true);

select is(
  (select count(*)::int from public.org_memberships
    where org_id = '5a3e0000-0000-0000-0000-0000000000a1' and user_id = '5a3e0000-0000-0000-0001-000000000003'),
  1, 'a visitor''s direct delete of another visitor''s seat removes nothing');

-- ── 3. Superuser / service-level writes are refused too ─────────────────────
select throws_ok(
  $$ update public.organizations set name = 'x' where id = '5a3e0000-0000-0000-0000-0000000000a1' $$,
  'P0001', 'sample_read_only', 'postgres cannot rename the sample org');
select throws_ok(
  $$ delete from public.org_memberships where org_id = '5a3e0000-0000-0000-0000-0000000000a1' $$,
  'P0001', 'sample_read_only', 'deleting all sample memberships without the switch throws');
select throws_ok(
  $$ insert into public.organizations (name, slug, sample_kind, sample_lang)
     values ('Sneaky', 'sneaky-sample-test', 'staffing', 'de') $$,
  'P0001', 'sample_read_only', 'creating a sample org needs the switch');
select throws_ok(
  $$ update public.organizations set sample_kind = 'production', sample_lang = 'de'
      where id = '00000000-0000-0000-0000-00000000b007' $$,
  'P0001', 'sample_read_only', 'turning a real org into a sample needs the switch');
select throws_ok(
  $$ update public.organizations set sample_kind = null where id = '5a3e0000-0000-0000-0000-0000000000a1' $$,
  'P0001', 'sample_read_only', 'turning a sample back into a real org needs the switch');

-- ── 4. Real orgs are untouched by the guard ─────────────────────────────────
select lives_ok(
  $$ insert into public.shows (program, sub_program, org_id) values ('theatre', 'drama', '00000000-0000-0000-0000-00000000b007') $$,
  'the identical insert into a real org succeeds without the switch');

-- ── 5. Schema: flags, checks, one sample per kind + language ───────────────
-- Switch on so the guard (a BEFORE trigger) lets the row reach the constraints.
select set_config('showflow.sample_write', 'on', true);
select throws_ok(
  $$ insert into public.organizations (name, slug, sample_kind, sample_lang)
     values ('Dup', 'dup-sample-test', 'production', 'en') $$,
  '23505', null, 'only one sample org per (sample_kind, sample_lang)');
select throws_ok(
  $$ insert into public.organizations (name, slug, sample_kind, sample_lang)
     values ('Bad', 'bad-sample-test', 'handwerk', 'en') $$,
  '23514', null, 'sample_kind is checked');
select throws_ok(
  $$ insert into public.organizations (name, slug, sample_kind, sample_lang)
     values ('Bad', 'bad-sample-test-2', 'staffing', 'fr') $$,
  '23514', null, 'sample_lang is checked');
select set_config('showflow.sample_write', 'off', true);

-- ── 6. R2: set-wide jobs skip samples instead of failing for everyone ──────
select lives_ok($$ select public.expire_soft_bookings() $$,
  'expire_soft_bookings() runs with a stale sample offer present');
select is(
  (select status::text from public.bookings where id = '5a3e0000-0000-0000-0005-0000000000b1'),
  'cancelled', 'the real org''s stale offer is expired');
select is(
  (select status::text from public.bookings where id = '5a3e0000-0000-0000-0005-0000000000a1'),
  'suggested', 'the sample org''s stale offer is left alone');

select lives_ok($$ select public.prune_email_log() $$,
  'prune_email_log() runs with an old sample log row present');
select is(
  (select count(*)::int from public.email_send_log where message_id = '5a3e0000-0000-0000-0007-0000000000a1'),
  1, 'prune_email_log skips the sample org');

select lives_ok(
  (select command from cron.job where jobname = 'prune-airtable-sync-record-log'),
  'the airtable record log prune runs with an old sample row present');
select is(
  (select count(*)::int from public.airtable_sync_record_log where sync_log_id = '5a3e0000-0000-0000-0006-0000000000a1'),
  1, 'the airtable record log prune skips the sample org');

-- ── 7. R2(a): a visitor's seat can always be removed ────────────────────────
-- Account deletion cascades auth.users -> org_memberships; it must not be blocked.
select lives_ok(
  $$ delete from auth.users where id = '5a3e0000-0000-0000-0001-000000000003' $$,
  'deleting a visitor''s account cascades through their sample seat');
select is(
  (select count(*)::int from public.org_memberships
    where org_id = '5a3e0000-0000-0000-0000-0000000000a1' and user_id = '5a3e0000-0000-0000-0001-000000000003'),
  0, 'the visitor''s seat is gone');

-- A visitor may drop their own seat.
select set_config('request.jwt.claims', '{"sub":"5a3e0000-0000-0000-0001-000000000001","role":"authenticated"}', true);
set local role authenticated;
select lives_ok($$ select public.leave_sample() $$, 'a visitor can leave (remove their own seat)');
reset role;
select is(
  (select count(*)::int from public.org_memberships
    where org_id = '5a3e0000-0000-0000-0000-0000000000a1' and user_id = '5a3e0000-0000-0000-0001-000000000001'),
  0, 'the leaving visitor''s seat is gone');
select set_config('request.jwt.claims', null, true);

select * from finish();
rollback;
