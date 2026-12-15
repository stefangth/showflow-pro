-- Demo seed: run of show (run of show plan PR 7, the demo_seed_run_of_show migration).
--   * seed_demo_org gives every seeded date of a demo org a run of show: the default
--     columns in the seed language, ten rows (sections, items, a note) whose items add up
--     to the 90 minute plan, created by the acting rep
--   * one sheet per show is the original; the show's later dates record it as
--     copied_from_sheet_id, so "Copied from" has something to show
--   * artist links name only artists with a confirmed booking on that date
--   * German seeds German row titles and column labels
--   * wipe_demo_org + seed_demo_org runs again cleanly (no duplicate sheets)
--   * the shared production sample reuses seed_demo_org and gets no run of show
--   * seed_demo_run_of_show is service-role only and refuses a non-demo org
begin;
select plan(22);

-- ── Fixtures ────────────────────────────────────────────────────────────────
insert into auth.users (id, aud, role, email, email_confirmed_at, raw_app_meta_data, raw_user_meta_data, created_at, updated_at)
values ('a07d0000-0000-4000-8000-000000000101', 'authenticated', 'authenticated', 'ros-seed-actor@demo.invalid', now(), '{"provider":"email"}', '{}', now(), now());

insert into public.organizations (id, name, slug, status, is_demo) values
  ('a07d0000-0000-4000-8000-000000002001', 'ROS Demo EN', 'ros-demo-en', 'active', true),
  ('a07d0000-0000-4000-8000-000000002002', 'ROS Demo DE', 'ros-demo-de', 'active', true),
  ('a07d0000-0000-4000-8000-000000002003', 'ROS Not Demo', 'ros-not-demo', 'active', false);

insert into public.org_memberships (org_id, user_id, role)
values ('a07d0000-0000-4000-8000-000000002001', 'a07d0000-0000-4000-8000-000000000101', 'admin');

-- hire_orders on before seeding, as flag_and_seed does.
insert into public.org_entitlements (org_id, feature, enabled) values
  ('a07d0000-0000-4000-8000-000000002001', 'hire_orders', true),
  ('a07d0000-0000-4000-8000-000000002002', 'hire_orders', true);

select public.seed_demo_org('a07d0000-0000-4000-8000-000000002001', 'full', 'a07d0000-0000-4000-8000-000000000101', 'en');
select public.seed_demo_org('a07d0000-0000-4000-8000-000000002002', 'small', null, 'de');

-- ── English, full volume ────────────────────────────────────────────────────
select is(
  (select count(*)::int from public.run_of_show_sheets where org_id = 'a07d0000-0000-4000-8000-000000002001'),
  24, 'every one of the 24 seeded dates has a run of show');

select is(
  (select count(*)::int from public.show_dates d
     where d.org_id = 'a07d0000-0000-4000-8000-000000002001'
       and not exists (select 1 from public.run_of_show_sheets s where s.show_date_id = d.id)),
  0, 'no seeded date is left without a sheet');

select is(
  (select count(*)::int from public.run_of_show_sheets s
     where s.org_id = 'a07d0000-0000-4000-8000-000000002001'
       and (select count(*) from public.run_of_show_rows r where r.sheet_id = s.id) <> 10),
  0, 'every sheet has ten rows');

select is(
  (select count(*)::int from public.run_of_show_sheets s
     where s.org_id = 'a07d0000-0000-4000-8000-000000002001'
       and (select sum(r.duration_seconds) from public.run_of_show_rows r
              where r.sheet_id = s.id and r.kind = 'item') <> 90 * 60),
  0, 'the items of every sheet add up to the 90 minute plan');

select is(
  (select array_agg(distinct r.kind order by r.kind) from public.run_of_show_rows r
     where r.org_id = 'a07d0000-0000-4000-8000-000000002001'),
  array['item', 'note', 'section'], 'the rows use all three kinds');

select is(
  (select array_agg(r.position order by r.position) from public.run_of_show_rows r
     join public.run_of_show_sheets s on s.id = r.sheet_id
     where s.org_id = 'a07d0000-0000-4000-8000-000000002001'
     group by s.id limit 1),
  array[0, 1, 2, 3, 4, 5, 6, 7, 8, 9], 'positions run 0 to 9');

select is(
  (select array_agg(c->>'label' order by ord) from public.run_of_show_sheets s,
     jsonb_array_elements(s.columns) with ordinality as t(c, ord)
     where s.org_id = 'a07d0000-0000-4000-8000-000000002001'
       and s.id = (select min(id::text)::uuid from public.run_of_show_sheets
                    where org_id = 'a07d0000-0000-4000-8000-000000002001')),
  array['Audio', 'Light', 'Video', 'Notes'], 'English column labels');

select ok(
  exists (select 1 from public.run_of_show_rows
           where org_id = 'a07d0000-0000-4000-8000-000000002001'
             and kind = 'section' and title = 'Act 1'),
  'English row titles');

select ok(
  exists (select 1 from public.run_of_show_rows
           where org_id = 'a07d0000-0000-4000-8000-000000002001'
             and cells ? 'light' and cells ? 'audio'),
  'rows carry cue text in the light and audio columns');

