-- Automatic "Everyone" team for staffing orgs.
--
-- ADD-ONLY RULE: the sync below only ever INSERTs (guarded by NOT EXISTS / ON CONFLICT DO
-- NOTHING). It never updates or deletes a row and never re-ranks an existing city, so
-- whatever an agency set up by hand is left alone. The only UPDATE in this file is the
-- stop condition (auto_sync := false).
-- Spec: docs/superpowers/specs/2026-12-02-quick-start-per-workspace-type-design.md

alter table public.casts
  add column auto_kind text null check (auto_kind in ('everyone')),
  add column auto_sync boolean not null default false;

create unique index casts_one_everyone_per_org
  on public.casts (org_id) where auto_kind = 'everyone';

-- Internal: creates the org's Everyone team. Creates nothing for a non-staffing org, or for
-- a staffing org that has any cast. Returns the Everyone id (existing or new), else null.
create or replace function public.ensure_everyone_team(p_org uuid)
returns uuid
language plpgsql
security definer
set search_path = public
as $$
declare
  v_id uuid;
begin
  if not exists (select 1 from public.organizations where id = p_org and org_kind = 'staffing') then
    return null;
  end if;

  select id into v_id from public.casts where org_id = p_org and auto_kind = 'everyone';
  if v_id is not null then
    return v_id;
  end if;

  if exists (select 1 from public.casts where org_id = p_org) then
    return null;
  end if;

  insert into public.casts (org_id, name, auto_kind, auto_sync)
  values (p_org, 'Everyone', 'everyone', true)
  returning id into v_id;

  insert into public.cast_city_priority (cast_id, city_id, priority)
  select v_id, c.id, 1
  from public.cities c
  where c.org_id = p_org
    and not exists (
      select 1 from public.cast_city_priority p where p.city_id = c.id and p.priority = 1
    )
  on conflict do nothing;

  return v_id;
end;
$$;

-- Artist became active (insert, or status update): join Everyone. The first active artist of
-- a staffing org creates it. An artist who becomes inactive stays a member on purpose
-- (add-only); the offer engine already skips inactive artists, and the agency can remove them.
create or replace function public.everyone_sync_artist()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
declare
  v_cast uuid;
  v_sync boolean;
begin
  if new.status is distinct from 'active' then
    return new;
  end if;
  if not exists (select 1 from public.organizations where id = new.org_id and org_kind = 'staffing') then
    return new;
  end if;

  select id, auto_sync into v_cast, v_sync
  from public.casts where org_id = new.org_id and auto_kind = 'everyone';

  if v_cast is null then
    if exists (select 1 from public.artists
               where org_id = new.org_id and status = 'active' and id <> new.id) then
      return new;
    end if;
    v_cast := public.ensure_everyone_team(new.org_id);
    if v_cast is null then
      return new;
    end if;
  elsif not v_sync then
    return new;
  end if;

  insert into public.cast_members (cast_id, artist_id)
  values (v_cast, new.id)
  on conflict do nothing;
  return new;
end;
$$;

create or replace function public.everyone_sync_city()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
declare
  v_cast uuid;
begin
  select c.id into v_cast
  from public.casts c
  join public.organizations o on o.id = c.org_id and o.org_kind = 'staffing'
  where c.org_id = new.org_id and c.auto_kind = 'everyone' and c.auto_sync;

  if v_cast is null then
    return new;
  end if;

  insert into public.cast_city_priority (cast_id, city_id, priority)
  select v_cast, new.id, 1
  where not exists (
    select 1 from public.cast_city_priority p where p.city_id = new.id and p.priority = 1
  )
  on conflict do nothing;
  return new;
end;
$$;

-- The org left staffing: stop the sync (the one allowed update).
create or replace function public.everyone_stop_on_kind_change()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
begin
  if new.org_kind is distinct from 'staffing' then
    update public.casts set auto_sync = false
    where org_id = new.id and auto_kind = 'everyone' and auto_sync;
  end if;
  return new;
end;
$$;

create trigger everyone_sync_artist_ins
  after insert on public.artists
  for each row execute function public.everyone_sync_artist();
create trigger everyone_sync_artist_upd
  after update of status on public.artists
  for each row when (new.status is distinct from old.status)
  execute function public.everyone_sync_artist();
create trigger everyone_sync_city_ins
  after insert on public.cities
  for each row execute function public.everyone_sync_city();
create trigger everyone_stop_on_kind_change
  after update of org_kind on public.organizations
  for each row when (new.org_kind is distinct from old.org_kind)
  execute function public.everyone_stop_on_kind_change();

-- Client-callable: switch Everyone to manual. Admin, or producer with manage_casts
-- (super-admins pass through has_org_role).
create or replace function public.set_everyone_manual(p_org uuid)
returns void
language plpgsql
security definer
set search_path = public
as $$
declare
  v_uid uuid := auth.uid();
begin
  if not (public.has_org_role(v_uid, p_org, 'admin')
          or (public.has_org_role(v_uid, p_org, 'producer')
              and public.is_capability_enabled(p_org, 'producer_can_manage_casts'))) then
    raise exception 'Forbidden: admin or casts manager only' using errcode = '42501';
  end if;

  update public.casts set auto_sync = false
  where org_id = p_org and auto_kind = 'everyone';
end;
$$;

revoke all on function public.ensure_everyone_team(uuid) from public, anon, authenticated;
revoke all on function public.everyone_sync_artist() from public, anon, authenticated;
revoke all on function public.everyone_sync_city() from public, anon, authenticated;
revoke all on function public.everyone_stop_on_kind_change() from public, anon, authenticated;
grant execute on function public.ensure_everyone_team(uuid) to service_role;
grant execute on function public.everyone_sync_artist() to service_role;
grant execute on function public.everyone_sync_city() to service_role;
grant execute on function public.everyone_stop_on_kind_change() to service_role;

revoke all on function public.set_everyone_manual(uuid) from public, anon;
grant execute on function public.set_everyone_manual(uuid) to authenticated, service_role;

-- Backfill: staffing orgs with active artists, no casts, and no booking history.
do $$
declare
  r record;
  v_cast uuid;
begin
  for r in
    select o.id from public.organizations o
    where o.org_kind = 'staffing'
      and exists (select 1 from public.artists a where a.org_id = o.id and a.status = 'active')
      and not exists (select 1 from public.casts c where c.org_id = o.id)
      and not exists (select 1 from public.bookings b where b.org_id = o.id)
      and not exists (select 1 from public.booking_audit_log l where l.org_id = o.id)
  loop
    v_cast := public.ensure_everyone_team(r.id);
    if v_cast is not null then
      insert into public.cast_members (cast_id, artist_id)
      select v_cast, a.id from public.artists a
      where a.org_id = r.id and a.status = 'active'
      on conflict do nothing;
    end if;
  end loop;
end $$;
