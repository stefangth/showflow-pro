-- Sport workspace type: the seeded starter roster ("Main roster", "Default roster") is
-- renamed to "Stammkader" / "Standardkader" the first time a sport org chooses German.
-- One-shot by construction: it matches only the untouched seeded name and description,
-- so an admin's own roster name is never overwritten, and a second run matches nothing.
-- It also skips an org that already has a cast named Stammkader (no duplicate names).
-- Sample orgs are production/staffing only, so the sample read-only guard never sees a
-- matching row.

create or replace function public.sport_starter_roster_de()
returns trigger
language plpgsql security definer set search_path = public as $$
begin
  if new.org_id is null or new.key <> 'org_language' or new.value <> '"de"'::jsonb then
    return null;
  end if;
  if not exists (select 1 from public.organizations where id = new.org_id and org_kind = 'sport') then
    return null;
  end if;

  update public.casts c
     set name = 'Stammkader', description = 'Standardkader'
   where c.org_id = new.org_id
     and c.name = 'Main roster'
     and c.description = 'Default roster'
     and not exists (
       select 1 from public.casts x where x.org_id = new.org_id and x.name = 'Stammkader'
     );
  return null;
end;
$$;
revoke all on function public.sport_starter_roster_de() from public, anon, authenticated;

drop trigger if exists sport_starter_roster_de on public.app_settings;
create trigger sport_starter_roster_de
  after insert or update of value on public.app_settings
  for each row when (new.key = 'org_language')
  execute function public.sport_starter_roster_de();