select is(
  (select count(*)::int from public.run_of_show_sheets
     where org_id = 'a07d0000-0000-4000-8000-000000002001'
       and created_by is distinct from 'a07d0000-0000-4000-8000-000000000101'),
  0, 'the acting rep created every sheet');

-- Provenance: per show, the earliest date is the original, the rest copy it.
select is(
  (select count(*)::int from public.run_of_show_sheets
     where org_id = 'a07d0000-0000-4000-8000-000000002001' and copied_from_sheet_id is null),
  6, 'one original sheet per show');

select is(
  (select count(*)::int from public.run_of_show_sheets s
     join public.show_dates d on d.id = s.show_date_id
     join public.run_of_show_sheets src on src.id = s.copied_from_sheet_id
     join public.show_dates sd on sd.id = src.show_date_id
     where s.org_id = 'a07d0000-0000-4000-8000-000000002001'
       and sd.show_id = d.show_id and sd.date < d.date
       and not exists (select 1 from public.show_dates e
                        where e.show_id = d.show_id and e.date < sd.date)),
  18, 'the other 18 sheets copy the earliest sheet of the same show');

-- Artist links: only artists confirmed on that date, and some exist.
select ok(
  (select count(*) from public.run_of_show_row_artists
     where org_id = 'a07d0000-0000-4000-8000-000000002001') > 0,
  'rows name artists');

select is(
  (select count(*)::int from public.run_of_show_row_artists ra
     join public.run_of_show_rows r on r.id = ra.row_id
     join public.run_of_show_sheets s on s.id = r.sheet_id
     where ra.org_id = 'a07d0000-0000-4000-8000-000000002001'
       and not exists (select 1 from public.bookings b
                        where b.show_date_id = s.show_date_id
                          and b.artist_id = ra.artist_id
                          and b.status = 'confirmed')),
  0, 'every linked artist is confirmed on that date');

-- ── German, small volume ────────────────────────────────────────────────────
select is(
  (select count(*)::int from public.run_of_show_sheets where org_id = 'a07d0000-0000-4000-8000-000000002002'),
  12, 'the small volume seeds a sheet for each of its 12 dates');

select ok(
  not exists (select 1 from public.run_of_show_sheets s
               where s.org_id = 'a07d0000-0000-4000-8000-000000002002'
                 and s.columns->0->>'label' <> 'Ton'),
  'German column labels');

select ok(
  exists (select 1 from public.run_of_show_rows
           where org_id = 'a07d0000-0000-4000-8000-000000002002'
             and kind = 'section' and title = '1. Akt')
  and not exists (select 1 from public.run_of_show_rows
                   where org_id = 'a07d0000-0000-4000-8000-000000002002' and title = 'Act 1'),
  'German row titles');

-- ── Reset: wipe and seed again ──────────────────────────────────────────────
select lives_ok(
  $$ select public.wipe_demo_org('a07d0000-0000-4000-8000-000000002001');
     select public.seed_demo_org('a07d0000-0000-4000-8000-000000002001', 'full', 'a07d0000-0000-4000-8000-000000000101', 'en') $$,
  'a reset wipes the seeded sheets and seeds them again');

select is(
  (select count(*)::int from public.run_of_show_sheets where org_id = 'a07d0000-0000-4000-8000-000000002001'),
  24, 'still exactly 24 sheets after the reset');

-- ── The shared production sample is not seeded ──────────────────────────────
insert into auth.users (id, aud, role, email, email_confirmed_at, raw_app_meta_data, raw_user_meta_data, created_at, updated_at)
values ('a07d0000-0000-4000-8000-000000000102', 'authenticated', 'authenticated', 'ros-sample-artist@example.com', now(), '{"provider":"email"}', '{}', now(), now());
select set_config('showflow.sample_write', 'on', true);
insert into public.organizations (id, name, slug, sample_kind, sample_lang)
values ('a07d0000-0000-4000-8000-000000002005', 'ROS Sample', 'ros-sample-test', 'production', 'en');
insert into public.sample_state (org_id, artist_user_id, artist_name)
values ('a07d0000-0000-4000-8000-000000002005', 'a07d0000-0000-4000-8000-000000000102', 'Lena Hoffmann');
select set_config('showflow.sample_write', 'off', true);

select public.reseed_sample_org('a07d0000-0000-4000-8000-000000002005');

select is(
  (select count(*)::int from public.run_of_show_sheets where org_id = 'a07d0000-0000-4000-8000-000000002005'),
  0, 'the shared production sample gets no run of show');

-- ── The helper ──────────────────────────────────────────────────────────────
select ok(
  has_function_privilege('service_role', 'public.seed_demo_run_of_show(uuid, uuid, text)', 'execute')
  and not has_function_privilege('authenticated', 'public.seed_demo_run_of_show(uuid, uuid, text)', 'execute')
  and not has_function_privilege('anon', 'public.seed_demo_run_of_show(uuid, uuid, text)', 'execute'),
  'seed_demo_run_of_show is service-role only');

select throws_ok(
  $$ select public.seed_demo_run_of_show('a07d0000-0000-4000-8000-000000002003', null, 'en') $$,
  'P0001', null, 'seed_demo_run_of_show refuses a non-demo org');

select * from finish();
rollback;
