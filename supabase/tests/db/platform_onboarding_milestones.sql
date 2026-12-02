-- platform_onboarding_milestones(): super-admin only; per in-scope org, the earliest real
-- timestamp that proves each of the nine onboarding steps. A membership created at invite
-- time must never count as "admin signed in" or "someone has a login".
-- Spec: docs/superpowers/specs/2026-12-02-onboarding-funnel-by-workspace-type-design.md
BEGIN;
CREATE EXTENSION IF NOT EXISTS pgtap WITH SCHEMA extensions;
SELECT plan(21);

SET session_replication_role = replica;
INSERT INTO auth.users (id, aud, role, email, email_confirmed_at, raw_app_meta_data, raw_user_meta_data, created_at, updated_at) VALUES
  ('bbbbbbbb-0000-4000-a000-0000000000b1','authenticated','authenticated','ob-super@test.com',now(),'{"provider":"email"}','{}',now(),now()),
  ('bbbbbbbb-0000-4000-a000-0000000000b2','authenticated','authenticated','ob-normal@test.com',now(),'{"provider":"email"}','{}',now(),now());
INSERT INTO public.platform_admins (user_id) VALUES ('bbbbbbbb-0000-4000-a000-0000000000b1');

INSERT INTO public.organizations (id, name, slug, org_kind, is_demo, status, created_at) VALUES
  ('cccccccc-0000-4000-a000-000000000001','ob-full','ob-full','production',false,'active','2026-01-01T00:00:00Z'),
  ('cccccccc-0000-4000-a000-000000000002','ob-bare','ob-bare','staffing',false,'active','2026-01-01T00:00:00Z'),
  ('cccccccc-0000-4000-a000-000000000003','ob-legacy','ob-legacy','production',false,'active','2026-01-01T00:00:00Z'),
  ('cccccccc-0000-4000-a000-000000000004','ob-demo','ob-demo','production',true,'active','2026-01-01T00:00:00Z'),
  ('cccccccc-0000-4000-a000-000000000005','ob-susp','ob-susp','production',false,'suspended','2026-01-01T00:00:00Z'),
  ('cccccccc-0000-4000-a000-000000000006','ob-off','ob-off','production',false,'active','2026-01-01T00:00:00Z'),
  ('cccccccc-0000-4000-a000-000000000007','ob-history','ob-history','production',false,'active','2026-01-01T00:00:00Z');

INSERT INTO public.org_entitlements (org_id, feature, enabled) VALUES
  ('cccccccc-0000-4000-a000-000000000001','hire_orders',true),
  ('cccccccc-0000-4000-a000-000000000006','booking_flow',false),
  ('cccccccc-0000-4000-a000-000000000006','hire_orders',false);

-- Memberships: created at invite time, so they must not prove anything on their own.
INSERT INTO public.org_memberships (org_id, user_id, role, created_at) VALUES
  ('cccccccc-0000-4000-a000-000000000001','bbbbbbbb-0000-4000-a000-0000000000b2','admin','2026-01-01T01:00:00Z'),
  ('cccccccc-0000-4000-a000-000000000002','bbbbbbbb-0000-4000-a000-0000000000b2','admin','2026-01-01T01:00:00Z'),
  ('cccccccc-0000-4000-a000-000000000003','bbbbbbbb-0000-4000-a000-0000000000b2','admin','2026-01-03T00:00:00Z');

INSERT INTO public.org_invitations (org_id, email, role, token, status, expires_at, created_at, accepted_at) VALUES
  ('cccccccc-0000-4000-a000-000000000001','a1@full.test','admin','ob-t1','accepted','2027-01-01','2026-01-01','2026-01-02T00:00:00Z'),
  ('cccccccc-0000-4000-a000-000000000001','a2@full.test','admin','ob-t2','accepted','2027-01-01','2026-01-01','2026-01-09T00:00:00Z'),
  ('cccccccc-0000-4000-a000-000000000001','p1@full.test','producer','ob-t3','accepted','2027-01-01','2026-01-01','2026-01-03T00:00:00Z'),
  ('cccccccc-0000-4000-a000-000000000001','r1@full.test','artist','ob-t4','accepted','2027-01-01','2026-01-01','2026-01-06T00:00:00Z'),
  ('cccccccc-0000-4000-a000-000000000001','r2@full.test','artist','ob-t5','pending','2027-01-01','2026-01-01',NULL),
  ('cccccccc-0000-4000-a000-000000000002','a1@bare.test','admin','ob-t6','pending','2027-01-01','2026-01-01',NULL),
  ('cccccccc-0000-4000-a000-000000000003','late@legacy.test','admin','ob-t7','pending','2027-01-01','2026-06-01',NULL);

