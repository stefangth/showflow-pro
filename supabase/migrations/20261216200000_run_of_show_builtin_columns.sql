-- Run of show A1: built-in columns (plan
-- docs/superpowers/plans/2026-12-16-run-of-show-builtin-columns.md, Task 1; spec
-- docs/superpowers/specs/2026-12-16-run-of-show-phase-2-design.md, "Built-in columns").
-- On top of 20261216170000_run_of_show_timed.sql (A0); existing migrations are never
-- edited, everything below adds or redefines.
--
-- Time, Length (key duration), Title and Artists become columns a sheet can rename,
-- resize, hide and move. Department columns stay in run_of_show_sheets.columns.
--
--   1. Data fix: a department column keyed time, duration, title or artists (sheets with
--      their row cells, and run_of_show_columns settings) gets a fresh col_ key, so the
--      redefined run_of_show_columns_valid never meets old data. Expected to touch zero
--      rows; it guards a hand-written value.
--   2. Validators (immutable): run_of_show_builtin_columns_valid,
--      run_of_show_column_order_valid, run_of_show_has_visible_column, and
--      run_of_show_columns_valid redefined to refuse the four built-in keys. Plus
--      run_of_show_effective_order, the SQL twin of effectiveOrder in
--      src/lib/runOfShow/columns.ts.
--   3. run_of_show_sheets.builtin_columns ({}) and column_order ([]) with the constraints
--      run_of_show_sheets_builtin_shape, run_of_show_sheets_column_order_shape and
--      run_of_show_sheets_one_visible (at least one visible column that is not Artists;
--      Artists never counts because it is never on share links). The one check covers
--      every writer: the RPCs, copy, ensure, update_run_of_show_column and
--      set_run_of_show_columns.
--   4. update_run_of_show_builtin_column(p_sheet, p_key, p_patch): new.
--   5. move_run_of_show_column: redefined over the effective order, built-in keys too.
--   6. remove_run_of_show_column: redefined, also prunes column_order.
--   7. copy_run_of_show: redefined from A0, carries builtin_columns and column_order.
--      B1 (live notes, lane B) redefines this function for its own fields too: whichever
--      of A1 and B1 merges second rebases its migration on the other and carries both
--      lanes' fields.
--   8. ensure_run_of_show_sheet: redefined, reads the setting in either shape.
--   9. validate_run_of_show_setting: redefined, run_of_show_columns accepts the legacy
--      array or {"columns": [...], "builtin": {...}} (no width from settings).
--
-- Lock order is unchanged (20261215132624, restated in 20261215150153): rows (ascending
-- id), then the sheet. Every sheet update bumps updated_at, so share link ETags move.

-- ── 1. Data fix: reserved department keys ─────────────────────────────────────
-- Runs before run_of_show_columns_valid is redefined. sample_write lets a fix reach a
-- read-only sample org (zz_sample_readonly_guard); it is switched off again below.
do $$
declare
  v_reserved constant text[] := array['time', 'duration', 'title', 'artists'];
  r record;
  v_cols jsonb;
  v_key text;
  v_new text;
begin
  perform set_config('showflow.sample_write', 'on', true);

  for r in
    select s.id, s.columns
      from public.run_of_show_sheets s
     where jsonb_typeof(s.columns) = 'array'
       and exists (select 1 from jsonb_array_elements(s.columns) c where c->>'key' = any(v_reserved))
     order by s.id
  loop
    v_cols := r.columns;
    for v_key in
      select c->>'key' from jsonb_array_elements(r.columns) c where c->>'key' = any(v_reserved)
    loop
      loop
        select 'col_' || string_agg(substr('abcdefghijklmnopqrstuvwxyz0123456789', 1 + floor(random() * 36)::int, 1), '')
          into v_new
          from generate_series(1, 8);
        exit when not exists (select 1 from jsonb_array_elements(v_cols) c where c->>'key' = v_new);
      end loop;
      select jsonb_agg(case when t.c->>'key' = v_key
                            then jsonb_set(t.c, '{key}', to_jsonb(v_new))
                            else t.c end
                       order by t.o)
        into v_cols
        from jsonb_array_elements(v_cols) with ordinality t(c, o);
      update public.run_of_show_rows
         set cells = (cells - v_key) || jsonb_build_object(v_new, cells->v_key)
       where sheet_id = r.id
         and cells ? v_key;
    end loop;
    update public.run_of_show_sheets set columns = v_cols where id = r.id;
  end loop;

  for r in
    select a.id, a.value
      from public.app_settings a
     where a.key = 'run_of_show_columns'
       and jsonb_typeof(a.value) = 'array'
       and exists (select 1 from jsonb_array_elements(a.value) c where c->>'key' = any(v_reserved))
  loop
    v_cols := r.value;
    for v_key in
      select c->>'key' from jsonb_array_elements(r.value) c where c->>'key' = any(v_reserved)
    loop
      loop
        select 'col_' || string_agg(substr('abcdefghijklmnopqrstuvwxyz0123456789', 1 + floor(random() * 36)::int, 1), '')
          into v_new
          from generate_series(1, 8);
        exit when not exists (select 1 from jsonb_array_elements(v_cols) c where c->>'key' = v_new);
      end loop;
      select jsonb_agg(case when t.c->>'key' = v_key
                            then jsonb_set(t.c, '{key}', to_jsonb(v_new))
                            else t.c end
                       order by t.o)
        into v_cols
        from jsonb_array_elements(v_cols) with ordinality t(c, o);
    end loop;
    update public.app_settings set value = v_cols where id = r.id;
  end loop;

  perform set_config('showflow.sample_write', '', true);
