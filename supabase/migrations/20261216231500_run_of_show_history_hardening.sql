-- Run of show history hardening (review on PR 435).
--
-- 20261216230000_run_of_show_history.sql is already merged and must not be edited, so
-- the follow-up changes live here. Three changes:
--   1. Growth: a checkpoint identical to the newest checkpoint or named version, with no
--      session since, is not stored again (run_of_show_write_point). A before_clear
--      checkpoint on a sheet with no rows is skipped (run_of_show_checkpoint). A sheet
--      keeps at most 50 named versions (save_run_of_show_version).
--   2. Misuse: run_of_show_snapshot_diff is internal; no role may execute it directly.
--   3. Speed: list_run_of_show_versions reads snapshots only for the newest 20 entries.
--      Older entries derive has_after from kind and position.
-- create or replace keeps the existing owners, security attributes and grants.

revoke all on function public.run_of_show_snapshot_diff(jsonb, jsonb) from public, anon, authenticated, service_role;

create or replace function public.run_of_show_write_point(
  p_sheet uuid, p_kind text, p_reason text, p_label text, p_meta jsonb
)
returns uuid
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
  v_snap jsonb;
  v_id uuid;
begin
  if p_kind is null or p_kind not in ('checkpoint', 'named') then
    raise exception 'run_of_show_bad_version_kind' using errcode = '22023';
  end if;

  v_snap := public.run_of_show_snapshot(p_sheet);
  if v_snap is null then
    raise exception 'run_of_show_not_found' using errcode = 'P0002';
  end if;

  update public.run_of_show_versions
     set summary = coalesce(summary, public.run_of_show_snapshot_diff(snapshot, v_snap)),
         ended = true
   where sheet_id = p_sheet and kind = 'session' and not ended;

  -- A checkpoint identical to the newest checkpoint or named entry, with no session
  -- since, adds nothing: return that entry. Named versions are always inserted.
  if p_kind = 'checkpoint' then
    select v.id into v_id
      from public.run_of_show_versions v
     where v.sheet_id = p_sheet and v.kind in ('checkpoint', 'named')
     order by v.created_at desc, v.id desc
     limit 1;
    if v_id is not null
       and (select v.snapshot from public.run_of_show_versions v where v.id = v_id) = v_snap
       and not exists (
         select 1 from public.run_of_show_versions s, public.run_of_show_versions e
          where e.id = v_id and s.sheet_id = p_sheet and s.kind = 'session'
            and (s.created_at, s.id) > (e.created_at, e.id)) then
      perform set_config('showflow.ros_history_paused', p_sheet::text, true);
      return v_id;
    end if;
    v_id := null;
  end if;

  insert into public.run_of_show_versions (sheet_id, kind, label, reason, meta, snapshot, created_by)
  values (
    p_sheet,
    p_kind,
    case when p_kind = 'named' then btrim(p_label) end,
    case when p_kind = 'checkpoint' then p_reason end,
    coalesce(p_meta, '{}'::jsonb),
    v_snap,
    auth.uid())
  returning id into v_id;

  insert into public.run_of_show_version_artists (version_id, artist_id)
  select distinct v_id, x.artist_id::uuid
    from jsonb_array_elements(v_snap->'rows') r,
         jsonb_array_elements_text(r->'artist_ids') x(artist_id);

  perform set_config('showflow.ros_history_paused', p_sheet::text, true);
  return v_id;
end;
$$;

create or replace function public.run_of_show_checkpoint(
  p_sheet uuid, p_reason text, p_source_sheet uuid default null)
returns uuid
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
  v_org uuid;
  v_meta jsonb;
  v_source_date date;
begin
  select s.org_id into v_org from public.run_of_show_sheets s where s.id = p_sheet;
  if v_org is null or not public.can_edit_run_of_show(v_org) then
    raise exception 'run_of_show_forbidden' using errcode = '42501';
  end if;
  -- The meta is built here, never taken from the client.
  if p_reason = 'before_clear' and p_source_sheet is null then
    v_meta := '{}'::jsonb;
  elsif p_reason = 'before_copy' and p_source_sheet is not null then
    select sd.date into v_source_date
      from public.run_of_show_sheets s
      join public.show_dates sd on sd.id = s.show_date_id
     where s.id = p_source_sheet and s.org_id = v_org;
    if not found then
      raise exception 'run_of_show_bad_checkpoint' using errcode = '22023';
    end if;
    v_meta := jsonb_build_object('source_sheet_id', p_source_sheet, 'source_date', v_source_date);
  else
    raise exception 'run_of_show_bad_checkpoint' using errcode = '22023';
  end if;
  perform 1 from public.run_of_show_sheets s where s.id = p_sheet for no key update;
  -- Nothing to keep for a sheet with no rows.
  if p_reason = 'before_clear'
     and not exists (select 1 from public.run_of_show_rows r where r.sheet_id = p_sheet) then
    return null;
  end if;
  return public.run_of_show_write_point(p_sheet, 'checkpoint', p_reason, null, v_meta);