INSERT INTO public.shows (id, org_id, program, created_at) VALUES
  ('dddddddd-0000-4000-a000-000000000001','cccccccc-0000-4000-a000-000000000001','Show B','2026-01-04T00:00:00Z'),
  ('dddddddd-0000-4000-a000-000000000002','cccccccc-0000-4000-a000-000000000001','Show A','2026-01-03T00:00:00Z');
INSERT INTO public.show_dates (id, org_id, show_id, date, created_at) VALUES
  ('eeeeeeee-0000-4000-a000-000000000001','cccccccc-0000-4000-a000-000000000001','dddddddd-0000-4000-a000-000000000002','2026-03-01','2026-01-04T12:00:00Z'),
  ('eeeeeeee-0000-4000-a000-000000000002','cccccccc-0000-4000-a000-000000000001','dddddddd-0000-4000-a000-000000000002','2026-03-02','2026-01-05T00:00:00Z');
INSERT INTO public.artists (id, org_id, name, created_at) VALUES
  ('ffffffff-0000-4000-a000-000000000001','cccccccc-0000-4000-a000-000000000001','Ann','2026-01-05T12:00:00Z'),
  ('ffffffff-0000-4000-a000-000000000002','cccccccc-0000-4000-a000-000000000001','Ben','2026-01-07T00:00:00Z');
-- Booking 1: never offered (offered_at null), created 01-07. Booking 2: offered 01-08.
INSERT INTO public.bookings (id, org_id, show_date_id, artist_id, status, created_at, offered_at, confirmed_at) VALUES
  ('99999999-0000-4000-a000-000000000001','cccccccc-0000-4000-a000-000000000001','eeeeeeee-0000-4000-a000-000000000001','ffffffff-0000-4000-a000-000000000001','confirmed','2026-01-07T06:00:00Z',NULL,'2026-01-10T00:00:00Z'),
  ('99999999-0000-4000-a000-000000000002','cccccccc-0000-4000-a000-000000000001','eeeeeeee-0000-4000-a000-000000000002','ffffffff-0000-4000-a000-000000000002','soft_booked','2026-01-08T00:00:00Z','2026-01-08T00:00:00Z',NULL);
INSERT INTO public.booking_audit_log (org_id, booking_id, action, old_status, new_status, created_at) VALUES
  ('cccccccc-0000-4000-a000-000000000001','99999999-0000-4000-a000-000000000002','status_change','suggested','soft_booked','2026-01-09T00:00:00Z'),
  ('cccccccc-0000-4000-a000-000000000001','99999999-0000-4000-a000-000000000002','status_change',NULL,'suggested','2026-01-08T00:00:00Z');
INSERT INTO public.hire_orders (org_id, order_no, status, data, issued_at, created_at) VALUES
  ('cccccccc-0000-4000-a000-000000000001','OB-1','issued','{}','2026-01-11T00:00:00Z','2026-01-10T00:00:00Z'),
  ('cccccccc-0000-4000-a000-000000000001','OB-2','draft','{}',NULL,'2026-01-09T00:00:00Z');
-- ob-history: its bookings were deleted later; only the audit history (booking_id null) remains.
INSERT INTO public.booking_audit_log (org_id, booking_id, action, old_status, new_status, created_at) VALUES
  ('cccccccc-0000-4000-a000-000000000007',NULL,'created',NULL,'suggested','2026-02-01T00:00:00Z'),
  ('cccccccc-0000-4000-a000-000000000007',NULL,'status_change','suggested','soft_booked','2026-02-02T00:00:00Z');
SET session_replication_role = DEFAULT;

CREATE OR REPLACE FUNCTION pg_temp.act_as(_uid text) RETURNS void LANGUAGE plpgsql AS $$
BEGIN
  PERFORM set_config('request.jwt.claims', json_build_object('sub',_uid,'role','authenticated')::text, true);
END $$;

-- Guard.
SELECT pg_temp.act_as('bbbbbbbb-0000-4000-a000-0000000000b2');
SET LOCAL ROLE authenticated;
SELECT throws_ok($$SELECT * FROM public.platform_onboarding_milestones()$$, '42501', NULL,
  'non-super-admin is refused');
