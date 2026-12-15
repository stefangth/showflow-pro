-- Run of show editor support, on top of 20261215150153_run_of_show_review_fixes.sql (live).
-- Existing migrations are never edited; everything below redefines or adds.
--
--   * ensure_run_of_show_sheet(p_show_date, p_lang): the one way the app creates a sheet.
--     Idempotent (ON CONFLICT on show_date_id) and race-safe, with localized default
--     column labels. It adds no new write path: it refuses (42501) whoever the sheet
--     INSERT policy would refuse, and it checks before inserting so an existing sheet is
--     never handed to a caller who cannot edit.
--   * set_run_of_show_row_artists: plan 1 carry-over, the two redundant coalesce calls
--     after the NULL clean-up are plain p_artist_ids.
--   * clear_run_of_show: body unchanged, comment on the lock order added.
--   * add_run_of_show_column, move_run_of_show_column, remove_run_of_show_column: one
--     column per call, under the sheet lock, so the editor never sends a whole column
--     list. A list built from stale client state would drop (and strip the text of) a
--     column another editor added in the meantime; these only ever touch their own key.

-- ── 1. ensure_run_of_show_sheet ───────────────────────────────────────────────
create or replace function public.ensure_run_of_show_sheet(p_show_date uuid, p_lang text default 'en')
returns uuid
language plpgsql
security invoker
set search_path = public
as $$
declare
  v_org uuid;
  v_columns jsonb;
  v_sheet uuid;
begin
  select sd.org_id into v_org from public.show_dates sd where sd.id = p_show_date;
  if v_org is null or not public.can_edit_run_of_show(v_org) then
    raise exception 'run_of_show_forbidden' using errcode = '42501';
  end if;

  if p_lang = 'de' then
    v_columns := '[
      {"key":"audio","label":"Ton","width":160,"visible":true},
      {"key":"light","label":"Licht","width":160,"visible":true},
      {"key":"video","label":"Video","width":160,"visible":true},
      {"key":"notes","label":"Notizen","width":160,"visible":true}
    ]'::jsonb;
  else
    v_columns := '[
      {"key":"audio","label":"Audio","width":160,"visible":true},
      {"key":"light","label":"Light","width":160,"visible":true},
      {"key":"video","label":"Video","width":160,"visible":true},
      {"key":"notes","label":"Notes","width":160,"visible":true}
    ]'::jsonb;
  end if;

  insert into public.run_of_show_sheets (org_id, show_date_id, columns)
  values (v_org, p_show_date, v_columns)
  on conflict (show_date_id) do nothing;

  select s.id into v_sheet from public.run_of_show_sheets s where s.show_date_id = p_show_date;
  if v_sheet is null then
    raise exception 'run_of_show_forbidden' using errcode = '42501';
  end if;
  return v_sheet;
end;
$$;

revoke all on function public.ensure_run_of_show_sheet(uuid, text) from public, anon;
grant execute on function public.ensure_run_of_show_sheet(uuid, text) to authenticated, service_role;

-- ── 2. set_run_of_show_row_artists: drop the redundant coalesces ──────────────
-- Identical to 20261215150153 except the delete and insert no longer coalesce
-- p_artist_ids, which the first statement has already made non-null and NULL-free.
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
     and ra.artist_id <> all (p_artist_ids);
  insert into public.run_of_show_row_artists (row_id, artist_id)
  select p_row, x.artist_id
    from (select distinct u as artist_id from unnest(p_artist_ids) u) x
   where x.artist_id is not null
  on conflict (row_id, artist_id) do nothing;
end;
$$;

-- ── 3. clear_run_of_show: lock-order comment ──────────────────────────────────
-- Identical to 20261215150153 apart from the comment above step 3.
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
  delete from public.run_of_show_rows where sheet_id = p_sheet;
  get diagnostics v_count = row_count;
  return v_count;
end;
$$;

revoke all on function public.clear_run_of_show(uuid) from public, anon;
grant execute on function public.clear_run_of_show(uuid) to authenticated, service_role;

-- ── 4. Single-column edits ────────────────────────────────────────────────────
-- Same pattern as update_run_of_show_column (20261215132624): SECURITY INVOKER, the
-- sheet locked FOR NO KEY UPDATE (which applies the sheet UPDATE policy, so a caller
-- without write access sees no sheet and gets 42501), then the key checked against the
-- locked column list. remove_run_of_show_column also rewrites row cells, so it keeps
-- the documented lock order: rows (ascending id), then the sheet. It touches no links.

-- Append one visible column with a server-generated key ('col_' + 8 lowercase
-- alphanumerics, unique within the sheet). The 12-column limit is the table's
-- run_of_show_sheets_columns_limit check (23514). Returns the new key.
create or replace function public.add_run_of_show_column(p_sheet uuid, p_label text)
returns text
language plpgsql
security invoker
set search_path = public
as $$
declare
  v_columns jsonb;
  v_label text := btrim(coalesce(p_label, ''));
  v_key text;
