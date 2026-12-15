-- Run of show, review fixes on top of 20261215132624_run_of_show_schema.sql (live). That
-- migration is never edited; everything below redefines or adds.
--
--   * Sheets lose their DELETE policy. A plain sheet DELETE locked the sheet and then
--     cascaded to its rows (the reverse of the RPC lock order) and silently wiped a
--     populated running order. clear_run_of_show(p_sheet) is now the one way to empty a
--     sheet; the sheet itself goes only with its show date (the delete guard lets an
--     empty sheet cascade) or through the bulk deleters.
--   * can_edit_run_of_show(p_org): the write predicate of the Editors policies as one
--     helper. The INSERT branch of both sheet touch triggers checks it before taking any
--     lock, so a caller who cannot write never locks (or counts rows on) a foreign sheet:
--     BEFORE ROW triggers run ahead of the RLS WITH CHECK, which would otherwise be the
--     first refusal.
--   * set_run_of_show_row_artists drops NULL ids (a NULL in the list made the
--     `<> all (...)` delete keep every old link).
--   * set_run_of_show_row_duration(p_row, p_duration_seconds): duration is an item-only
--     field with its own RPC; plain row updates from the app carry the title only.
--   * Sheet column guards: created_by is the inserting user, show_date_id and created_by
--     are immutable after insert, copied_from_sheet_id must point at a sheet of the same
--     organization.
--   * run_of_show_share_links leaves the supabase_realtime publication. It holds live
--     tokens and no client subscribes to it (a deviation from the spec, which listed all
--     four tables).
--
-- Lock order, restated precisely (it replaces the "every RPC and trigger" claim in the
-- header of 20261215132624): the RPCs and every single-row write take rows of
-- run_of_show_rows first (ascending id when there are several), then their
-- run_of_show_row_artists links, then the run_of_show_sheets row. Known exceptions, all
-- outside the shipped data layer:
--   - the bulk deleters (delete_org, wipe_demo_org) and a show date delete lock the sheet
--     and then cascade to its rows;
--   - a multi-row plain DELETE or UPDATE through the API locks rows in scan order, not
--     by ascending id;
--   - deleting an artist cascades over its links on several rows, locking each link
--     before its row's sheet;
--   - a row inserted between an RPC's row pre-lock and its sheet lock is not covered by
--     the pre-lock.
-- PostgreSQL detects the resulting deadlocks and aborts one transaction; none is
-- reachable from src/data/runOfShow.ts, which writes one row at a time or through the
-- RPCs.

-- ── 1. No direct sheet delete; clear_run_of_show empties a sheet ───────────────
drop policy if exists "Editors delete run of show sheets" on public.run_of_show_sheets;

create or replace function public.clear_run_of_show(p_sheet uuid)
returns int
language plpgsql
security invoker
set search_path = public
as $$
declare
  v_count int;
begin
  -- 1. every row of the sheet, ascending id (FOR NO KEY UPDATE applies the UPDATE
  --    policy, so a caller without write access locks nothing).
  perform 1
     from public.run_of_show_rows r
    where r.sheet_id = p_sheet
    order by r.id
      for no key update;
  -- 2. their artist links, ascending id (the cascade below would take them anyway).
  perform 1
     from public.run_of_show_row_artists ra
     join public.run_of_show_rows r on r.id = ra.row_id
    where r.sheet_id = p_sheet
    order by ra.id
      for update of ra;
  -- 3. the sheet.
  perform 1 from public.run_of_show_sheets s where s.id = p_sheet for no key update;
  if not found then
    raise exception 'run_of_show_forbidden' using errcode = '42501';
  end if;
  delete from public.run_of_show_rows where sheet_id = p_sheet;
  get diagnostics v_count = row_count;
  return v_count;
end;
$$;

revoke all on function public.clear_run_of_show(uuid) from public, anon;
grant execute on function public.clear_run_of_show(uuid) to authenticated, service_role;

-- ── 2. Write predicate helper and the touch trigger INSERT check ───────────────
-- Same predicate as the Editors policies plus the RESTRICTIVE org_isolation member
-- check: the entitlement on, and admin or producer with producer_can_edit_run_of_show.
create or replace function public.can_edit_run_of_show(p_org uuid)
returns boolean
language sql
stable
security definer
set search_path = public
as $$
  select auth.uid() is not null
     and public.is_org_member(auth.uid(), p_org)
     and public.is_feature_enabled(p_org, 'run_of_show')
     and (public.has_org_role(auth.uid(), p_org, 'admin')
          or (public.has_org_role(auth.uid(), p_org, 'producer')
              and public.is_capability_enabled(p_org, 'producer_can_edit_run_of_show')));
