-- Run of show: leave out of timing and the date card summaries (plan
-- docs/superpowers/plans/2026-12-16-run-of-show-timing-and-date-button.md, Task 1; spec
-- docs/superpowers/specs/2026-12-16-run-of-show-phase-2-design.md, "Leave out of timing"
-- and "Date card button"). On top of 20261216014500_run_of_show_settings.sql (live);
-- existing migrations are never edited, everything below adds or redefines.
--
--   1. run_of_show_rows.timed boolean not null default true. false means the item keeps
--      its place and clock time but does not push the rows after it and is left out of
--      the total (src/lib/runOfShow/timing.ts is the one definition). Only an item can
--      be left out: run_of_show_rows_timed_kind keeps every section and note at true.
--      Existing rows, inserts, the demo seed, ensure, clear and the sample seed need
--      nothing: the column defaults to true.
--   2. set_run_of_show_row_timed(p_row, p_timed): items only, the shape of
--      set_run_of_show_row_duration (20261215150153).
--   3. set_run_of_show_row_kind (20261215132624) redefined: a row that stops being an
--      item gets timed = true, so switching it back to an item never revives a stale flag
--      (and the check constraint holds).
--   4. copy_run_of_show (20261215184315) redefined: timed is copied with the row.
--   5. run_of_show_sheet_summaries(p_show_date_ids): row count, timed total and the
--      number of items left out, per date, for the date cards.
--
-- The touch trigger (trg_touch_sheet) bumps the sheet's updated_at on a timed change like
-- on any row update, so share link ETags move with it. Lock order is unchanged
-- (20261215132624, restated in 20261215150153).

-- ── 1. Column ─────────────────────────────────────────────────────────────────
alter table public.run_of_show_rows
  add column timed boolean not null default true;

alter table public.run_of_show_rows
  add constraint run_of_show_rows_timed_kind check (timed or kind = 'item');

-- ── 2. set_run_of_show_row_timed ──────────────────────────────────────────────
-- Items only. The row is locked first (FOR NO KEY UPDATE applies the UPDATE policy, so a
-- caller without write access finds nothing and gets 42501); the UPDATE's touch trigger
-- then takes the sheet.
create or replace function public.set_run_of_show_row_timed(p_row uuid, p_timed boolean)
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
    raise exception 'run_of_show_timed_not_item' using errcode = '22023';
  end if;
  if p_timed is null then
    raise exception 'run_of_show_timed_required' using errcode = '22023';
  end if;
  update public.run_of_show_rows
     set timed = p_timed
   where id = p_row and kind = 'item';
end;
$$;

revoke all on function public.set_run_of_show_row_timed(uuid, boolean) from public, anon;
grant execute on function public.set_run_of_show_row_timed(uuid, boolean) to authenticated, service_role;

-- ── 3. set_run_of_show_row_kind ───────────────────────────────────────────────
-- Same body as 20261215132624_run_of_show_schema.sql plus the timed reset: an item keeps
-- its flag, a section or note is always timed.
create or replace function public.set_run_of_show_row_kind(
  p_row uuid, p_kind text, p_duration_seconds int
)
returns void
language plpgsql
security invoker
set search_path = public
as $$
begin
  if p_kind is null or p_kind not in ('item', 'section', 'note') then
    raise exception 'run_of_show_bad_kind' using errcode = '22023';
  end if;
  if p_kind = 'item' and p_duration_seconds is null then
    raise exception 'run_of_show_duration_required' using errcode = '22023';
  end if;
  update public.run_of_show_rows
     set kind = p_kind,
         duration_seconds = case when p_kind = 'item' then p_duration_seconds end,
         timed = case when p_kind = 'item' then timed else true end
   where id = p_row;
  if not found then
    raise exception 'run_of_show_forbidden' using errcode = '42501';
  end if;
end;
$$;

revoke all on function public.set_run_of_show_row_kind(uuid, text, int) from public, anon;
grant execute on function public.set_run_of_show_row_kind(uuid, text, int) to authenticated, service_role;

-- ── 4. Copy ───────────────────────────────────────────────────────────────────
-- Same body as 20261215184315_run_of_show_copy.sql; the only change is timed, read with
-- the source rows and written with the target rows (a missing value reads as true).
--
-- Copies the source sheet's columns, rows (position, kind, title, duration, timed, cells) and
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
                    'timed', r.timed,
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
  insert into public.run_of_show_rows (sheet_id, position, kind, title, duration_seconds, timed, cells)
  select v_target, x.position, x.kind, x.title, x.duration_seconds, coalesce(x.timed, true), x.cells
    from jsonb_to_recordset(v_rows)
         as x(position int, kind text, title text, duration_seconds int, timed boolean, cells jsonb)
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

-- ── 5. Sheet summaries ────────────────────────────────────────────────────────
-- One row per date that has a sheet the caller can read: row_count counts every row,
-- total_seconds sums the timed items, untimed_count counts the items left out. A date
-- without a sheet returns no row; a sheet with no rows returns zeros.
--
-- SECURITY INVOKER, so the sheet and row read policies and the RESTRICTIVE org_isolation
-- apply per id: admins and producers of the date's org, plus booked artists while the
-- org's run_of_show_artist_access is on. Ids of another org, or of a date the caller
-- cannot read, return no row. The explicit is_feature_enabled filter is needed because
-- the admin and producer read policies deliberately ignore the entitlement (switching
-- the module off freezes the data read-only); the date cards show nothing while it is
-- off. At most 500 ids per call (22023 run_of_show_too_many_ids); NULL ids are ignored.
create or replace function public.run_of_show_sheet_summaries(p_show_date_ids uuid[])
returns table (show_date_id uuid, row_count int, total_seconds int, untimed_count int)
language plpgsql
stable
security invoker
set search_path = public
as $$
#variable_conflict use_column
begin
  if coalesce(cardinality(p_show_date_ids), 0) > 500 then
    raise exception 'run_of_show_too_many_ids' using errcode = '22023';
  end if;
  return query
  select s.show_date_id,
         count(r.id)::int,
         coalesce(sum(r.duration_seconds) filter (where r.kind = 'item' and r.timed), 0)::int,
         (count(r.id) filter (where r.kind = 'item' and not r.timed))::int
    from public.run_of_show_sheets s
    left join public.run_of_show_rows r on r.sheet_id = s.id
   where s.show_date_id = any(p_show_date_ids)
     and public.is_feature_enabled(s.org_id, 'run_of_show')
   group by s.show_date_id;
end;
$$;

revoke all on function public.run_of_show_sheet_summaries(uuid[]) from public, anon;
grant execute on function public.run_of_show_sheet_summaries(uuid[]) to authenticated;
