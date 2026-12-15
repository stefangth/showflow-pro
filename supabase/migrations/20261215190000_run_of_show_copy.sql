-- Run of show: copy the sheet of another date of the same show onto a date.
--
--   copy_run_of_show(p_target_show_date, p_source_sheet, p_replace) returns the target
--   sheet id. SECURITY INVOKER: every read and write goes through RLS, and access is
--   can_edit_run_of_show(org) (anything else raises run_of_show_forbidden, 42501).
--
-- Lock order, as for every writer: the target rows (ascending id), then their artist
-- links (ascending id), then the target sheet. The source sheet is only read and never
-- locked: its rows and links are read once, in one statement (one snapshot), into a
-- jsonb value that the inserts then use, so a concurrent edit of the source can never
-- produce a half old, half new copy and nobody waits on the source. (A single
-- data-modifying CTE statement is not possible: the link triggers look up their row and
-- cannot see rows inserted by a sibling CTE.)
--
-- The emptiness check runs after the sheet lock. Under READ COMMITTED that statement
-- takes a fresh snapshot, so a row another editor committed in the meantime is seen and
-- the call refuses with run_of_show_not_empty instead of silently replacing it.
--
-- The row limit (300) and the column limit (12) stay table checks: a source is already
-- within them. The rows touch trigger bumps the sheet version once per transaction.
--
-- Errors:
--   run_of_show_forbidden            42501  unknown date, or no right to edit
--   run_of_show_copy_source_invalid  22023  source not visible, other org, other show,
--                                           or the target date's own sheet
--   run_of_show_not_empty            22023  target has rows and p_replace is false

create or replace function public.copy_run_of_show(
  p_target_show_date uuid,
  p_source_sheet uuid,
  p_replace boolean default false
)
returns uuid
language plpgsql
security invoker
set search_path = public
as $$
declare
  v_org uuid;
  v_show uuid;
  v_source_columns jsonb;
  v_target uuid;
  v_src jsonb;
begin
  -- 1. The target date: its org and show, and the right to edit.
  select sd.org_id, sd.show_id into v_org, v_show
    from public.show_dates sd
   where sd.id = p_target_show_date;
  if v_org is null or not public.can_edit_run_of_show(v_org) then
    raise exception 'run_of_show_forbidden' using errcode = '42501';
  end if;

  -- 2. The source: a plain read, so RLS applies. Same org, same show, another date.
  select s.columns into v_source_columns
    from public.run_of_show_sheets s
    join public.show_dates sd on sd.id = s.show_date_id
   where s.id = p_source_sheet
     and sd.org_id = v_org
     and sd.show_id = v_show
     and sd.id <> p_target_show_date;
  if v_source_columns is null then
    raise exception 'run_of_show_copy_source_invalid' using errcode = '22023';
  end if;

  -- Read the source rows and links ONCE (one snapshot), renumbering positions 0..n-1 and
  -- giving every row its new id. Everything below is written from this value, so a
  -- concurrent edit of the source can never produce a half old, half new copy.
  select coalesce(jsonb_agg(jsonb_build_object(
           'new_id', gen_random_uuid(),
           'pos', x.rn - 1,
           'kind', x.kind,
           'title', x.title,
           'duration_seconds', x.duration_seconds,
           'cells', x.cells,
           'artists', (select coalesce(jsonb_agg(ra.artist_id), '[]'::jsonb)
                         from public.run_of_show_row_artists ra
                        where ra.row_id = x.id)
         ) order by x.rn), '[]'::jsonb)
    into v_src
    from (select r.id, r.kind, r.title, r.duration_seconds, r.cells,
                 row_number() over (order by r.position, r.id) as rn
            from public.run_of_show_rows r
           where r.sheet_id = p_source_sheet) x;

  -- 3. The target sheet, created with the source's columns when missing.
  insert into public.run_of_show_sheets (org_id, show_date_id, columns)
  values (v_org, p_target_show_date, v_source_columns)
  on conflict (show_date_id) do nothing;

  select s.id into v_target
    from public.run_of_show_sheets s
   where s.show_date_id = p_target_show_date;
  if v_target is null then
    raise exception 'run_of_show_forbidden' using errcode = '42501';
  end if;

  -- 4. Locks: rows, then links, then the sheet.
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

  -- 5. Refuse to overwrite unless asked; a replace removes rows (links cascade).
  if exists (select 1 from public.run_of_show_rows r where r.sheet_id = v_target) then
    if not coalesce(p_replace, false) then
      raise exception 'run_of_show_not_empty' using errcode = '22023';
    end if;
    delete from public.run_of_show_rows where sheet_id = v_target;
  end if;

  -- 6. Columns and provenance.
  update public.run_of_show_sheets s
     set columns = v_source_columns,
         copied_from_sheet_id = p_source_sheet
   where s.id = v_target;

  -- 7. Rows and links, from the one read of the source taken above (v_src).
  insert into public.run_of_show_rows (id, sheet_id, position, kind, title, duration_seconds, cells)
  select (e->>'new_id')::uuid, v_target, (e->>'pos')::int, e->>'kind', e->>'title',
         (e->>'duration_seconds')::int, e->'cells'
    from jsonb_array_elements(v_src) e
   order by (e->>'pos')::int;
  -- Links go in a second statement because the link triggers look their row up, and a
  -- row inserted by a sibling CTE of the same statement is not visible to them.
  insert into public.run_of_show_row_artists (row_id, artist_id)
  select (e->>'new_id')::uuid, a::uuid
    from jsonb_array_elements(v_src) e
    cross join lateral jsonb_array_elements_text(e->'artists') a;

  -- 8.
  return v_target;
end;
$$;

revoke all on function public.copy_run_of_show(uuid, uuid, boolean) from public, anon;
grant execute on function public.copy_run_of_show(uuid, uuid, boolean) to authenticated, service_role;
