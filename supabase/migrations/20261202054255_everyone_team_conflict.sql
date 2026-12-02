-- Everyone team: two first active artists of a staffing org inserted at the same time
-- both reached the insert, and the second failed on casts_one_everyone_per_org (rolling
-- back the artist insert that fired it). The insert now yields on that conflict and the
-- function returns the team the other transaction created. The winner ranks it, so the
-- loser returns straight away. Same signature, security definer, search_path and grants.
-- Spec: docs/superpowers/specs/2026-12-02-quick-start-per-workspace-type-design.md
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
  on conflict do nothing
  returning id into v_id;

  if v_id is null then
    -- Lost the race: the other transaction has committed its Everyone (the conflict
    -- waited for it), and it ranks the team itself.
    select id into v_id from public.casts where org_id = p_org and auto_kind = 'everyone';
    return v_id;
  end if;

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

revoke all on function public.ensure_everyone_team(uuid) from public, anon, authenticated;
grant execute on function public.ensure_everyone_team(uuid) to service_role;
