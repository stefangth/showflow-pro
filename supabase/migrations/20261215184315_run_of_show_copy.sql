-- Run of show: start from another date (spec docs/superpowers/specs/2026-12-15-run-of-show-design.md,
-- Phase 1 PR 4). On top of 20261215154053_run_of_show_editor.sql (live); existing
-- migrations are never edited, everything below adds.
--
--   * run_of_show_venue_key(p_venue): the normalized venue used to pick the suggestion.
--   * run_of_show_copy_sources(p_show_date): the dates an editor can copy from, with the
--     one suggestion marked. Empty for anyone who cannot edit the target.
--   * copy_run_of_show(p_show_date, p_source_sheet, p_replace): columns, rows, cells and
--     artist links in one transaction. Refuses a target with rows unless p_replace.
--
-- Both RPCs are SECURITY INVOKER, so RLS applies to every read and write. The write gate
-- is can_edit_run_of_show (20261215150153), the same predicate as the Editors policies.
-- ensure_run_of_show_sheet is not touched.

-- ── 1. Venue key ──────────────────────────────────────────────────────────────
-- Collapse first, so tabs and newlines at either end become one space that btrim removes.
-- '' for null or blank; callers never treat '' as a match.
create or replace function public.run_of_show_venue_key(p_venue text)
returns text
language sql
immutable
set search_path = public
as $$
  select lower(btrim(regexp_replace(coalesce(p_venue, ''), '\s+', ' ', 'g')));
$$;

revoke all on function public.run_of_show_venue_key(text) from public, anon;
grant execute on function public.run_of_show_venue_key(text) to authenticated, service_role;

-- ── 2. Copy sources ───────────────────────────────────────────────────────────
-- Every sheet with at least one row on another date of the same show in the same org,
-- newest first (later and cancelled dates included). suggested is true on the first row,
-- in that order, whose date is strictly earlier than the target's and whose venue key
-- equals the target's non-empty key; false everywhere else. Nothing at all unless the
-- caller can edit the target's org, so readers never see the list.
create or replace function public.run_of_show_copy_sources(p_show_date uuid)
returns table (
  sheet_id uuid,
  show_date_id uuid,
  date date,
  venue text,
  status text,
  row_count int,
  suggested boolean
)
language sql
stable
security invoker
set search_path = public
as $$
  with target as (
    select sd.id, sd.org_id, sd.show_id, sd.date,
           public.run_of_show_venue_key(sd.venue) as venue_key
      from public.show_dates sd
     where sd.id = p_show_date
       and public.can_edit_run_of_show(sd.org_id)
  ),
  candidates as (
    select s.id as sheet_id,
           sd.id as show_date_id,
           sd.date,
           sd.venue,
           sd.status::text as status,
           sd.session_1,
           (select count(*)::int from public.run_of_show_rows r where r.sheet_id = s.id) as row_count,
           (sd.date < t.date
            and t.venue_key <> ''
            and public.run_of_show_venue_key(sd.venue) = t.venue_key) as matches
      from target t
      join public.show_dates sd
        on sd.show_id = t.show_id
       and sd.org_id = t.org_id
       and sd.id <> t.id
      join public.run_of_show_sheets s on s.show_date_id = sd.id and s.org_id = t.org_id
  ),
  ordered as (
    select c.*,
           row_number() over (order by c.date desc, c.session_1 desc nulls last, c.show_date_id) as rn
      from candidates c
     where c.row_count > 0
  )
  select o.sheet_id, o.show_date_id, o.date, o.venue, o.status, o.row_count,
         coalesce(o.rn = min(o.rn) filter (where o.matches) over (), false) as suggested
    from ordered o
   order by o.rn;
$$;

revoke all on function public.run_of_show_copy_sources(uuid) from public, anon;
-- service_role can call it but always gets nothing: can_edit_run_of_show needs auth.uid().
grant execute on function public.run_of_show_copy_sources(uuid) to authenticated, service_role;