end;
$$;

-- ── 2. Validators ─────────────────────────────────────────────────────────────
-- builtin_columns: an object; only the four keys; each value an object with only label
-- (a string, 1 to 100 characters after trim), width (a number, 80 to 480) and visible
-- (a boolean). A missing key or field means the default.
create or replace function public.run_of_show_builtin_columns_valid(p_builtin jsonb)
returns boolean
language plpgsql
immutable
set search_path = public
as $$
declare
  e record;
  f record;
begin
  if p_builtin is null or jsonb_typeof(p_builtin) <> 'object' then
    return false;
  end if;
  for e in select * from jsonb_each(p_builtin) loop
    if e.key not in ('time', 'duration', 'title', 'artists') or jsonb_typeof(e.value) <> 'object' then
      return false;
    end if;
    for f in select * from jsonb_each(e.value) loop
      if f.key = 'label' then
        if jsonb_typeof(f.value) <> 'string'
           or char_length(btrim(f.value #>> '{}')) not between 1 and 100 then
          return false;
        end if;
      elsif f.key = 'width' then
        if jsonb_typeof(f.value) <> 'number'
           or (f.value #>> '{}')::numeric not between 80 and 480 then
          return false;
        end if;
      elsif f.key = 'visible' then
        if jsonb_typeof(f.value) <> 'boolean' then
          return false;
        end if;
      else
        return false;
      end if;
    end loop;
  end loop;
  return true;
end;
$$;

-- column_order: an array of at most 16 distinct strings of 1 to 64 characters. Keys are
-- not checked against the sheet: unknown keys are ignored by every reader.
create or replace function public.run_of_show_column_order_valid(p_order jsonb)
returns boolean
language plpgsql
immutable
set search_path = public
as $$
begin
  if p_order is null or jsonb_typeof(p_order) <> 'array' then
    return false;
  end if;
  if jsonb_array_length(p_order) > 16 then
    return false;
  end if;
  if exists (
    select 1 from jsonb_array_elements(p_order) e
     where jsonb_typeof(e) <> 'string' or char_length(e #>> '{}') not between 1 and 64
  ) then
    return false;
  end if;
  return (select count(*) from jsonb_array_elements(p_order))
       = (select count(distinct e) from jsonb_array_elements(p_order) e);
end;
$$;

-- At least one visible column that is not Artists: Time, Length or Title (visible unless
-- the entry says visible false) or a department column with visible true. Tolerates bad
-- shapes (the shape checks refuse those); mirrors canHide in src/lib/runOfShow/columns.ts.
create or replace function public.run_of_show_has_visible_column(p_columns jsonb, p_builtin jsonb)
returns boolean
language sql
immutable
set search_path = public
as $$
  select exists (
           select 1
             from unnest(array['time', 'duration', 'title']) k
            where (case when jsonb_typeof(p_builtin) = 'object'
                        then p_builtin->k->'visible' end) is distinct from 'false'::jsonb)
      or exists (
           select 1
             from jsonb_array_elements(case when jsonb_typeof(p_columns) = 'array'
                                            then p_columns else '[]'::jsonb end) c
            where c->'visible' = 'true'::jsonb);
$$;

-- Same body as 20261215132624_run_of_show_schema.sql plus: no department key may be one
-- of the four built-in keys.
create or replace function public.run_of_show_columns_valid(p_columns jsonb)
returns boolean
language sql
immutable
set search_path = public
as $$
  select case
    when jsonb_typeof(p_columns) <> 'array' then false
    else not exists (
      select 1
        from jsonb_array_elements(p_columns) c
       where jsonb_typeof(c) <> 'object'
          or jsonb_typeof(c->'key') is distinct from 'string'
          or char_length(c->>'key') not between 1 and 64
          or c->>'key' in ('time', 'duration', 'title', 'artists')
          or jsonb_typeof(c->'label') is distinct from 'string'
          or char_length(c->>'label') > 100
          or jsonb_typeof(c->'width') is distinct from 'number'
          or jsonb_typeof(c->'visible') is distinct from 'boolean'
    )
    and (select count(*) from jsonb_array_elements(p_columns))
      = (select count(distinct c->>'key') from jsonb_array_elements(p_columns) c)
  end;
$$;

-- Every column key in display order, the SQL twin of effectiveOrder in
-- src/lib/runOfShow/columns.ts (pinned by the same cases): stored keys first (unknown
-- keys dropped, duplicates kept once); a missing built-in goes in front of the first
-- placed key that follows it in the default order (time, duration, title, artists, then
-- the department keys in array order), or at the end when none does; missing department
-- keys are appended in array order. Empty or bad input gives the default order.
create or replace function public.run_of_show_effective_order(p_column_order jsonb, p_department_keys text[])
returns text[]
language plpgsql
immutable
set search_path = public
as $$
declare
  v_builtin constant text[] := array['time', 'duration', 'title', 'artists'];
  v_departments text[] := coalesce(p_department_keys, '{}'::text[]);
  v_default text[];
  v_out text[] := '{}'::text[];
  v_key text;
  v_pos int;
begin
  v_default := v_builtin || v_departments;

  if jsonb_typeof(p_column_order) = 'array' then
    for v_key in
      select t.e #>> '{}'
        from jsonb_array_elements(p_column_order) with ordinality t(e, o)
       where jsonb_typeof(t.e) = 'string'
       order by t.o
    loop
      if v_key = any(v_default) and not v_key = any(v_out) then
        v_out := v_out || v_key;
      end if;
    end loop;
  end if;

  for i in 1 .. cardinality(v_builtin) loop
    v_key := v_builtin[i];
    continue when v_key = any(v_out);
    v_pos := null;
    for j in i + 1 .. cardinality(v_default) loop
      v_pos := array_position(v_out, v_default[j]);
      exit when v_pos is not null;
    end loop;
    if v_pos is null then
      v_out := v_out || v_key;
    else
      v_out := v_out[1:v_pos - 1] || v_key || v_out[v_pos:];
    end if;
  end loop;

  foreach v_key in array v_departments loop
    if not v_key = any(v_out) then
      v_out := v_out || v_key;
    end if;
  end loop;
  return v_out;
end;
$$;

-- ── 3. Columns and constraints ────────────────────────────────────────────────
-- Existing sheets get {} and [], which pass all three checks (Title is visible).
alter table public.run_of_show_sheets
  add column builtin_columns jsonb not null default '{}'::jsonb,
  add column column_order jsonb not null default '[]'::jsonb;

alter table public.run_of_show_sheets
  add constraint run_of_show_sheets_builtin_shape
    check (public.run_of_show_builtin_columns_valid(builtin_columns)),
  add constraint run_of_show_sheets_column_order_shape
    check (public.run_of_show_column_order_valid(column_order)),
  add constraint run_of_show_sheets_one_visible
    check (public.run_of_show_has_visible_column(columns, builtin_columns));

-- ── 4. update_run_of_show_builtin_column ──────────────────────────────────────
-- Patch one built-in column (label, width, visible) under the sheet lock, like
-- update_run_of_show_column. Other patch fields are ignored. A field sent as JSON null,
-- or a label that is empty after trim, is removed from the entry ("Reset to default
-- name" sends {"label": null}); a typed label is stored trimmed. An entry left empty is
-- removed from the map. Shape and one-visible violations surface as the 23514
-- constraint errors run_of_show_sheets_builtin_shape and run_of_show_sheets_one_visible.
create or replace function public.update_run_of_show_builtin_column(p_sheet uuid, p_key text, p_patch jsonb)
returns void
language plpgsql
security invoker
set search_path = public
as $$
declare
  v_builtin jsonb;
  v_entry jsonb;
  f record;
begin
  -- FOR NO KEY UPDATE applies the sheet UPDATE policy: a caller without write access
  -- finds no sheet and gets 42501.
  select s.builtin_columns into v_builtin
    from public.run_of_show_sheets s
   where s.id = p_sheet
   for no key update;
  if v_builtin is null then
    raise exception 'run_of_show_forbidden' using errcode = '42501';
  end if;
  if p_key is null or p_key not in ('time', 'duration', 'title', 'artists') then
    raise exception 'run_of_show_unknown_column' using errcode = '22023';
  end if;
  if p_patch is not null and jsonb_typeof(p_patch) <> 'object' then
    raise exception 'run_of_show_bad_columns' using errcode = '22023';
  end if;

  v_entry := coalesce(v_builtin->p_key, '{}'::jsonb);
  for f in
    select e.key, e.value
      from jsonb_each(coalesce(p_patch, '{}'::jsonb)) e
     where e.key in ('label', 'width', 'visible')
  loop
    if f.value = 'null'::jsonb
       or (f.key = 'label' and jsonb_typeof(f.value) = 'string' and btrim(f.value #>> '{}') = '') then
      v_entry := v_entry - f.key;
    elsif f.key = 'label' and jsonb_typeof(f.value) = 'string' then
      v_entry := v_entry || jsonb_build_object('label', btrim(f.value #>> '{}'));
    else
      v_entry := v_entry || jsonb_build_object(f.key, f.value);
    end if;
  end loop;

  update public.run_of_show_sheets s
     set builtin_columns = case when v_entry = '{}'::jsonb
                                then v_builtin - p_key
                                else v_builtin || jsonb_build_object(p_key, v_entry) end
   where s.id = p_sheet;
end;
$$;

revoke all on function public.update_run_of_show_builtin_column(uuid, text, jsonb) from public, anon;
grant execute on function public.update_run_of_show_builtin_column(uuid, text, jsonb) to authenticated, service_role;

-- ── 5. move_run_of_show_column ────────────────────────────────────────────────
-- Redefined from 20261215154053_run_of_show_editor.sql, same signature. Works on the
-- effective order (built-in and department keys) and swaps p_key with its nearest
-- neighbour that is visible on the sheet (a built-in is visible unless its entry says
-- visible false; Artists counts only while the org has booking_flow, the only time the
-- editor shows it, so a move never swaps with a column nobody can see). No-op at either
-- end. Writes the full effective order to column_order; the columns array is left alone.
create or replace function public.move_run_of_show_column(p_sheet uuid, p_key text, p_dir int)
returns void
language plpgsql
security invoker
set search_path = public
as $$
declare
  v_columns jsonb;
  v_builtin jsonb;
  v_stored jsonb;
  v_order text[];
  v_len int;
  v_from int;
  v_to int;
  v_tmp text;
  v_org uuid;
begin
  select s.columns, s.builtin_columns, s.column_order, s.org_id
    into v_columns, v_builtin, v_stored, v_org
    from public.run_of_show_sheets s
   where s.id = p_sheet
   for no key update;
  if v_columns is null then
    raise exception 'run_of_show_forbidden' using errcode = '42501';
  end if;

  v_order := public.run_of_show_effective_order(
    v_stored,
    (select coalesce(array_agg(t.c->>'key' order by t.o), '{}'::text[])
       from jsonb_array_elements(v_columns) with ordinality t(c, o)));
  v_from := array_position(v_order, p_key);
  if p_key is null or v_from is null then
    raise exception 'run_of_show_unknown_column' using errcode = '22023';
  end if;
  if p_dir is null or p_dir not in (-1, 1) then
    raise exception 'run_of_show_bad_columns' using errcode = '22023';
  end if;

  v_len := cardinality(v_order);
  v_to := v_from + p_dir;
  while v_to between 1 and v_len
        and not (case
                   when v_order[v_to] in ('time', 'duration', 'title', 'artists')
                     then (v_builtin->v_order[v_to]->'visible') is distinct from 'false'::jsonb
                   else exists (select 1 from jsonb_array_elements(v_columns) c
                                 where c->>'key' = v_order[v_to]
                                   and c->'visible' = 'true'::jsonb)
                 end
                 and (v_order[v_to] <> 'artists'
                      or public.is_feature_enabled(v_org, 'booking_flow'))) loop
    v_to := v_to + p_dir;
  end loop;
  if v_to < 1 or v_to > v_len then
    return;
  end if;

  v_tmp := v_order[v_from];
  v_order[v_from] := v_order[v_to];
  v_order[v_to] := v_tmp;
  update public.run_of_show_sheets s
     set column_order = to_jsonb(v_order)
   where s.id = p_sheet;
end;
$$;

revoke all on function public.move_run_of_show_column(uuid, text, int) from public, anon;
grant execute on function public.move_run_of_show_column(uuid, text, int) to authenticated, service_role;

-- ── 6. remove_run_of_show_column ──────────────────────────────────────────────
-- Same body as 20261215154053_run_of_show_editor.sql; the sheet update also drops p_key
-- from column_order. Built-in keys are never in columns, so they stay unremovable
-- (run_of_show_unknown_column). Lock order unchanged: rows (ascending id), then sheet.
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
           '[]'::jsonb),
         column_order = coalesce(
           (select jsonb_agg(t.e order by t.o)
              from jsonb_array_elements(s.column_order) with ordinality t(e, o)
             where t.e is distinct from to_jsonb(p_key)),
           '[]'::jsonb)
   where s.id = p_sheet;
  update public.run_of_show_rows r
     set cells = r.cells - p_key
   where r.sheet_id = p_sheet
     and r.cells ? p_key;
end;
$$;

revoke all on function public.remove_run_of_show_column(uuid, text) from public, anon;
grant execute on function public.remove_run_of_show_column(uuid, text) to authenticated, service_role;

-- ── 7. Copy ───────────────────────────────────────────────────────────────────
-- Same body as 20261216170000_run_of_show_timed.sql (A0); the only change: the one
-- source statement also reads builtin_columns and column_order, and step 6 writes them
-- with columns. B1 redefines this function for its own fields as well: whichever of A1
-- and B1 merges second rebases on the other and carries both lanes' fields.
--
-- Copies the source sheet's columns (department and built-in, with their order), rows
-- (position, kind, title, duration, timed, cells) and artist links onto the target
-- date's sheet, creating the sheet if needed, and records copied_from_sheet_id. Errors,
-- the all-or-nothing rule and the lock order are documented in A0 and unchanged.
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
    into v_columns, v_builtin, v_order, v_rows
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

  -- 6. Columns (department and built-in), their order, and provenance. One update, so
  --    the one-visible check sees the source's own consistent pair.
  update public.run_of_show_sheets
     set columns = v_columns,
         builtin_columns = v_builtin,
         column_order = v_order,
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


-- ── 8. ensure_run_of_show_sheet ───────────────────────────────────────────────
-- Redefined from 20261216014500_run_of_show_settings.sql. run_of_show_columns is read in
-- either shape: the legacy array of department columns, or
-- {"columns": [...], "builtin": {...}}. The department columns are used when they are a
-- valid array of at most 12 (else the localized defaults, as before). builtin_columns
-- starts from "builtin" when it passes run_of_show_builtin_columns_valid and, with the
-- columns the sheet gets, run_of_show_has_visible_column; otherwise {}. column_order
-- always starts [] (the default order).
create or replace function public.ensure_run_of_show_sheet(p_show_date uuid, p_lang text default 'en')
returns uuid
language plpgsql
security invoker
set search_path = public
as $$
declare
  v_org uuid;
  v_setting jsonb;
  v_setting_columns jsonb;
  v_setting_builtin jsonb;
  v_columns jsonb;
  v_builtin jsonb := '{}'::jsonb;
  v_sheet uuid;
begin
  select sd.org_id into v_org from public.show_dates sd where sd.id = p_show_date;
  if v_org is null or not public.can_edit_run_of_show(v_org) then
    raise exception 'run_of_show_forbidden' using errcode = '42501';
  end if;

  v_setting := public.get_org_setting(v_org, 'run_of_show_columns');
  if jsonb_typeof(v_setting) = 'array' then
    v_setting_columns := v_setting;
  elsif jsonb_typeof(v_setting) = 'object' then
    v_setting_columns := v_setting->'columns';
    v_setting_builtin := v_setting->'builtin';
  end if;

  if jsonb_typeof(v_setting_columns) = 'array' then
    if jsonb_array_length(v_setting_columns) <= 12
       and public.run_of_show_columns_valid(v_setting_columns) then
      v_columns := v_setting_columns;
    end if;
  end if;

  if v_columns is null then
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
  end if;

  if v_setting_builtin is not null
     and public.run_of_show_builtin_columns_valid(v_setting_builtin) then
    if public.run_of_show_has_visible_column(v_columns, v_setting_builtin) then
      v_builtin := v_setting_builtin;
    end if;
  end if;

  insert into public.run_of_show_sheets (org_id, show_date_id, columns, builtin_columns)
  values (v_org, p_show_date, v_columns, v_builtin)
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

-- ── 9. Value guard ────────────────────────────────────────────────────────────
-- Redefined from 20261216014500_run_of_show_settings.sql; only the run_of_show_columns
-- branch changes. It accepts:
--   * the legacy array of department columns (0 to 12, valid, labels not blank);
--   * an object with only the keys "columns" (the same array rules) and "builtin"
--     (passes run_of_show_builtin_columns_valid and has no width: the settings card
--     sets names and shown or hidden only), whose pair passes
--     run_of_show_has_visible_column (a missing "columns" means the default columns,
--     which are visible). The 12 limit counts department columns only.
create or replace function public.validate_run_of_show_setting()
returns trigger
language plpgsql
set search_path = public
as $$
declare
  v jsonb := new.value;
  v_ok boolean;
  v_cols jsonb;
  v_builtin jsonb := '{}'::jsonb;
begin
  if new.key not in ('run_of_show_columns', 'run_of_show_defaults',
                     'run_of_show_share_links', 'run_of_show_artist_access') then
    return new;
  end if;
  if v is null or v = 'null'::jsonb then
    return new;
  end if;

  if new.key = 'run_of_show_columns' then
    if jsonb_typeof(v) = 'array' then
      v_cols := v;
      v_ok := true;
    elsif jsonb_typeof(v) = 'object' then
      v_ok := not exists (
        select 1 from jsonb_object_keys(v) k where k not in ('columns', 'builtin')
      );
      v_cols := v->'columns';
      if v_ok and v ? 'builtin' then
        v_builtin := v->'builtin';
        v_ok := public.run_of_show_builtin_columns_valid(v_builtin);
        if v_ok then
          v_ok := not exists (
            select 1 from jsonb_each(v_builtin) e where e.value ? 'width'
          );
        end if;
      end if;
    else
      v_ok := false;
    end if;

    if v_ok and v_cols is not null then
      v_ok := jsonb_typeof(v_cols) = 'array';
      if v_ok then
        v_ok := jsonb_array_length(v_cols) <= 12 and public.run_of_show_columns_valid(v_cols);
      end if;
      if v_ok then
        v_ok := not exists (
          select 1 from jsonb_array_elements(v_cols) c where btrim(c->>'label') = ''
        );
      end if;
      if v_ok then
        v_ok := public.run_of_show_has_visible_column(v_cols, v_builtin);
      end if;
    end if;
  elsif new.key = 'run_of_show_defaults' then
    v_ok := jsonb_typeof(v) = 'object';
    if v_ok then
      v_ok := not exists (
        select 1 from jsonb_object_keys(v) k where k not in ('item_seconds', 'share_expiry')
      );
    end if;
    if v_ok and v ? 'item_seconds' then
      v_ok := jsonb_typeof(v->'item_seconds') = 'number';
      if v_ok then
        v_ok := (v->>'item_seconds')::numeric = trunc((v->>'item_seconds')::numeric)
            and (v->>'item_seconds')::numeric between 0 and 86400;
      end if;
    end if;
    if v_ok and v ? 'share_expiry' then
      v_ok := jsonb_typeof(v->'share_expiry') = 'string'
          and v->>'share_expiry' in ('day_after', 'week_after', 'show_day');
    end if;
  else
    -- run_of_show_share_links, run_of_show_artist_access
    v_ok := jsonb_typeof(v) = 'boolean';
  end if;

  if not coalesce(v_ok, false) then
    raise exception 'run_of_show_setting_invalid'
      using errcode = '22023',
            detail = format('app_settings key %s has an invalid value', new.key);
  end if;
  return new;
end;
$$;

revoke all on function public.validate_run_of_show_setting() from public, anon, authenticated;