$$;

revoke all on function public.can_edit_run_of_show(uuid) from public, anon;
grant execute on function public.can_edit_run_of_show(uuid) to authenticated, service_role;

-- Identical to 20261215132624 except the INSERT check at the top. trg_derive_org_id
-- sorts before trg_touch_sheet ('d' < 't'), so NEW.org_id is already derived here. A
-- caller with no JWT subject (service role, migrations, cron) is not checked.
create or replace function public.run_of_show_rows_touch_sheet()
returns trigger language plpgsql security definer set search_path = public as $$
declare
  v_sheet uuid;
  v_count int;
begin
  if tg_op = 'INSERT' and auth.uid() is not null
     and not public.can_edit_run_of_show(new.org_id) then
    raise exception 'run_of_show_forbidden' using errcode = '42501';
  end if;

  if tg_op = 'DELETE' then
    v_sheet := old.sheet_id;
    -- Lock order: this row (locked by PostgreSQL before this trigger), then its artist
    -- links (the cascade would otherwise take them after the sheet), then the sheet.
    perform 1 from public.run_of_show_row_artists where row_id = old.id order by id for update;
  else
    if tg_op = 'UPDATE' and new.sheet_id is distinct from old.sheet_id then
      raise exception 'a run of show row cannot move to another sheet' using errcode = '22023';
    end if;
    v_sheet := new.sheet_id;
  end if;

  perform 1 from public.run_of_show_sheets where id = v_sheet for no key update;
  if found then
    if tg_op = 'INSERT' then
      select count(*) into v_count from public.run_of_show_rows where sheet_id = v_sheet;
      if v_count >= 300 then
        raise exception 'run_of_show_row_limit'
          using errcode = '23514',
                hint = 'A run of show holds at most 300 rows.';
      end if;
    end if;
    update public.run_of_show_sheets set updated_at = now()
     where id = v_sheet and updated_at is distinct from now();
  end if;

  if tg_op = 'DELETE' then return old; end if;
  return new;
end;
$$;

-- Identical to 20261215132624 except the INSERT check at the top. trg_derive_org_id and
-- trg_run_of_show_artist_same_org both sort before trg_touch_sheet.
create or replace function public.run_of_show_row_artists_touch_sheet()
returns trigger language plpgsql security definer set search_path = public as $$
declare
  v_sheet uuid;
begin
  if tg_op = 'INSERT' and auth.uid() is not null
     and not public.can_edit_run_of_show(new.org_id) then
    raise exception 'run_of_show_forbidden' using errcode = '42501';
  end if;

  if tg_op = 'DELETE' then
    -- No lock on the parent row here: a row delete holds it and waits for this link.
    select sheet_id into v_sheet from public.run_of_show_rows where id = old.row_id;
  elsif tg_op = 'INSERT' then
    -- Parent row first (FOR KEY SHARE, the lock the FK check takes anyway), so an
    -- insert never holds the sheet while waiting for its row.
    select sheet_id into v_sheet from public.run_of_show_rows where id = new.row_id for key share;
  else
    if new.row_id is distinct from old.row_id then
      raise exception 'a run of show artist link cannot move to another row' using errcode = '22023';
    end if;
    select sheet_id into v_sheet from public.run_of_show_rows where id = new.row_id;
  end if;

  if v_sheet is not null then
    perform 1 from public.run_of_show_sheets where id = v_sheet for no key update;
    if found then
      update public.run_of_show_sheets set updated_at = now()
       where id = v_sheet and updated_at is distinct from now();
    end if;
  end if;

  if tg_op = 'DELETE' then return old; end if;
  return new;
end;
$$;

revoke all on function public.run_of_show_rows_touch_sheet() from public, anon, authenticated;
revoke all on function public.run_of_show_row_artists_touch_sheet() from public, anon, authenticated;

