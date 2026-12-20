-- Regression: resetting a demo org that holds an issued or countersigned hire order
-- with date rows failed with "issued hire order dates are immutable", because
-- wipe_demo_org deletes hire_order_dates and the immutability guard refused it.
-- The bulk deleters set showflow.bulk_delete; the guard must let their DELETEs through
-- while still protecting issued dates from every other write.
begin;
create extension if not exists pgtap with schema extensions;
select plan(6);

set session_replication_role = replica;

insert into public.organizations (id, name, slug, status, is_demo) values
  ('00000000-0000-0000-0000-0000000d1e00', 'Wipe Issued Demo', 'wipe-issued-demo', 'active', true);

insert into public.artists (id, org_id, name) values
  ('00000000-0000-0000-0000-0000000d1e01', '00000000-0000-0000-0000-0000000d1e00', 'Issued Artist');

insert into public.shows (id, org_id, program, sub_program) values
  ('00000000-0000-0000-0000-0000000d1e02', '00000000-0000-0000-0000-0000000d1e00', 'theatre', 'wipe-issued');

insert into public.show_dates (id, org_id, show_id, date, session_1) values
  ('00000000-0000-0000-0000-0000000d1e03', '00000000-0000-0000-0000-0000000d1e00', '00000000-0000-0000-0000-0000000d1e02', '2099-11-01', '19:00'),
  ('00000000-0000-0000-0000-0000000d1e04', '00000000-0000-0000-0000-0000000d1e00', '00000000-0000-0000-0000-0000000d1e02', '2099-11-02', '19:00');

insert into public.hire_orders (id, org_id, order_no, status, artist_id, show_date_id, data) values
  ('00000000-0000-0000-0000-0000000d1e05', '00000000-0000-0000-0000-0000000d1e00', 'HO-WIPE-1', 'countersigned', '00000000-0000-0000-0000-0000000d1e01', null, '{}'),
  ('00000000-0000-0000-0000-0000000d1e06', '00000000-0000-0000-0000-0000000d1e00', 'HO-WIPE-2', 'issued', '00000000-0000-0000-0000-0000000d1e01', null, '{}');

insert into public.hire_order_dates (hire_order_id, show_date_id, org_id, position) values
  ('00000000-0000-0000-0000-0000000d1e05', '00000000-0000-0000-0000-0000000d1e03', '00000000-0000-0000-0000-0000000d1e00', 0),
  ('00000000-0000-0000-0000-0000000d1e06', '00000000-0000-0000-0000-0000000d1e04', '00000000-0000-0000-0000-0000000d1e00', 0);

set session_replication_role = default;

-- Outside a bulk delete the guard still protects issued dates.
select throws_matching(
  $$ delete from public.hire_order_dates where hire_order_id = '00000000-0000-0000-0000-0000000d1e05' $$,
  '.*issued hire order dates are immutable.*',
  'a plain delete of an issued order date is still refused'
);

select throws_matching(
  $$ update public.hire_order_dates set position = 1 where hire_order_id = '00000000-0000-0000-0000-0000000d1e06' $$,
  '.*issued hire order dates are immutable.*',
  'an update of an issued order date is still refused'
);

-- The wipe (the first half of a demo reset) goes through.
select lives_ok(
  $$ select public.wipe_demo_org('00000000-0000-0000-0000-0000000d1e00') $$,
  'wipe_demo_org succeeds when issued and countersigned orders have date rows'
);

select is(
  (select count(*)::int from public.hire_order_dates where org_id = '00000000-0000-0000-0000-0000000d1e00'),
  0, 'wipe removes the issued order dates');

select is(
  (select count(*)::int from public.hire_orders where org_id = '00000000-0000-0000-0000-0000000d1e00'),
  0, 'wipe removes the issued orders');

-- The switch is restored, so later statements in the transaction are guarded again.
select is(
  coalesce(current_setting('showflow.bulk_delete', true), 'off'),
  'off', 'wipe restores showflow.bulk_delete');

select * from finish();
rollback;
