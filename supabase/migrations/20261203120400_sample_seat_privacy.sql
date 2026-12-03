-- Shared sample workspace: visitors stay private to each other, and a sample seat never
-- counts as a real admin role.
--
-- Every visitor holds an ordinary admin seat (org_memberships.sample_until is not null) in
-- the same shared sample org, so without this the ordinary co-member rules would show each
-- visitor the other visitors' emails, names and last sign-in. Ruling: in a sample, a user
-- never sees OTHER users' seats or reaches their profiles through the sample. The sample's
-- own synthetic members (sample_until is null) stay visible.
--
-- Also: sole_admin_orgs and set_org_member_role's last-admin check ignore sample orgs, so
-- a lone visitor is never the "sole admin" that blocks deleting their account, and account
-- anonymization removes sample seats with the write switch on (the guard otherwise refuses
-- a super-admin or org admin removing someone else's seat).
--
-- Function bodies are verbatim copies of the live definitions (pg_get_functiondef) with
-- only the marked sample additions. CREATE OR REPLACE keeps the existing grants.

-- ── org_memberships: hide other users' seats ────────────────────────────────
-- RESTRICTIVE, SELECT only: it narrows both org_memberships_read and the admin ALL
-- policy (which also grants SELECT). Seats only exist in sample orgs, so real orgs are
-- unaffected. Definer functions (is_org_member, has_org_role) bypass RLS as before.
drop policy if exists org_memberships_hide_other_sample_seats on public.org_memberships;
create policy org_memberships_hide_other_sample_seats
  on public.org_memberships
  as restrictive
  for select
  to authenticated
  using (
    sample_until is null
    or user_id = auth.uid()
    or public.is_super_admin(auth.uid())
  );

-- ── profiles: a shared sample is not a shared org ───────────────────────────
-- Verbatim 20260702120001_restrict_profiles_select_shared_org.sql plus one conjunct:
-- the target's row must not be a sample seat.
drop policy if exists "Users can view co-org and own profiles" on public.profiles;
create policy "Users can view co-org and own profiles"
  on public.profiles for select
  to authenticated
  using (
    user_id = auth.uid()
    or public.is_super_admin(auth.uid())
    or exists (
      select 1
      from public.org_memberships m_self
      join public.org_memberships m_target
        on m_target.org_id = m_self.org_id
      where m_self.user_id = auth.uid()
        and m_target.user_id = public.profiles.user_id
        -- Sample: another visitor's seat never makes their profile visible.
        and m_target.sample_until is null
    )
  );

-- ── list_org_members: no co-visitors ────────────────────────────────────────
CREATE OR REPLACE FUNCTION public.list_org_members(p_org uuid)
 RETURNS TABLE(user_id uuid, email text, display_name text, roles app_role[], last_sign_in_at timestamp with time zone)
 LANGUAGE plpgsql
 STABLE SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
begin
  if not public.has_org_role(auth.uid(), p_org, 'admin') then
    raise exception 'Forbidden: org admin only' using errcode = '42501';
  end if;
  return query
    select m.user_id,
           u.email::text,
           p.display_name,
           array_agg(m.role order by m.role) as roles,
           u.last_sign_in_at
    from public.org_memberships m
    join auth.users u on u.id = m.user_id
    left join public.profiles p on p.user_id = m.user_id
    where m.org_id = p_org
      -- Sample: other visitors' seats are private.
      and (m.sample_until is null or m.user_id = auth.uid())
    group by m.user_id, u.email, p.display_name, u.last_sign_in_at
    order by u.email;
end;
$function$;

-- ── list_org_admin_names: no co-visitor names ───────────────────────────────
CREATE OR REPLACE FUNCTION public.list_org_admin_names(p_org uuid)
 RETURNS SETOF text
 LANGUAGE plpgsql
 STABLE SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
begin
  if not public.is_org_member(auth.uid(), p_org) then
    raise exception 'Forbidden: org members only' using errcode = '42501';
  end if;
  return query
    select distinct p.display_name
    from public.org_memberships m
    join public.profiles p on p.user_id = m.user_id
    where m.org_id = p_org and m.role = 'admin' and p.display_name is not null and p.display_name <> ''
      -- Sample: other visitors' seats are private.
      and (m.sample_until is null or m.user_id = auth.uid())
    order by p.display_name;
end; $function$;

-- ── sole_admin_orgs: a sample is never an org to keep ───────────────────────
CREATE OR REPLACE FUNCTION public.sole_admin_orgs(p_user uuid)
 RETURNS TABLE(org_id uuid, org_name text)
 LANGUAGE sql
 STABLE SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
  select o.id, o.name
  from public.organizations o
  where (auth.uid() = p_user or public.is_super_admin(auth.uid()))
  -- Sample: a seat is a visit, not an org the user is responsible for.
  and o.sample_kind is null
  and exists (
    select 1 from public.org_memberships m
    where m.org_id = o.id and m.user_id = p_user and m.role = 'admin'
  )
  and (
    select count(distinct m2.user_id) from public.org_memberships m2
    where m2.org_id = o.id and m2.role = 'admin' and m2.user_id <> p_user
  ) = 0;
$function$;

-- ── set_org_member_role: no last-admin rule inside a sample ─────────────────
-- A visitor dropping their own seat must not hit "last admin". Removing anyone else's
-- seat is still refused by the guard.
CREATE OR REPLACE FUNCTION public.set_org_member_role(p_org uuid, p_user uuid, p_role app_role, p_action text)
 RETURNS void
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
declare v_caller uuid := auth.uid();
begin
  if not public.has_org_role(v_caller, p_org, 'admin') then
    raise exception 'Forbidden: org admin only' using errcode = '42501';
  end if;
  if p_action not in ('add','remove') then
    raise exception 'Invalid action' using errcode = '22023';
  end if;

  if p_action = 'add' then
    insert into public.org_memberships (org_id, user_id, role)
    values (p_org, p_user, p_role)
    on conflict (org_id, user_id, role) do nothing;
  else
    lock table public.org_memberships in share row exclusive mode;
    if p_role = 'admin'
       -- Sample: no org to keep alive.
       and not public.is_sample_org(p_org)
       and exists (
         select 1 from public.org_memberships
         where org_id = p_org and user_id = p_user and role = 'admin'
       )
       and (
         select count(distinct user_id) from public.org_memberships
         where org_id = p_org and role = 'admin' and user_id <> p_user
       ) < 1 then
      raise exception 'Cannot remove the last admin of the organization' using errcode = '42501';
    end if;
    delete from public.org_memberships
    where org_id = p_org and user_id = p_user and role = p_role;
  end if;
end;
$function$;

-- ── _anonymize_user_data: sample seats go with the account ──────────────────
-- Called by anonymize_user (self or super-admin) and admin_anonymize_removed_user (org
-- admin). When the caller is not the user, the guard refuses removing their seat, so the
-- seats are removed with the switch on first.
CREATE OR REPLACE FUNCTION public._anonymize_user_data(p_user uuid)
 RETURNS void
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
declare
  v_email text;
  v_prev text := coalesce(current_setting('showflow.sample_write', true), 'off');
begin
  select lower(email) into v_email from auth.users where id = p_user;

  delete from public.blocked_dates
    where artist_id in (select id from public.artists where user_id = p_user);

  update public.artists
    set name = 'Deleted artist', email = null, phone = null, bio = null, user_id = null
    where user_id = p_user;

  -- chat_messages.user_id is NOT NULL; delete the user's messages rather than nulling.
  delete from public.chat_messages where user_id = p_user;

  update public.booking_audit_log set performed_by = null where performed_by = p_user;
  update public.hire_order_signatures set signer_user_id = null where signer_user_id = p_user;
  update public.hire_orders set created_by = null where created_by = p_user;

  delete from public.notifications where user_id = p_user;
  delete from public.notification_preferences where user_id = p_user;
  -- Sample: remove the user's sample seats with the write switch on.
  perform set_config('showflow.sample_write', 'on', true);
  delete from public.org_memberships where user_id = p_user and sample_until is not null;
  perform set_config('showflow.sample_write', v_prev, true);
  delete from public.org_memberships where user_id = p_user;
  delete from public.org_invitations
    where lower(email) = (select lower(email) from auth.users where id = p_user);
  delete from public.profiles where user_id = p_user;

  if v_email is not null then
    update public.email_send_log set recipient_email = '[anonymized]'
      where lower(recipient_email) = v_email;
    delete from public.email_unsubscribe_tokens where lower(email) = v_email;
  end if;
end;
$function$;
