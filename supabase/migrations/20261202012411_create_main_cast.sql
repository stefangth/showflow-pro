-- Quick start (production orgs): name one main cast, add the chosen artists, and rank it
-- priority 1 in every city that has no priority 1 yet. Existing rankings are never changed.
-- Spec: docs/superpowers/specs/2026-12-02-quick-start-per-workspace-type-design.md
create or replace function public.create_main_cast(p_org uuid, p_name text, p_artist_ids uuid[])
returns uuid
language plpgsql
security definer
set search_path = public
as $$
declare
  v_uid uuid := auth.uid();
  v_name text := btrim(coalesce(p_name, ''));
  v_ids uuid[];
  v_cast uuid;
begin
  if not (public.has_org_role(v_uid, p_org, 'admin')
          or (public.has_org_role(v_uid, p_org, 'producer')
              and public.is_capability_enabled(p_org, 'producer_can_manage_casts'))) then
    raise exception 'Forbidden: admin or casts manager only' using errcode = '42501';
  end if;

  if v_name = '' then
    raise exception 'Cast name is required' using errcode = '22023';
  end if;
  if p_artist_ids is null or coalesce(array_length(p_artist_ids, 1), 0) = 0 then
    raise exception 'Pick at least one artist' using errcode = '22023';
  end if;

  select array_agg(distinct x) into v_ids from unnest(p_artist_ids) as x;
  if exists (select 1 from unnest(v_ids) as x
             where x is null
                or not exists (select 1 from public.artists a where a.id = x and a.org_id = p_org)) then
    raise exception 'Every artist must belong to this organization' using errcode = '22023';
  end if;

  insert into public.casts (org_id, name, created_by)
  values (p_org, v_name, v_uid)
  returning id into v_cast;

  insert into public.cast_members (cast_id, artist_id, org_id)
  select v_cast, x, p_org from unnest(v_ids) as x;

  -- Add-only: a city that already has any priority 1 is skipped entirely.
  insert into public.cast_city_priority (cast_id, city_id, priority, org_id)
  select v_cast, c.id, 1, p_org
  from public.cities c
  where c.org_id = p_org
    and not exists (select 1 from public.cast_city_priority p
                    where p.city_id = c.id and p.priority = 1);

  return v_cast;
end;
$$;

revoke all on function public.create_main_cast(uuid, text, uuid[]) from public, anon;
grant execute on function public.create_main_cast(uuid, text, uuid[]) to authenticated, service_role;
