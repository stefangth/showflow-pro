-- Revert Werkbank Teil 1 (PR #386, ADR-0013 withdrawn). Werkbank Digital moved to its own
-- repository and Supabase project. The migrations 20261006120000..20261006150000 stay as
-- history because production recorded their versions; this migration undoes them in
-- reverse order and restores the schema of 20260914120000_org_kind.sql.

-- Organizations of a kind other than production or staffing must be deleted first (Platform
-- console), because the restored CHECK constraint would reject them. Fail loudly instead of
-- deleting org data from a migration.
do $$
begin
  if exists (select 1 from public.organizations where org_kind not in ('production','staffing')) then
    raise exception 'Delete organizations of kind handwerk before applying this migration'
      using errcode = '23514';
  end if;
end;
$$;

-- 20261006150000 and 20261006140000: the empty werkbank schema and its default privileges.
-- Reset the defaults explicitly so no pg_default_acl entry outlives the schema.
alter default privileges in schema werkbank
  revoke all on tables from authenticated, service_role;
alter default privileges in schema werkbank
  revoke all on sequences from authenticated, service_role;
alter default privileges in schema werkbank
  revoke all on functions from authenticated, service_role;
drop schema werkbank cascade;

-- 20261006120000 and 20261006130000: org kinds back from a table to a CHECK constraint.
drop trigger organizations_org_kind_guard on public.organizations;
drop function public.guard_org_kind_switch();

alter table public.organizations
  drop constraint organizations_org_kind_fkey,
  add constraint organizations_org_kind_check check (org_kind in ('production','staffing'));

comment on column public.organizations.org_kind is
  'Workspace type: production | staffing. Drives UI vocabulary and presentation only; never data or booking behaviour.';

-- set_org_kind and provision_org: bodies as in 20260914120000_org_kind.sql. Signatures
-- are unchanged, so create or replace keeps the grants; they are restated for clarity.
create or replace function public.set_org_kind(p_org uuid, p_kind text)
returns void
language plpgsql security definer set search_path = public as $$
declare v_caller uuid := auth.uid();
begin
  if not public.has_org_role(v_caller, p_org, 'admin') then
    raise exception 'Forbidden: org admin only' using errcode = '42501';
  end if;
  if p_kind is null or p_kind not in ('production','staffing') then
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
  if p_org_kind is null or p_org_kind not in ('production','staffing') then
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

-- Last: nothing references the registry any more.
drop table public.org_kinds;
