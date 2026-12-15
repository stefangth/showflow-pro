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