begin
  select s.columns into v_columns
    from public.run_of_show_sheets s
   where s.id = p_sheet
   for no key update;
  if v_columns is null then
    raise exception 'run_of_show_forbidden' using errcode = '42501';
  end if;
  if char_length(v_label) not between 1 and 100 then
    raise exception 'run_of_show_bad_columns' using errcode = '22023';
  end if;
  loop
    select 'col_' || string_agg(substr('abcdefghijklmnopqrstuvwxyz0123456789', 1 + floor(random() * 36)::int, 1), '')
      into v_key
      from generate_series(1, 8);
    exit when not exists (select 1 from jsonb_array_elements(v_columns) c where c->>'key' = v_key);
  end loop;
  update public.run_of_show_sheets s
     set columns = v_columns || jsonb_build_array(
           jsonb_build_object('key', v_key, 'label', v_label, 'width', 160, 'visible', true))
   where s.id = p_sheet;
  return v_key;
end;
$$;

-- Swap one column with its nearest visible neighbour to the left (-1) or right (1), so a
-- hidden column never makes a move look like a no-op. At either end it does nothing.
create or replace function public.move_run_of_show_column(p_sheet uuid, p_key text, p_dir int)
returns void
language plpgsql
security invoker
set search_path = public
as $$
declare
  v_columns jsonb;
  v_len int;
  v_from int;
  v_to int;
begin
  select s.columns into v_columns
    from public.run_of_show_sheets s
   where s.id = p_sheet
   for no key update;
  if v_columns is null then
    raise exception 'run_of_show_forbidden' using errcode = '42501';
  end if;
  select (t.o - 1)::int into v_from
    from jsonb_array_elements(v_columns) with ordinality t(c, o)
   where t.c->>'key' = p_key;
  if p_key is null or v_from is null then
    raise exception 'run_of_show_unknown_column' using errcode = '22023';
  end if;
  if p_dir is null or p_dir not in (-1, 1) then
    raise exception 'run_of_show_bad_columns' using errcode = '22023';
  end if;
  v_len := jsonb_array_length(v_columns);
  v_to := v_from + p_dir;
  while v_to >= 0 and v_to < v_len
        and not coalesce((v_columns->v_to->>'visible')::boolean, false) loop
    v_to := v_to + p_dir;
  end loop;
  if v_to < 0 or v_to >= v_len then
    return;
  end if;
  update public.run_of_show_sheets s
     set columns = jsonb_set(
           jsonb_set(v_columns, array[v_from::text], v_columns->v_to),
           array[v_to::text], v_columns->v_from)
   where s.id = p_sheet;
end;
$$;

-- Remove exactly one column and strip only its key from every row's cells. Destructive
-- by design (hide is the safe option); every other column and cell key is left alone.
create or replace function public.remove_run_of_show_column(p_sheet uuid, p_key text)
returns void
language plpgsql
security invoker
set search_path = public
as $$
declare
  v_columns jsonb;
begin
  -- 1. every row of the sheet, ascending id.
  perform 1
     from public.run_of_show_rows r
    where r.sheet_id = p_sheet
    order by r.id
      for no key update;
  -- 2. the sheet.
  select s.columns into v_columns
    from public.run_of_show_sheets s
   where s.id = p_sheet
   for no key update;
  if v_columns is null then
    raise exception 'run_of_show_forbidden' using errcode = '42501';
  end if;
  if p_key is null
     or not exists (select 1 from jsonb_array_elements(v_columns) c where c->>'key' = p_key) then
    raise exception 'run_of_show_unknown_column' using errcode = '22023';
  end if;
  update public.run_of_show_sheets s
     set columns = coalesce(
           (select jsonb_agg(t.c order by t.o)
              from jsonb_array_elements(v_columns) with ordinality t(c, o)
             where t.c->>'key' <> p_key),
           '[]'::jsonb)
   where s.id = p_sheet;
  update public.run_of_show_rows r
     set cells = r.cells - p_key
   where r.sheet_id = p_sheet
     and r.cells ? p_key;
end;
$$;

revoke all on function public.add_run_of_show_column(uuid, text) from public, anon;
revoke all on function public.move_run_of_show_column(uuid, text, int) from public, anon;
revoke all on function public.remove_run_of_show_column(uuid, text) from public, anon;
grant execute on function public.add_run_of_show_column(uuid, text) to authenticated, service_role;
grant execute on function public.move_run_of_show_column(uuid, text, int) to authenticated, service_role;
grant execute on function public.remove_run_of_show_column(uuid, text) to authenticated, service_role;
