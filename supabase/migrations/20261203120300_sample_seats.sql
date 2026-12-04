-- Shared sample workspace, part 4: opening and leaving a sample.
--
-- A visitor (admin or producer of a real org, or a super-admin) gets an ordinary admin
-- seat in the sample org of their workspace type and language, good for one day
-- (org_memberships.sample_until). The read-only guard from part 1 keeps the sample
-- unchanged; these functions flip the write switch (showflow.sample_write) only around
-- the seat writes and restore the previous value afterwards.
--
-- organizations.sample_opened_at lives on the visitor's REAL org (not guarded): the
-- first time anyone there opened a sample. A funnel signal, nothing more.

alter table public.organizations
  add column sample_opened_at timestamptz null;

comment on column public.organizations.sample_opened_at is
  'First time someone from this org opened a sample workspace. Null if never.';

-- ── open_sample ─────────────────────────────────────────────────────────────
create or replace function public.open_sample(p_from_org uuid, p_lang text)
returns uuid
language plpgsql
security definer
set search_path = public
as $$
declare
  v_uid uuid := auth.uid();
  v_kind text;
  v_sample uuid;
  v_prev text := coalesce(current_setting('showflow.sample_write', true), 'off');
begin
  if v_uid is null then
    raise exception 'not authenticated' using errcode = '42501';
  end if;

  if not (public.has_org_role(v_uid, p_from_org, 'admin')
          or public.has_org_role(v_uid, p_from_org, 'producer')
          or public.is_super_admin(v_uid)) then
    raise exception 'open_sample refused: not an admin or producer of %', p_from_org
      using errcode = '42501';
  end if;

  select org_kind into v_kind
    from public.organizations
   where id = p_from_org and sample_kind is null;
  if not found then
    raise exception 'open_sample refused: % is not a real org', p_from_org
      using errcode = 'raise_exception';
  end if;

  select id into v_sample
    from public.organizations
   where sample_kind = v_kind and sample_lang in (coalesce(p_lang, 'en'), 'en')
   order by (sample_lang = coalesce(p_lang, 'en')) desc
   limit 1;
  if v_sample is null then
    raise exception 'open_sample: no sample workspace for kind %', v_kind
      using errcode = 'raise_exception';
  end if;

  perform set_config('showflow.sample_write', 'on', true);

  delete from public.org_memberships
   where user_id = v_uid and sample_until is not null and org_id <> v_sample;

  insert into public.org_memberships (user_id, org_id, role, sample_until)
  values (v_uid, v_sample, 'admin', now() + interval '1 day')
  on conflict (org_id, user_id, role)
  do update set sample_until = now() + interval '1 day'
     where public.org_memberships.sample_until is not null;

  perform set_config('showflow.sample_write', v_prev, true);

  -- Only the visitor's own org gets the funnel stamp: a super-admin opening a sample
  -- "from" an org they do not belong to must not mark that org.
  update public.organizations
     set sample_opened_at = coalesce(sample_opened_at, now())
   where id = p_from_org
     and exists (select 1 from public.org_memberships
                  where org_id = p_from_org and user_id = v_uid);

  return v_sample;
end;
$$;

revoke all on function public.open_sample(uuid, text) from public, anon;
grant execute on function public.open_sample(uuid, text) to authenticated;

-- ── leave_sample ────────────────────────────────────────────────────────────
-- Removing a visitor's own seat is allowed by the guard (R2a), so no switch is needed.
create or replace function public.leave_sample()
returns void
language plpgsql
security definer
set search_path = public
as $$
begin
  if auth.uid() is null then
    raise exception 'not authenticated' using errcode = '42501';
  end if;
  delete from public.org_memberships
   where user_id = auth.uid() and sample_until is not null;
end;
$$;

revoke all on function public.leave_sample() from public, anon;
grant execute on function public.leave_sample() to authenticated;

-- ── cleanup_sample_seats ────────────────────────────────────────────────────
create or replace function public.cleanup_sample_seats()
returns int
language plpgsql
security definer
set search_path = public
as $$
declare
  v_deleted int;
  v_prev text := coalesce(current_setting('showflow.sample_write', true), 'off');
begin
  -- The guard already lets pg_cron (no auth.uid()) remove seats; the switch keeps this
  -- working for any other caller too.
  perform set_config('showflow.sample_write', 'on', true);
  delete from public.org_memberships where sample_until < now();
  get diagnostics v_deleted = row_count;
  perform set_config('showflow.sample_write', v_prev, true);
  return v_deleted;
end;
$$;

revoke all on function public.cleanup_sample_seats() from public, anon, authenticated;
grant execute on function public.cleanup_sample_seats() to service_role;

-- ── sample_info ─────────────────────────────────────────────────────────────
create or replace function public.sample_info(p_org uuid)
returns table (kind text, lang text, artist_user_id uuid, artist_name text)
language sql
stable
security definer
set search_path = public
as $$
  select o.sample_kind, o.sample_lang, s.artist_user_id, s.artist_name
    from public.organizations o
    left join public.sample_state s on s.org_id = o.id
   where o.id = p_org
     and o.sample_kind is not null
     and public.is_org_member(auth.uid(), p_org);
$$;

revoke all on function public.sample_info(uuid) from public, anon;
grant execute on function public.sample_info(uuid) to authenticated;

-- ── Hourly cleanup (idempotent schedule) ────────────────────────────────────
DO $$
BEGIN
  PERFORM cron.unschedule(jobname)
  FROM cron.job
  WHERE jobname = 'sample-seat-cleanup';
EXCEPTION WHEN OTHERS THEN NULL;
END $$;

SELECT cron.schedule('sample-seat-cleanup', '23 * * * *', $$ select public.cleanup_sample_seats() $$);
