-- Run of show: no clear or replace while a show is live.
--
-- The walkthrough of 2026-12-17 found that "Clear all rows", "Start from an earlier date"
-- (replace) and "Start from a template" (replace) all deleted the rows of a sheet that was
-- live, leaving the caller and the follow views on a row that no longer existed. Restore
-- already refuses while live (run_of_show_live). These three now refuse the same way, with
-- their own message, run_of_show_clear_while_live, after every lock is held and before the
-- checkpoint, so a refused call writes nothing.
--
-- Each function below is verbatim from its newest definition plus the guard:
--   clear_run_of_show               20261216230000_run_of_show_history.sql
--   copy_run_of_show                20261217010000_run_of_show_live.sql
--   copy_run_of_show_from_template  20261217000000_run_of_show_templates_segments.sql
-- create or replace keeps every grant, so none is repeated here.

-- clear_run_of_show: SECURITY INVOKER as before, so it goes through run_of_show_checkpoint.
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
  -- 3. the sheet. It is locked after the rows and links on purpose, to keep the
  --    documented lock order (rows, then links, then sheet) that every other writer uses.
  perform 1 from public.run_of_show_sheets s where s.id = p_sheet for no key update;
  if not found then
    raise exception 'run_of_show_forbidden' using errcode = '42501';
  end if;
  -- Live guard: a sheet that is live or paused keeps its rows. Checked after the locks
  -- and before the checkpoint, so a refused call writes nothing.
  if public.run_of_show_is_live(p_sheet) then
    raise exception 'run_of_show_clear_while_live' using errcode = 'P0001';
  end if;
  -- Version history: a checkpoint of the rows about to go (none for an empty sheet).
  if exists (select 1 from public.run_of_show_rows r where r.sheet_id = p_sheet) then
    perform public.run_of_show_checkpoint(p_sheet, 'before_clear');
  end if;
  delete from public.run_of_show_rows where sheet_id = p_sheet;
  get diagnostics v_count = row_count;
  return v_count;
end;
$$;

revoke all on function public.clear_run_of_show(uuid) from public, anon;
grant execute on function public.clear_run_of_show(uuid) to authenticated, service_role;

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
  v_builtin jsonb;
  v_order jsonb;
  v_rows jsonb;
  v_live_notes text;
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
         s.builtin_columns,
         s.column_order,
         s.live_notes_column,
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
    into v_columns, v_builtin, v_order, v_live_notes, v_rows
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

  -- Live guard: a sheet that is live or paused keeps its rows. Checked after the locks
  -- and before the checkpoint, so a refused call writes nothing.
  if public.run_of_show_is_live(v_target) then
    raise exception 'run_of_show_clear_while_live' using errcode = 'P0001';
  end if;

  -- Version history: a checkpoint of the target before its first write (the delete or
  -- the column update below), skipped when the target has no rows (as clear does). Every
  -- lock is held and every check but the overwrite check has passed; a refused overwrite
  -- rolls the checkpoint back with it.
  if exists (select 1 from public.run_of_show_rows r where r.sheet_id = v_target) then
    perform public.run_of_show_checkpoint(v_target, 'before_copy', p_source_sheet);
  end if;

  -- 5. Never overwrite silently. This is the last check; the delete is the first
  --    destructive write.
  if exists (select 1 from public.run_of_show_rows r where r.sheet_id = v_target) then
    if not coalesce(p_replace, false) then
      raise exception 'run_of_show_copy_target_not_empty' using errcode = '22023';
    end if;
    delete from public.run_of_show_rows where sheet_id = v_target;
  end if;

  -- 6. Columns (department and built-in), their order, the live notes column and
  --    provenance. One update, so the one-visible check sees the source's own
  --    consistent pair.
  update public.run_of_show_sheets
     set columns = v_columns,
         builtin_columns = v_builtin,
         column_order = v_order,
         live_notes_column = case
           when exists (select 1 from jsonb_array_elements(v_columns) c where c->>'key' = v_live_notes)
             then v_live_notes
         end,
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

create or replace function public.copy_run_of_show_from_template(
  p_show_date uuid, p_template uuid, p_replace boolean default false
)
returns uuid
language plpgsql
volatile
security invoker
set search_path = public
as $$
declare
  v_org uuid;
  v_target uuid;
  v_columns jsonb;
  v_builtin jsonb;
  v_order jsonb;
  v_rows jsonb;
begin
  -- 1. The target date and the write gate.
  select sd.org_id into v_org from public.show_dates sd where sd.id = p_show_date;
  if v_org is null or not public.can_edit_run_of_show(v_org) then
    raise exception 'run_of_show_forbidden' using errcode = '42501';
  end if;

  -- 2. The template, from the same org. One statement, so one consistent read.
  select t.columns, t.builtin_columns, t.column_order, t.rows
    into v_columns, v_builtin, v_order, v_rows
    from public.run_of_show_templates t
   where t.id = p_template and t.org_id = v_org;
  if v_rows is null then
    raise exception 'run_of_show_template_not_found' using errcode = 'P0002';
  end if;

  -- 3. The target sheet, created with the template's columns if missing.
  insert into public.run_of_show_sheets (org_id, show_date_id, columns)
  values (v_org, p_show_date, v_columns)
  on conflict (show_date_id) do nothing;
  select s.id into v_target from public.run_of_show_sheets s where s.show_date_id = p_show_date;
  if v_target is null then
    raise exception 'run_of_show_forbidden' using errcode = '42501';
  end if;

  -- 4. Locks in the documented order: rows (ascending id), links (ascending id), sheet.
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

  -- Live guard: a sheet that is live or paused keeps its rows. Checked after the locks
  -- and before the checkpoint, so a refused call writes nothing.
  if public.run_of_show_is_live(v_target) then
    raise exception 'run_of_show_clear_while_live' using errcode = 'P0001';
  end if;

  -- Version history: a checkpoint of the target before its first write, skipped when the
  -- target has no rows. A refused overwrite below rolls it back with everything else.
  if exists (select 1 from public.run_of_show_rows r where r.sheet_id = v_target) then
    perform public.run_of_show_checkpoint(v_target, 'before_template', p_template);
  end if;

  -- 5. Never overwrite silently.
  if exists (select 1 from public.run_of_show_rows r where r.sheet_id = v_target) then
    if not coalesce(p_replace, false) then
      raise exception 'run_of_show_copy_target_not_empty' using errcode = '22023';
    end if;
    delete from public.run_of_show_rows where sheet_id = v_target;
  end if;

  -- 6. Columns, their order and provenance in one update (the provenance trigger clears
  --    copied_from_sheet_id).
  update public.run_of_show_sheets
     set columns = v_columns,
         builtin_columns = v_builtin,
         column_order = v_order,
         copied_from_template_id = p_template
   where id = v_target;

  -- 7. Rows. Never artist links.
  insert into public.run_of_show_rows (sheet_id, position, kind, title, duration_seconds, timed, cells)
  select v_target, x.position, x.kind, coalesce(x.title, ''), x.duration_seconds,
         coalesce(x.timed, true), coalesce(x.cells, '{}'::jsonb)
    from jsonb_to_recordset(v_rows)
         as x(position int, kind text, title text, duration_seconds int, timed boolean, cells jsonb)
   order by x.position;

  return v_target;
end;
$$;
