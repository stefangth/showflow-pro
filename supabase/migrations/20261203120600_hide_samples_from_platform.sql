-- Shared sample workspace, part 7: sample orgs stay out of the Platform console.
-- Sample orgs (organizations.sample_kind) are demo-like fixtures, not customers, so
-- platform_org_stats() and platform_onboarding_milestones() skip them. The onboarding RPC
-- also reports organizations.sample_opened_at (when a real org first opened a sample).
-- Bodies are verbatim copies of the newest definitions plus the filter / new column.

-- platform_org_stats: same return type, so create or replace is enough.
create or replace function public.platform_org_stats()
returns table (
  org_id uuid, name text, slug text, status text,
  member_count int, active_artist_count int, bookings_30d int, last_activity_at timestamptz,
  is_demo boolean, org_kind text
)
language plpgsql stable security definer set search_path = public as $$
begin
  if not public.is_super_admin(auth.uid()) then
    raise exception 'Forbidden: platform admin only' using errcode = '42501';
  end if;
  return query
    select
      o.id, o.name, o.slug, o.status,
      (select count(distinct m.user_id)::int from public.org_memberships m where m.org_id = o.id),
      (select count(*)::int from public.artists a where a.org_id = o.id and a.status = 'active'),
      (select count(*)::int from public.bookings b where b.org_id = o.id and b.created_at >= now() - interval '30 days'),
      greatest(
        (select max(b.created_at)  from public.bookings b      where b.org_id  = o.id),
        (select max(sd.created_at) from public.show_dates sd    where sd.org_id = o.id),
        (select max(cm.created_at) from public.chat_messages cm where cm.org_id = o.id)
      ),
      o.is_demo,
      o.org_kind
    from public.organizations o
    where o.sample_kind is null
    order by o.created_at desc;
end;
$$;
revoke all on function public.platform_org_stats() from public, anon;
grant execute on function public.platform_org_stats() to authenticated;

-- platform_onboarding_milestones: return type grows, so drop and re-create.
drop function if exists public.platform_onboarding_milestones();
create function public.platform_onboarding_milestones()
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
  first_contract_at timestamptz,
  sample_opened_at timestamptz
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
      (select min(h.issued_at) from public.hire_orders h where h.org_id = o.id),
      o.sample_opened_at
    from public.organizations o
    where o.is_demo = false and o.status <> 'suspended' and o.sample_kind is null
    order by o.created_at desc;
end;
$$;

revoke all on function public.platform_onboarding_milestones() from public, anon;
grant execute on function public.platform_onboarding_milestones() to authenticated, service_role;