-- ── 3. Copy ───────────────────────────────────────────────────────────────────
-- Copies the source sheet's columns, rows (position, kind, title, duration, cells) and
-- artist links onto the target date's sheet, creating the sheet if needed, and records
-- copied_from_sheet_id. Artist links are kept even when the artist is not booked on the
-- target date. Returns the target sheet id.
--
-- Errors: run_of_show_forbidden (42501) when the caller cannot edit the target;
-- run_of_show_copy_source_not_found (22023) for a sheet that is not on another date of
-- the same show in the same org (or that the caller cannot read);
-- run_of_show_copy_same_sheet (22023) for the target's own sheet;
-- run_of_show_copy_source_empty (22023) for a source sheet with no rows (copying it
-- would only empty the target, which clear_run_of_show already does on purpose);
-- run_of_show_copy_target_not_empty (22023) when the target has rows and p_replace is
-- not true.
--
-- Every check runs before the first destructive write (the delete in step 5), so a
-- refused copy never empties the target. Any failure after that (the 300-row limit, a
-- constraint, a lock timeout) raises out of the function and the whole statement rolls
-- back, delete included: a copy is all or nothing.
--
-- Lock order is the documented one (20261215132624, restated in 20261215150153): the
-- target's rows (ascending id), then their artist links (ascending id), then the target
-- sheet, as clear_run_of_show does. The source's rows and links are read, never locked.
-- The source sheet row is locked once, weakly: writing copied_from_sheet_id makes its
-- FK check take FOR KEY SHARE on the source sheet (step 6). KEY SHARE conflicts only
-- with FOR UPDATE, which only the delete paths take (the show date delete trigger), and
-- with a delete of that sheet; never with the NO KEY UPDATE that every run of show write
-- takes, so two copies in opposite directions cannot deadlock on it. A copy racing a
-- delete of its source's date can deadlock (the delete can need the target sheet to
-- null its copied_from_sheet_id); PostgreSQL detects it and aborts one, as with the
-- delete-path exceptions listed in 20261215150153.
-- The exception documented in 20261215150153 applies here too: a row another
-- transaction inserts on the target between the row pre-lock and the sheet lock is not
-- covered by the pre-lock. It is still visible to step 5 (a new statement, a new
-- snapshot), so it is refused or deleted like any other target row, and once the sheet
-- lock is held no further row can be inserted (the row trigger waits on that lock).
create or replace function public.copy_run_of_show(
  p_show_date uuid, p_source_sheet uuid, p_replace boolean default false
)
returns uuid
language plpgsql
volatile
security invoker
set search_path = public
as $$
declare
  v_org uuid;
  v_show uuid;
  v_source_columns jsonb;
  v_target uuid;
  v_columns jsonb;
  v_rows jsonb;
