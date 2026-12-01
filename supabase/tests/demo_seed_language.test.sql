-- The demo is shown in English or German. Names the prospect sees (shows,
-- venues, cities, categories) must read in both languages; sentences (chat,
-- blocked-date reason, cancel reason, contract terms) follow p_lang.
begin;
select plan(14);

insert into public.organizations (id, name, slug, status, is_demo) values
  ('5eed1a00-0000-0000-0000-0000000000e0', 'Demo EN', 'demo-lang-en', 'active', true),
  ('5eed1a00-0000-0000-0000-0000000000d0', 'Demo DE', 'demo-lang-de', 'active', true);

select public.seed_demo_org('5eed1a00-0000-0000-0000-0000000000e0', 'full', null, 'en');
select public.seed_demo_org('5eed1a00-0000-0000-0000-0000000000d0', 'full', null, 'de');

-- Neutral names, both orgs.
select is(
  (select count(*)::int from public.shows
    where org_id in ('5eed1a00-0000-0000-0000-0000000000e0', '5eed1a00-0000-0000-0000-0000000000d0')
      and (program ~* '(zauber|sturm|kabarett)' or sub_program ~* 'spielzeit' or category ~* 'bühne')),
  0, 'no German-only show titles, seasons or categories');
select is(
  (select count(*)::int from public.show_dates
    where org_id in ('5eed1a00-0000-0000-0000-0000000000e0', '5eed1a00-0000-0000-0000-0000000000d0')
      and venue ~* '(werkstatt|theatre|hall|arena)'),
  0, 'no English- or German-only venue names');
select is(
  (select count(*)::int from public.cities
    where org_id in ('5eed1a00-0000-0000-0000-0000000000e0', '5eed1a00-0000-0000-0000-0000000000d0')
      and name in ('Köln', 'Cologne', 'München', 'Munich')),
  0, 'no city that has a different English name');
select is(
  (select count(*)::int from public.hire_orders
    where org_id = '5eed1a00-0000-0000-0000-0000000000e0'
      and (data->>'date') !~ '^\d{4}-\d{2}-\d{2}$'),
  0, 'hire-order dates are ISO, formatted by the app');
select is(
  (select value->>'legal_name' from public.app_settings
    where org_id = '5eed1a00-0000-0000-0000-0000000000e0' and key = 'hire_order_letterhead'),
  'Rheinbühne Hamburg GmbH', 'letterhead names the Hamburg company');

-- English sentences.
select is(
  (select reason from public.blocked_dates where org_id = '5eed1a00-0000-0000-0000-0000000000e0'),
  'Holiday', 'en: blocked-date reason');
select is(
  (select cancellation_reason from public.bookings
    where org_id = '5eed1a00-0000-0000-0000-0000000000e0' and status = 'cancelled' limit 1),
  'Artist unavailable', 'en: cancel reason');
select is(
  (select value->'templates'->0->'clauses'->1->>'title' from public.app_settings
    where org_id = '5eed1a00-0000-0000-0000-0000000000e0' and key = 'hire_order_terms'),
  'Fee', 'en: terms clause title');
select ok(
  (select value->'templates'->0->'clauses'->0->>'body' from public.app_settings
    where org_id = '5eed1a00-0000-0000-0000-0000000000e0' and key = 'hire_order_terms') like 'The artist%',
  'en: terms clause body');

-- German sentences.
select is(
  (select reason from public.blocked_dates where org_id = '5eed1a00-0000-0000-0000-0000000000d0'),
  'Urlaub', 'de: blocked-date reason');
select is(
  (select cancellation_reason from public.bookings
    where org_id = '5eed1a00-0000-0000-0000-0000000000d0' and status = 'cancelled' limit 1),
  'Nicht verfügbar', 'de: cancel reason');
select is(
  (select value->'templates'->0->'clauses'->1->>'title' from public.app_settings
    where org_id = '5eed1a00-0000-0000-0000-0000000000d0' and key = 'hire_order_terms'),
  'Vergütung', 'de: terms clause title');

-- Unknown language is refused; a three-argument call still defaults to English.
select throws_ok(
  $$ select public.seed_demo_org('5eed1a00-0000-0000-0000-0000000000e0', 'full', null, 'fr') $$,
  'P0001', null, 'unknown language is refused');
select is(
  (select count(*)::int from pg_proc where proname = 'seed_demo_org' and pronamespace = 'public'::regnamespace),
  1, 'exactly one seed_demo_org overload (no ambiguous 3-arg call)');

select * from finish();
rollback;