RESET ROLE;

-- Snapshot as the super-admin.
SELECT pg_temp.act_as('bbbbbbbb-0000-4000-a000-0000000000b1');
SET LOCAL ROLE authenticated;
CREATE TEMP TABLE m AS SELECT * FROM public.platform_onboarding_milestones();
RESET ROLE;

SELECT is((SELECT count(*)::int FROM m WHERE name IN ('ob-demo','ob-susp')), 0, 'demo and suspended orgs are excluded');
SELECT is((SELECT count(*)::int FROM m WHERE name LIKE 'ob-%'), 5, 'the five in-scope orgs are returned');

-- ob-full: each step is its earliest real proof.
SELECT is((SELECT org_created_at   FROM m WHERE name='ob-full'), '2026-01-01T00:00:00Z'::timestamptz, 'org_created_at');
SELECT is((SELECT admin_in_at      FROM m WHERE name='ob-full'), '2026-01-02T00:00:00Z'::timestamptz, 'admin_in_at is the earliest accepted admin invite, not the membership');
SELECT is((SELECT first_catalog_at FROM m WHERE name='ob-full'), '2026-01-03T00:00:00Z'::timestamptz, 'first_catalog_at is the earliest show');
SELECT is((SELECT first_date_at    FROM m WHERE name='ob-full'), '2026-01-04T12:00:00Z'::timestamptz, 'first_date_at is the earliest show date');
SELECT is((SELECT first_people_at  FROM m WHERE name='ob-full'), '2026-01-05T12:00:00Z'::timestamptz, 'first_people_at is the earliest artist');
SELECT is((SELECT first_login_at   FROM m WHERE name='ob-full'), '2026-01-06T00:00:00Z'::timestamptz, 'first_login_at ignores producer invites and pending artist invites');
SELECT is((SELECT first_ask_at     FROM m WHERE name='ob-full'), '2026-01-07T06:00:00Z'::timestamptz, 'first_ask_at falls back to created_at when offered_at is null');
SELECT is((SELECT first_yes_at     FROM m WHERE name='ob-full'), '2026-01-09T00:00:00Z'::timestamptz, 'first_yes_at is the earliest yes across audit log and confirmed_at');
SELECT is((SELECT first_contract_at FROM m WHERE name='ob-full'), '2026-01-11T00:00:00Z'::timestamptz, 'first_contract_at ignores unissued drafts');
SELECT ok((SELECT booking_flow_enabled AND contracts_enabled FROM m WHERE name='ob-full'), 'ob-full has both modules on');

-- ob-bare: a pending invite plus its membership proves nothing.
SELECT ok((SELECT admin_in_at IS NULL FROM m WHERE name='ob-bare'), 'pending admin invite with membership is not admin_in');
SELECT ok((SELECT num_nulls(first_catalog_at, first_date_at, first_people_at, first_login_at, first_ask_at, first_yes_at, first_contract_at) = 7
           FROM m WHERE name='ob-bare'), 'an empty org has no milestones beyond creation');
SELECT is((SELECT org_kind FROM m WHERE name='ob-bare'), 'staffing', 'org_kind is returned');

-- ob-legacy: no admin invitation at all, so the admin membership is the only evidence.
SELECT is((SELECT admin_in_at FROM m WHERE name='ob-legacy'), '2026-01-03T00:00:00Z'::timestamptz, 'legacy org falls back to the admin membership');
SELECT ok((SELECT count(*) = 1 FROM public.org_invitations WHERE token = 'ob-t7'), 'legacy org has a later pending admin invite, which must not undo admin_in');

-- ob-off: module flags.
SELECT ok((SELECT NOT booking_flow_enabled AND NOT contracts_enabled FROM m WHERE name='ob-off'), 'disabled modules are reported');

-- ob-history: a yes always implies an earlier ask, even when only the history survives.
SELECT is((SELECT first_ask_at FROM m WHERE name='ob-history'), '2026-02-01T00:00:00Z'::timestamptz, 'first_ask_at reads booking history when the bookings are gone');
SELECT is((SELECT first_yes_at FROM m WHERE name='ob-history'), '2026-02-02T00:00:00Z'::timestamptz, 'first_yes_at reads booking history when the bookings are gone');

SELECT * FROM finish();
ROLLBACK;
