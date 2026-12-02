-- platform_onboarding_milestones: for every in-scope org (not demo, not suspended), the
-- earliest real timestamp that proves each of the nine onboarding steps. Backs the
-- Platform console "Onboarding" tab (super-admin only).
-- Spec: docs/superpowers/specs/2026-12-02-onboarding-funnel-by-workspace-type-design.md
--
-- A milestone is the earliest row that proves it, never an absence of counter-evidence.
-- org_memberships rows are written when an invite is SENT (PR #239), so membership dates are
-- not evidence that anyone signed in. The one exception: an admin membership created before
-- the org's first admin invitation (bootstrap or legacy admins) counts for admin_in_at.
-- The service_role grant follows house rule only: auth.uid() is null for service_role, so the
-- guard refuses it. Do not wire a cron to this function.

create or replace function public.platform_onboarding_milestones()
returns table (
  org_id uuid,
  name text,
  org_kind text,
  booking_flow_enabled boolean,
  contracts_enabled boolean,
  org_created_at timestamptz,
  admin_in_at timestamptz,
  first_catalog_at timestamptz,
  first_date_at timestamptz,
  first_people_at timestamptz,
  first_login_at timestamptz,
  first_ask_at timestamptz,
  first_yes_at timestamptz,
  first_contract_at timestamptz
)
language plpgsql stable security definer set search_path = public as $$
begin
  if not public.is_super_admin(auth.uid()) then
    raise exception 'Forbidden: platform admin only' using errcode = '42501';
  end if;
  return query
    select
      o.id,
      o.name,
      o.org_kind,
      public.is_feature_enabled(o.id, 'booking_flow'),
      public.is_feature_enabled(o.id, 'hire_orders'),
      o.created_at,
      -- Earliest accepted admin invite, or an admin membership that predates every admin
      -- invitation (bootstrap/legacy admins). Memberships written at or after an invite was
      -- sent are not evidence, and a later invite can never undo an earlier admin.
      least(
        (select min(i.accepted_at) from public.org_invitations i where i.org_id = o.id and i.role = 'admin'),
        (select min(m.created_at) from public.org_memberships m
          where m.org_id = o.id and m.role = 'admin'
            and m.created_at < coalesce(
              (select min(i.created_at) from public.org_invitations i where i.org_id = o.id and i.role = 'admin'),
              'infinity'::timestamptz))
      ),
      (select min(s.created_at)  from public.shows s       where s.org_id = o.id),
      (select min(sd.created_at) from public.show_dates sd where sd.org_id = o.id),
      (select min(a.created_at)  from public.artists a     where a.org_id = o.id),
      (select min(i.accepted_at) from public.org_invitations i where i.org_id = o.id and i.role = 'artist'),
      -- Any booking history row proves a booking existed, so an ask went out. The audit log
      -- outlives deleted bookings (booking_id ON DELETE SET NULL), and reading it here keeps
      -- first_ask_at <= first_yes_at.
      least(
        (select min(coalesce(b.offered_at, b.created_at)) from public.bookings b where b.org_id = o.id),
        (select min(l.created_at) from public.booking_audit_log l where l.org_id = o.id)
      ),
      least(
        (select min(l.created_at) from public.booking_audit_log l
          where l.org_id = o.id and l.new_status in ('soft_booked', 'confirmed')),
        (select min(b.confirmed_at) from public.bookings b where b.org_id = o.id)
      ),
      (select min(h.issued_at) from public.hire_orders h where h.org_id = o.id)
    from public.organizations o
    where o.is_demo = false and o.status <> 'suspended'
    order by o.created_at desc;
end;
$$;

revoke all on function public.platform_onboarding_milestones() from public, anon;
grant execute on function public.platform_onboarding_milestones() to authenticated, service_role;