begin
  -- 1. The target date and the write gate.
  select sd.org_id, sd.show_id into v_org, v_show
    from public.show_dates sd
   where sd.id = p_show_date;
  if v_org is null or not public.can_edit_run_of_show(v_org) then
    raise exception 'run_of_show_forbidden' using errcode = '42501';
  end if;

  -- 2. The source: a sheet on a date of the same show in the same org (RLS applies too).
  select s.columns into v_source_columns
    from public.run_of_show_sheets s
    join public.show_dates sd on sd.id = s.show_date_id
   where s.id = p_source_sheet
     and s.org_id = v_org
     and sd.org_id = v_org
     and sd.show_id = v_show;
  if v_source_columns is null then
    raise exception 'run_of_show_copy_source_not_found' using errcode = '22023';
  end if;

  -- 3. The target sheet, created with the source columns if missing (race-safe, as in
  --    ensure_run_of_show_sheet). An existing sheet is left as it is here.
  insert into public.run_of_show_sheets (org_id, show_date_id, columns)
  values (v_org, p_show_date, v_source_columns)
  on conflict (show_date_id) do nothing;
  select s.id into v_target from public.run_of_show_sheets s where s.show_date_id = p_show_date;
  if v_target is null then
    raise exception 'run_of_show_forbidden' using errcode = '42501';
  end if;
  if v_target = p_source_sheet then
    raise exception 'run_of_show_copy_same_sheet' using errcode = '22023';
  end if;

  -- 4. Locks, in the documented order: rows (ascending id), links (ascending id), sheet.
  --    FOR NO KEY UPDATE / FOR UPDATE apply the UPDATE policies, so a caller without
  --    write access locks nothing and the sheet lock below finds nothing.
  perform 1
     from public.run_of_show_rows r
    where r.sheet_id = v_target
    order by r.id
      for no key update;
  perform 1
     from public.run_of_show_row_artists ra
     join public.run_of_show_rows r on r.id = ra.row_id
    where r.sheet_id = v_target
    order by ra.id
      for update of ra;
  perform 1 from public.run_of_show_sheets s where s.id = v_target for no key update;
  if not found then
    raise exception 'run_of_show_forbidden' using errcode = '42501';
  end if;

  -- The whole source (columns, rows and each row's links) in ONE statement, so one
  -- snapshot. Under READ COMMITTED every statement takes a new snapshot, and the source
  -- is deliberately not locked (locking it could deadlock two copies running in opposite
  -- directions). Reading rows and links separately would let a concurrent reorder or
  -- insert on the source attach links to the wrong rows; one statement cannot.
  select s.columns,
         coalesce((
           select jsonb_agg(jsonb_build_object(
                    'position', r.position,
                    'kind', r.kind,
                    'title', r.title,
                    'duration_seconds', r.duration_seconds,
                    'cells', r.cells,
                    'artist_ids', (select coalesce(jsonb_agg(ra.artist_id order by ra.id), '[]'::jsonb)
                                     from public.run_of_show_row_artists ra
                                    where ra.row_id = r.id))
                  order by r.position)
             from public.run_of_show_rows r
            where r.sheet_id = s.id), '[]'::jsonb)
    into v_columns, v_rows
    from public.run_of_show_sheets s
   where s.id = p_source_sheet;
  if v_columns is null then
    -- The source went away (its date was deleted) since step 2.
    raise exception 'run_of_show_copy_source_not_found' using errcode = '22023';
  end if;
  -- An empty source would leave an empty target: refuse it before the delete below.
  if jsonb_array_length(v_rows) = 0 then
    raise exception 'run_of_show_copy_source_empty' using errcode = '22023';
  end if;

  -- 5. Never overwrite silently. This is the last check; the delete is the first
  --    destructive write.
  if exists (select 1 from public.run_of_show_rows r where r.sheet_id = v_target) then
    if not coalesce(p_replace, false) then
      raise exception 'run_of_show_copy_target_not_empty' using errcode = '22023';
    end if;
    delete from public.run_of_show_rows where sheet_id = v_target;
  end if;

  -- 6. Columns and provenance.
  update public.run_of_show_sheets
     set columns = v_columns,
         copied_from_sheet_id = p_source_sheet
   where id = v_target;

  -- 7. Rows, keeping their positions.
  insert into public.run_of_show_rows (sheet_id, position, kind, title, duration_seconds, cells)
  select v_target, x.position, x.kind, x.title, x.duration_seconds, x.cells
    from jsonb_to_recordset(v_rows)
         as x(position int, kind text, title text, duration_seconds int, cells jsonb)
   order by x.position;

  -- 8. The links, joined to the source rows on position. A separate statement, not a
  --    data-modifying CTE over the insert above: the link triggers look the new row up
  --    in run_of_show_rows, and rows inserted by the same statement are invisible to
  --    them. Every target row this statement can see is one step 7 inserted: step 5
  --    emptied the target, and the sheet lock held since step 4 makes any other insert
  --    on it wait. Source positions are unique (sheet_id, position), so each row matches
  --    exactly one source entry.
  insert into public.run_of_show_row_artists (row_id, artist_id)
  select r.id, a.artist_id::uuid
    from public.run_of_show_rows r
    join jsonb_to_recordset(v_rows) as x(position int, artist_ids jsonb) on x.position = r.position
    cross join lateral jsonb_array_elements_text(x.artist_ids) as a(artist_id)
   where r.sheet_id = v_target
  on conflict (row_id, artist_id) do nothing;

  return v_target;
end;
$$;

revoke all on function public.copy_run_of_show(uuid, uuid, boolean) from public, anon;
-- service_role can call it but is always refused: can_edit_run_of_show needs auth.uid().
grant execute on function public.copy_run_of_show(uuid, uuid, boolean) to authenticated, service_role;
