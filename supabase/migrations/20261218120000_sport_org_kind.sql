-- Sport workspace type: organizations.org_kind accepts 'sport'.
--  1. Widen the CHECK constraint.
--  2. set_org_kind and provision_org accept 'sport' (bodies as in 20261007120000).
--  3. Global starter catalog for sport (roles + one roster); seed_org_starter_catalog
--     reads it for sport orgs and the theatre template for every other kind.
-- starter_catalog_template_sport needs no entry in app_setting_capability: its
-- "else null" branch already makes any unlisted key admin-only.
-- The seeded roster is "Main roster" for every sport org (provision_org has no language);
-- a later migration renames it to "Stammkader" when the org first chooses German.

alter table public.organizations drop constraint organizations_org_kind_check;
alter table public.organizations
  add constraint organizations_org_kind_check check (org_kind in ('production','staffing','sport'));

comment on column public.organizations.org_kind is
  'Workspace type: production | staffing | sport. Drives UI vocabulary and presentation only; never data or booking behaviour.';

create or replace function public.set_org_kind(p_org uuid, p_kind text)
returns void
language plpgsql security definer set search_path = public as $$
declare v_caller uuid := auth.uid();
begin
  if not public.has_org_role(v_caller, p_org, 'admin') then
    raise exception 'Forbidden: org admin only' using errcode = '42501';
  end if;
  if p_kind is null or p_kind not in ('production','staffing','sport') then
    raise exception 'Unknown workspace type' using errcode = '22023';
  end if;
  update public.organizations
     set org_kind = p_kind, org_kind_set_at = now()
   where id = p_org;
end;
$$;
revoke all on function public.set_org_kind(uuid, text) from public, anon;
grant execute on function public.set_org_kind(uuid, text) to authenticated, service_role;

create or replace function public.provision_org(
  p_name text, p_slug text, p_admin_email text, p_role app_role default 'admin', p_org_kind text default 'production'
) returns jsonb
language plpgsql security definer set search_path = public as $$
declare v_org uuid; v_token text; v_uid uuid := auth.uid();
begin
  if not public.is_super_admin(v_uid) then
    raise exception 'Forbidden: platform admin only' using errcode = '42501';
  end if;
  if coalesce(btrim(p_name),'') = '' or coalesce(btrim(p_slug),'') = '' or coalesce(btrim(p_admin_email),'') = '' then
    raise exception 'name, slug and admin_email are required' using errcode = '22023';
  end if;
  if p_org_kind is null or p_org_kind not in ('production','staffing','sport') then
    raise exception 'Unknown workspace type' using errcode = '22023';
  end if;

  insert into public.organizations (name, slug, created_by, org_kind, org_kind_set_at)
  values (btrim(p_name), lower(btrim(p_slug)), v_uid, p_org_kind, now())
  returning id into v_org;            -- duplicate slug bubbles up as 23505

  perform public.seed_org_starter_catalog(v_org);

  insert into public.org_invitations (org_id, email, role, invited_by)
  values (v_org, lower(btrim(p_admin_email)), p_role, v_uid)
  returning token into v_token;

  return jsonb_build_object('org_id', v_org, 'token', v_token);
end;
$$;
revoke all on function public.provision_org(text,text,text,app_role,text) from public, anon;
grant execute on function public.provision_org(text,text,text,app_role,text) to authenticated;

insert into public.app_settings (org_id, key, value)
-- The roster name "Main roster" (description "Default roster") is matched literally by
-- public.sport_starter_roster_de() (20261218130000) to rename it "Stammkader" in German.
-- Change both together.
values (null, 'starter_catalog_template_sport', '{
  "skills": ["Anthem singer","Half time act","MC","DJ","Mascot","Dance team"],
  "cities": [],
  "casts": [{"name":"Main roster","description":"Default roster"}]
}'::jsonb)
on conflict (org_id, key) do nothing;

create or replace function public.seed_org_starter_catalog(_org uuid)
returns void language plpgsql security definer set search_path = public as $$
declare tmpl jsonb; v_name text; v_cast jsonb; v_kind text;
begin
  select org_kind into v_kind from public.organizations where id = _org;
  tmpl := public.get_org_setting(
    null,
    case when v_kind = 'sport' then 'starter_catalog_template_sport' else 'starter_catalog_template' end
  );
  if tmpl is null then return; end if;

  for v_name in select jsonb_array_elements_text(coalesce(tmpl->'skills','[]'::jsonb)) loop
    insert into public.skills (org_id, name) values (_org, v_name)
    on conflict (org_id, name) do nothing;
  end loop;

  for v_name in select jsonb_array_elements_text(coalesce(tmpl->'cities','[]'::jsonb)) loop
    insert into public.cities (org_id, name) values (_org, v_name)
    on conflict (org_id, name) do nothing;
  end loop;

  for v_cast in select * from jsonb_array_elements(coalesce(tmpl->'casts','[]'::jsonb)) loop
    insert into public.casts (org_id, name, description)
    select _org, v_cast->>'name', v_cast->>'description'
    where not exists (
      select 1 from public.casts c where c.org_id = _org and c.name = v_cast->>'name'
    );
  end loop;
end;
$$;
-- Internal helper: only provision_org / set_org_kind (SECURITY DEFINER) call it. The 20260604
-- migration revoked from public only, and Supabase default privileges had already granted
-- EXECUTE to anon and authenticated, so close that here. service_role keeps its grant.
revoke execute on function public.seed_org_starter_catalog(uuid) from public, anon, authenticated;