end;
$$;

create or replace function public.save_run_of_show_version(p_sheet uuid, p_label text)
returns uuid
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
  v_org uuid;
  v_label text := btrim(p_label);
begin
  select s.org_id into v_org from public.run_of_show_sheets s where s.id = p_sheet;
  if v_org is null or not public.can_edit_run_of_show(v_org) then
    raise exception 'run_of_show_forbidden' using errcode = '42501';
  end if;
  if v_label is null or char_length(v_label) not between 1 and 80 then
    raise exception 'run_of_show_version_label'
      using errcode = '22023', hint = 'A version name has 1 to 80 characters.';
  end if;
  -- No row writes, so the sheet lock alone keeps the documented order.
  perform 1 from public.run_of_show_sheets s where s.id = p_sheet for no key update;
  if (select count(*) from public.run_of_show_versions v
       where v.sheet_id = p_sheet and v.kind = 'named') >= 50 then
    raise exception 'run_of_show_version_limit'
      using errcode = 'P0001', hint = 'A sheet keeps up to 50 named versions.';
  end if;
  return public.run_of_show_write_point(p_sheet, 'named', null, v_label, '{}'::jsonb);
end;
$$;

create or replace function public.list_run_of_show_versions(p_sheet uuid)
returns table(
  id uuid, kind text, label text, reason text, meta jsonb, summary jsonb,
  created_at timestamptz, last_edit_at timestamptz, created_by_name text,
  editor_names text[], has_after boolean)
language plpgsql
stable
security definer
set search_path = public, pg_temp
as $$
declare
  v_org uuid;
  v_current jsonb;
begin
  select s.org_id into v_org from public.run_of_show_sheets s where s.id = p_sheet;
  if v_org is null or not public.can_edit_run_of_show(v_org) then
    raise exception 'run_of_show_forbidden' using errcode = '42501';
  end if;
  v_current := public.run_of_show_snapshot(p_sheet);

  return query
  with entries as (
    select v.*, row_number() over (order by v.created_at desc, v.id desc) as rn,
           lag(v.id) over (order by v.created_at desc, v.id desc) is not null as has_later
      from public.run_of_show_versions v
     where v.sheet_id = p_sheet
     order by v.created_at desc, v.id desc
     limit 200
  )
  select e.id,
         e.kind,
         e.label,
         e.reason,
         e.meta,
         case when e.rn = 1 and e.kind = 'session'
              then public.run_of_show_snapshot_diff(e.snapshot, v_current)
              else e.summary end,
         e.created_at,
         e.last_edit_at,
         nullif(btrim(p.display_name), ''),
         case when e.kind = 'session' then coalesce((
           select array_agg(nullif(btrim(ep.display_name), '') order by nullif(btrim(ep.display_name), '') nulls last, ed.user_id)
             from public.run_of_show_version_editors ed
             left join public.profiles ep on ep.user_id = ed.user_id
            where ed.version_id = e.id), '{}'::text[])
         else '{}'::text[] end,
         case when e.rn <= 20
              then coalesce(tg.resolved is not null and tg.resolved <> v_current, false)
              when e.kind = 'session' then e.has_later
              else true end
    from entries e
    -- has_after is true exactly when restore would succeed: the resolved target exists
    -- and differs from the sheet as it is (v_current is computed once, above).
    -- Speed: that exact check (resolve + compare) runs only for the newest 20 entries.
    -- For older entries no snapshot is read: a checkpoint or named version always has a
    -- target, a session has one when a later entry exists. If such an old entry happens
    -- to equal the current sheet, restore still refuses it with
    -- run_of_show_version_is_current, which the UI maps to friendly copy.
    cross join lateral (
      select t.raw,
             case when e.rn <= 20 then public.run_of_show_resolve_snapshot(t.raw, v_org) end as resolved
        from (select case when e.rn <= 20 then public.run_of_show_version_target(e.id) end as raw) t
    ) tg
    left join public.profiles p on p.user_id = e.created_by
   order by e.rn;
end;
$$;