-- ── 3. set_run_of_show_row_artists ignores NULL ids ───────────────────────────
-- Identical to 20261215132624 except the first statement.
create or replace function public.set_run_of_show_row_artists(p_row uuid, p_artist_ids uuid[])
returns void
language plpgsql
security invoker
set search_path = public
as $$
begin
  p_artist_ids := array_remove(coalesce(p_artist_ids, '{}'::uuid[]), null);
  -- 1. the row, 2. its links, 3. the sheet (the link triggers take it).
  perform 1 from public.run_of_show_rows r where r.id = p_row for no key update;
  if not found then
    raise exception 'run_of_show_forbidden' using errcode = '42501';
  end if;
  delete from public.run_of_show_row_artists ra
   where ra.row_id = p_row
     and ra.artist_id <> all (coalesce(p_artist_ids, '{}'::uuid[]));
  insert into public.run_of_show_row_artists (row_id, artist_id)
  select p_row, x.artist_id
    from (select distinct u as artist_id from unnest(coalesce(p_artist_ids, '{}'::uuid[])) u) x
   where x.artist_id is not null
  on conflict (row_id, artist_id) do nothing;
end;
$$;

-- ── 4. set_run_of_show_row_duration ───────────────────────────────────────────
-- Items only. The row is locked first (FOR NO KEY UPDATE applies the UPDATE policy, so a
-- caller without write access finds nothing and gets 42501); the UPDATE's touch trigger
-- then takes the sheet.
create or replace function public.set_run_of_show_row_duration(p_row uuid, p_duration_seconds int)
returns void
language plpgsql
security invoker
set search_path = public
as $$
declare
  v_kind text;
begin
  select r.kind into v_kind
    from public.run_of_show_rows r
   where r.id = p_row
   for no key update;
  if v_kind is null then
    raise exception 'run_of_show_forbidden' using errcode = '42501';
  end if;
  if v_kind <> 'item' then
    raise exception 'run_of_show_duration_not_item' using errcode = '22023';
  end if;
  if p_duration_seconds is null then
    raise exception 'run_of_show_duration_required' using errcode = '22023';
  end if;
  update public.run_of_show_rows
     set duration_seconds = p_duration_seconds
   where id = p_row and kind = 'item';
end;
$$;

revoke all on function public.set_run_of_show_row_duration(uuid, int) from public, anon;
grant execute on function public.set_run_of_show_row_duration(uuid, int) to authenticated, service_role;

-- ── 5. Sheet column guards ────────────────────────────────────────────────────
-- trg_run_of_show_sheet_guard sorts after trg_derive_org_id ('d' < 'r'), so NEW.org_id
-- is derived, and before zz_sample_readonly_guard. SECURITY DEFINER so the copy source
-- lookup sees a sheet of another organization (and can refuse it).
-- created_by may still be cleared to NULL, the way anonymize_user clears creator columns
-- elsewhere; any other change raises.
create or replace function public.guard_run_of_show_sheet_columns()
returns trigger language plpgsql security definer set search_path = public as $$
begin
  if tg_op = 'INSERT' then
    new.created_by := coalesce(auth.uid(), new.created_by);
  else
    if new.show_date_id is distinct from old.show_date_id then
      raise exception 'run_of_show_sheet_date_locked'
        using errcode = '22023',
              hint = 'A run of show stays on its show date.';
    end if;
    if new.created_by is distinct from old.created_by and new.created_by is not null then
      raise exception 'run_of_show_sheet_creator_locked' using errcode = '22023';
    end if;
  end if;

  if new.copied_from_sheet_id is not null
     and (tg_op = 'INSERT' or new.copied_from_sheet_id is distinct from old.copied_from_sheet_id)
     and not exists (
       select 1 from public.run_of_show_sheets s
        where s.id = new.copied_from_sheet_id and s.org_id = new.org_id
     ) then
    raise exception 'run_of_show_copy_source_other_org' using errcode = '22023';
  end if;
  return new;
end;
$$;

revoke all on function public.guard_run_of_show_sheet_columns() from public, anon, authenticated;

drop trigger if exists trg_run_of_show_sheet_guard on public.run_of_show_sheets;
create trigger trg_run_of_show_sheet_guard
  before insert or update on public.run_of_show_sheets
  for each row execute function public.guard_run_of_show_sheet_columns();

-- ── 6. Share links leave realtime ─────────────────────────────────────────────
do $$
begin
  if exists (select 1 from pg_publication_tables
              where pubname = 'supabase_realtime' and schemaname = 'public'
                and tablename = 'run_of_show_share_links') then
    alter publication supabase_realtime drop table public.run_of_show_share_links;
  end if;
end $$;
