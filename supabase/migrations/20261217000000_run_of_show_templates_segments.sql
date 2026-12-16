-- Run of show templates and segments (C2; spec docs/superpowers/specs/2026-12-16-run-of-show-phase-2-design.md,
-- "Library > Templates" and "Library > Segments"; plan
-- docs/superpowers/plans/2026-12-16-run-of-show-templates-segments.md).
-- Ships dark: every read and write goes through can_edit_run_of_show(org).
--
--   * run_of_show_templates: an org-wide running order (columns, built-in columns,
--     column order, rows with cells; never artist links). At most 50 per org. Applying
--     one is a copy: later template edits never reach a sheet.
--   * run_of_show_segments: a short block of rows (1 to 30, no artist links) dropped
--     below any row. At most 100 per org.
--   * run_of_show_sheets.copied_from_template_id (provenance for "Used on") and
--     run_of_show_rows.source_segment_id (the "From library" tag, cleared on edit).
--
-- Writes go only through the RPCs below (no write grant on either table); editors read
-- through RLS. Both tables carry org_id, RLS, RESTRICTIVE org_isolation and
-- zz_sample_readonly_guard.
--
-- Applying a template writes a before_template checkpoint through run_of_show_checkpoint,
-- whose third argument is the template id for that reason (Postgres cannot rename the
-- p_source_sheet parameter with CREATE OR REPLACE).

-- ── Tables ──────────────────────────────────────────────────────────────────
create table public.run_of_show_templates (
  id uuid primary key default gen_random_uuid(),
  org_id uuid not null references public.organizations(id) on delete cascade,
  name text not null
    constraint run_of_show_templates_name_length
    check (char_length(name) between 1 and 80 and name = btrim(name)),
  description text null
    constraint run_of_show_templates_description_length
    check (description is null or char_length(description) between 1 and 280),
  columns jsonb not null default '[]'::jsonb
    constraint run_of_show_templates_columns_shape check (
      jsonb_typeof(columns) = 'array' and jsonb_array_length(columns) <= 12
      and public.run_of_show_columns_valid(columns)),
  builtin_columns jsonb not null default '{}'::jsonb
    constraint run_of_show_templates_builtin_shape check (public.run_of_show_builtin_columns_valid(builtin_columns)),
  column_order jsonb not null default '[]'::jsonb
    constraint run_of_show_templates_column_order_shape check (public.run_of_show_column_order_valid(column_order)),
  rows jsonb not null
    constraint run_of_show_templates_rows_shape check (
      jsonb_typeof(rows) = 'array' and jsonb_array_length(rows) between 1 and 300),
  row_count int not null,
  total_seconds int not null default 0,
  default_show_id uuid null references public.shows(id) on delete set null,
  created_by uuid null default auth.uid() references auth.users(id) on delete set null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create unique index run_of_show_templates_org_name_key
  on public.run_of_show_templates (org_id, lower(name));
-- One template offered first per show.
create unique index run_of_show_templates_default_show_key
  on public.run_of_show_templates (default_show_id) where default_show_id is not null;
create index run_of_show_templates_created_by_idx on public.run_of_show_templates (created_by);

create table public.run_of_show_segments (
  id uuid primary key default gen_random_uuid(),
  org_id uuid not null references public.organizations(id) on delete cascade,
  name text not null
    constraint run_of_show_segments_name_length
    check (char_length(name) between 1 and 80 and name = btrim(name)),
  rows jsonb not null
    constraint run_of_show_segments_rows_shape check (
      jsonb_typeof(rows) = 'array' and jsonb_array_length(rows) between 1 and 30),
  row_count int not null,
  total_seconds int not null default 0,
  created_by uuid null default auth.uid() references auth.users(id) on delete set null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create unique index run_of_show_segments_org_name_key
  on public.run_of_show_segments (org_id, lower(name));
create index run_of_show_segments_created_by_idx on public.run_of_show_segments (created_by);

create trigger update_run_of_show_templates_updated_at
  before update on public.run_of_show_templates
  for each row execute function public.update_updated_at_column();
create trigger update_run_of_show_segments_updated_at
  before update on public.run_of_show_segments
  for each row execute function public.update_updated_at_column();

alter table public.run_of_show_sheets
  add column copied_from_template_id uuid null
    references public.run_of_show_templates(id) on delete set null;
create index run_of_show_sheets_template_idx
  on public.run_of_show_sheets (copied_from_template_id) where copied_from_template_id is not null;

alter table public.run_of_show_rows
  add column source_segment_id uuid null
    references public.run_of_show_segments(id) on delete set null;
create index run_of_show_rows_segment_idx
  on public.run_of_show_rows (source_segment_id) where source_segment_id is not null;

-- ── RLS ──────────────────────────────────────────────────────────────────────
alter table public.run_of_show_templates enable row level security;
alter table public.run_of_show_segments enable row level security;

create policy "Editors read run of show templates"
  on public.run_of_show_templates for select to authenticated
  using (public.can_edit_run_of_show(org_id));
create policy "Editors read run of show segments"
  on public.run_of_show_segments for select to authenticated
  using (public.can_edit_run_of_show(org_id));

revoke all on public.run_of_show_templates from anon;
revoke all on public.run_of_show_segments from anon;
revoke insert, update, delete, truncate, references, trigger on public.run_of_show_templates from authenticated;
revoke insert, update, delete, truncate, references, trigger on public.run_of_show_segments from authenticated;
grant select on public.run_of_show_templates to authenticated;
grant select on public.run_of_show_segments to authenticated;

do $$
declare
  t text;
begin
  foreach t in array array['run_of_show_templates','run_of_show_segments'] loop
    execute format('drop policy if exists org_isolation on public.%I', t);
    execute format(
      'create policy org_isolation on public.%I as restrictive for all to authenticated '
      || 'using (public.is_org_member(auth.uid(), org_id)) '
      || 'with check (public.is_org_member(auth.uid(), org_id))',
      t);
    execute format('drop trigger if exists zz_sample_readonly_guard on public.%I', t);
    execute format(
      'create trigger zz_sample_readonly_guard
         before insert or update or delete on public.%I
         for each row execute function public.guard_sample_readonly()',
      t);
  end loop;
end $$;

-- ── Provenance triggers ──────────────────────────────────────────────────────
-- A sheet comes from at most one place: setting one source clears the other, so a later
-- Start from an earlier date drops the template link without redefining copy_run_of_show.
create or replace function public.run_of_show_sheet_provenance()
returns trigger language plpgsql set search_path = public, pg_temp as $$
begin
  if new.copied_from_template_id is not null
     and new.copied_from_template_id is distinct from old.copied_from_template_id then
    new.copied_from_sheet_id := null;
  elsif new.copied_from_sheet_id is not null
     and new.copied_from_sheet_id is distinct from old.copied_from_sheet_id then
    new.copied_from_template_id := null;
  end if;
  return new;
end;
$$;

create trigger trg_run_of_show_sheet_provenance
  before update of copied_from_sheet_id, copied_from_template_id on public.run_of_show_sheets
  for each row execute function public.run_of_show_sheet_provenance();

-- The "From library" tag lasts until someone edits the row's content. A move (position)
-- or an artist link keeps it.
create or replace function public.run_of_show_row_clear_segment_tag()
returns trigger language plpgsql set search_path = public, pg_temp as $$
begin
  if old.source_segment_id is not null
     and new.source_segment_id is not distinct from old.source_segment_id
     and (new.title is distinct from old.title
          or new.kind is distinct from old.kind
          or new.duration_seconds is distinct from old.duration_seconds
          or new.timed is distinct from old.timed
          or new.cells is distinct from old.cells) then
    new.source_segment_id := null;
  end if;
  return new;
end;
$$;

create trigger trg_run_of_show_row_segment_tag
  before update of title, kind, duration_seconds, timed, cells on public.run_of_show_rows
  for each row execute function public.run_of_show_row_clear_segment_tag();

revoke all on function public.run_of_show_sheet_provenance() from public, anon, authenticated;
revoke all on function public.run_of_show_row_clear_segment_tag() from public, anon, authenticated;

-- ── Helpers ──────────────────────────────────────────────────────────────────
-- A trimmed name of 1 to 80 characters, or 22023 run_of_show_name_invalid.
create or replace function public.run_of_show_library_name(p_name text)
returns text language plpgsql immutable set search_path = public, pg_temp as $$
declare
  v text := btrim(coalesce(p_name, ''));
begin
  if char_length(v) not between 1 and 80 then
    raise exception 'run_of_show_name_invalid' using errcode = '22023';
  end if;
  return v;
end;
$$;

-- Rows of a sheet in library shape (no ids, no artist links), in position order,
-- optionally only the given ids; positions renumbered from 0.
create or replace function public.run_of_show_library_rows(p_sheet uuid, p_ids uuid[] default null)
returns jsonb language sql stable security definer set search_path = public, pg_temp as $$
  select coalesce(jsonb_agg(jsonb_build_object(
           'position', x.n - 1,
           'kind', x.kind,
           'title', x.title,
           'duration_seconds', x.duration_seconds,
           'timed', x.timed,
           'cells', x.cells) order by x.n), '[]'::jsonb)
    from (
      select r.*, row_number() over (order by r.position) as n
        from public.run_of_show_rows r
       where r.sheet_id = p_sheet
         and (p_ids is null or r.id = any(p_ids))
    ) x;
$$;

-- Total of timed item lengths in library rows.
create or replace function public.run_of_show_library_seconds(p_rows jsonb)
returns int language sql immutable set search_path = public, pg_temp as $$
  select coalesce(sum((r->>'duration_seconds')::int), 0)::int
    from jsonb_array_elements(p_rows) r
   where r->>'kind' = 'item' and coalesce((r->>'timed')::boolean, true);
$$;

revoke all on function public.run_of_show_library_name(text) from public, anon, authenticated;
revoke all on function public.run_of_show_library_rows(uuid, uuid[]) from public, anon, authenticated;
revoke all on function public.run_of_show_library_seconds(jsonb) from public, anon, authenticated;

-- The org of a sheet, if the caller may edit it; else 42501.
create or replace function public.run_of_show_editable_sheet_org(p_sheet uuid)
returns uuid language plpgsql stable security definer set search_path = public, pg_temp as $$
declare
  v_org uuid;
begin
  select s.org_id into v_org from public.run_of_show_sheets s where s.id = p_sheet;
  if v_org is null or not public.can_edit_run_of_show(v_org) then
    raise exception 'run_of_show_forbidden' using errcode = '42501';
  end if;
  return v_org;
end;
$$;
revoke all on function public.run_of_show_editable_sheet_org(uuid) from public, anon, authenticated;

-- ═════════════════════════════════════════════════════════════════════════════
-- Templates
-- ═════════════════════════════════════════════════════════════════════════════

create or replace function public.save_run_of_show_template(
  p_sheet uuid, p_name text, p_description text default null, p_default_for_show boolean default false
)
returns uuid
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
  v_org uuid := public.run_of_show_editable_sheet_org(p_sheet);
  v_name text := public.run_of_show_library_name(p_name);
  v_desc text := nullif(btrim(coalesce(p_description, '')), '');
  v_rows jsonb;
  v_show uuid;
  v_id uuid;
begin
  if v_desc is not null and char_length(v_desc) > 280 then
    raise exception 'run_of_show_description_too_long' using errcode = '22023';
  end if;
  perform pg_advisory_xact_lock(hashtextextended('ros_templates:' || v_org::text, 0));
  if (select count(*) from public.run_of_show_templates t where t.org_id = v_org) >= 50 then
    raise exception 'run_of_show_template_limit' using errcode = '22023',
      hint = 'An organization keeps at most 50 run of show templates.';
  end if;
  if exists (select 1 from public.run_of_show_templates t
              where t.org_id = v_org and lower(t.name) = lower(v_name)) then
    raise exception 'run_of_show_template_name_taken' using errcode = '23505';
  end if;

  -- Hold the sheet still while it is read: every row write locks the sheet row (touch
  -- trigger), so FOR SHARE makes rows and columns below one consistent state.
  perform 1 from public.run_of_show_sheets s where s.id = p_sheet for share;
  v_rows := public.run_of_show_library_rows(p_sheet);
  if jsonb_array_length(v_rows) = 0 then
    raise exception 'run_of_show_template_empty' using errcode = '22023';
  end if;

  if coalesce(p_default_for_show, false) then
    select sd.show_id into v_show
      from public.run_of_show_sheets s join public.show_dates sd on sd.id = s.show_date_id
     where s.id = p_sheet;
    update public.run_of_show_templates set default_show_id = null where default_show_id = v_show;
  end if;

  insert into public.run_of_show_templates (
    org_id, name, description, columns, builtin_columns, column_order, rows, row_count,
    total_seconds, default_show_id)
  select v_org, v_name, v_desc, s.columns, s.builtin_columns, s.column_order, v_rows,
         jsonb_array_length(v_rows), public.run_of_show_library_seconds(v_rows), v_show
    from public.run_of_show_sheets s
   where s.id = p_sheet
  returning id into v_id;
  return v_id;
end;
$$;

-- The template's org, if it exists and the caller may edit it; else not found / forbidden.
create or replace function public.run_of_show_editable_template_org(p_template uuid)
returns uuid language plpgsql stable security definer set search_path = public, pg_temp as $$
declare
  v_org uuid;
begin
  select t.org_id into v_org from public.run_of_show_templates t where t.id = p_template;
  if v_org is null then
    raise exception 'run_of_show_template_not_found' using errcode = 'P0002';
  end if;
  if not public.can_edit_run_of_show(v_org) then
    raise exception 'run_of_show_forbidden' using errcode = '42501';
  end if;
  return v_org;
end;
$$;
revoke all on function public.run_of_show_editable_template_org(uuid) from public, anon, authenticated;

create or replace function public.update_run_of_show_template(
  p_template uuid, p_name text, p_description text default null
)
returns void
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
  v_org uuid := public.run_of_show_editable_template_org(p_template);
  v_name text := public.run_of_show_library_name(p_name);
  v_desc text := nullif(btrim(coalesce(p_description, '')), '');
begin
  if v_desc is not null and char_length(v_desc) > 280 then
    raise exception 'run_of_show_description_too_long' using errcode = '22023';
  end if;
  if exists (select 1 from public.run_of_show_templates t
              where t.org_id = v_org and lower(t.name) = lower(v_name) and t.id <> p_template) then
    raise exception 'run_of_show_template_name_taken' using errcode = '23505';
  end if;
  update public.run_of_show_templates
     set name = v_name, description = v_desc
   where id = p_template;
end;
$$;

-- p_show null clears. Setting a show takes it from any other template.
create or replace function public.set_run_of_show_template_default(p_template uuid, p_show uuid)
returns void
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
  v_org uuid := public.run_of_show_editable_template_org(p_template);
begin
  if p_show is not null then
    if not exists (select 1 from public.shows s where s.id = p_show and s.org_id = v_org) then
      raise exception 'run_of_show_show_not_found' using errcode = '22023';
    end if;
    update public.run_of_show_templates
       set default_show_id = null
     where default_show_id = p_show and id <> p_template;
  end if;
  update public.run_of_show_templates set default_show_id = p_show where id = p_template;
end;
$$;

create or replace function public.delete_run_of_show_template(p_template uuid)
returns void
language plpgsql
security definer
set search_path = public, pg_temp
as $$
begin
  perform public.run_of_show_editable_template_org(p_template);
  delete from public.run_of_show_templates where id = p_template;
end;
$$;

-- The library list: everything the Start from tiles and the Settings table show.
-- used_on counts sheets made from the template that still have rows.
create or replace function public.list_run_of_show_templates(p_org uuid)
returns table (
  id uuid, name text, description text, row_count int, total_seconds int,
  column_labels text[], default_show_id uuid, used_on int, updated_at timestamptz
)
language plpgsql
stable
security definer
set search_path = public, pg_temp
as $$
begin
  if p_org is null or not public.can_edit_run_of_show(p_org) then
    raise exception 'run_of_show_forbidden' using errcode = '42501';
  end if;
  return query
  select t.id, t.name, t.description, t.row_count, t.total_seconds,
         coalesce((select array_agg(c->>'label' order by o.n)
                     from jsonb_array_elements(t.columns) with ordinality o(c, n)), '{}'::text[]),
         t.default_show_id,
         (select count(*)::int from public.run_of_show_sheets s
           where s.copied_from_template_id = t.id
             and exists (select 1 from public.run_of_show_rows r where r.sheet_id = s.id)),
         t.updated_at
    from public.run_of_show_templates t
   where t.org_id = p_org
   order by lower(t.name);
end;
$$;

-- "Used on": the dates whose sheet was made from the template and still has rows.
create or replace function public.run_of_show_template_dates(p_template uuid)
returns table (show_date_id uuid, date date, show_title text, venue text)
language plpgsql
stable
security definer
set search_path = public, pg_temp
as $$
begin
  perform public.run_of_show_editable_template_org(p_template);
  return query
  select sd.id, sd.date, sh.program, sd.venue
    from public.run_of_show_sheets s
    join public.show_dates sd on sd.id = s.show_date_id
    join public.shows sh on sh.id = sd.show_id
   where s.copied_from_template_id = p_template
     and exists (select 1 from public.run_of_show_rows r where r.sheet_id = s.id)
   order by sd.date, sh.program;
end;
$$;

-- ── Apply a template (mirrors copy_run_of_show) ──────────────────────────────
-- SECURITY INVOKER like copy_run_of_show: the row and sheet locks and writes go through
-- RLS. The template is read through its editor SELECT policy.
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

-- ── Checkpoint door: add before_template ─────────────────────────────────────
-- Verbatim from 20261216231500_run_of_show_history_hardening.sql (the newest definition),
-- plus the before_template branch.
-- For before_template, p_source_sheet carries the template id (the parameter cannot be
-- renamed); meta is {template_id, template_name}.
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
  v_template_name text;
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
  elsif p_reason = 'before_template' and p_source_sheet is not null then
    select t.name into v_template_name
      from public.run_of_show_templates t
     where t.id = p_source_sheet and t.org_id = v_org;
    if not found then
      raise exception 'run_of_show_bad_checkpoint' using errcode = '22023';
    end if;
    v_meta := jsonb_build_object('template_id', p_source_sheet, 'template_name', v_template_name);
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

revoke all on function public.run_of_show_checkpoint(uuid, text, uuid) from public, anon;
grant execute on function public.run_of_show_checkpoint(uuid, text, uuid) to authenticated, service_role;

-- ═════════════════════════════════════════════════════════════════════════════
-- Segments
-- ═════════════════════════════════════════════════════════════════════════════

-- The rows are kept in sheet order; they need not be next to each other.
create or replace function public.save_run_of_show_segment(p_sheet uuid, p_row_ids uuid[], p_name text)
returns uuid
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
  v_org uuid := public.run_of_show_editable_sheet_org(p_sheet);
  v_name text := public.run_of_show_library_name(p_name);
  v_ids uuid[];
  v_rows jsonb;
  v_id uuid;
begin
  select coalesce(array_agg(distinct x), '{}') into v_ids
    from unnest(coalesce(p_row_ids, '{}'::uuid[])) x where x is not null;
  if cardinality(v_ids) = 0 then
    raise exception 'run_of_show_segment_empty' using errcode = '22023';
  end if;
  if cardinality(v_ids) > 30 then
    raise exception 'run_of_show_segment_too_long' using errcode = '22023',
      hint = 'A segment holds at most 30 rows.';
  end if;
  if (select count(*) from public.run_of_show_rows r
       where r.sheet_id = p_sheet and r.id = any(v_ids)) <> cardinality(v_ids) then
    raise exception 'run_of_show_row_not_on_sheet' using errcode = '22023';
  end if;

  perform pg_advisory_xact_lock(hashtextextended('ros_segments:' || v_org::text, 0));
  if (select count(*) from public.run_of_show_segments s where s.org_id = v_org) >= 100 then
    raise exception 'run_of_show_segment_limit' using errcode = '22023',
      hint = 'An organization keeps at most 100 run of show segments.';
  end if;
  if exists (select 1 from public.run_of_show_segments s
              where s.org_id = v_org and lower(s.name) = lower(v_name)) then
    raise exception 'run_of_show_segment_name_taken' using errcode = '23505';
  end if;

  perform 1 from public.run_of_show_sheets s where s.id = p_sheet for share;
  v_rows := public.run_of_show_library_rows(p_sheet, v_ids);
  insert into public.run_of_show_segments (org_id, name, rows, row_count, total_seconds)
  values (v_org, v_name, v_rows, jsonb_array_length(v_rows), public.run_of_show_library_seconds(v_rows))
  returning id into v_id;
  return v_id;
end;
$$;

create or replace function public.run_of_show_editable_segment_org(p_segment uuid)
returns uuid language plpgsql stable security definer set search_path = public, pg_temp as $$
declare
  v_org uuid;
begin
  select s.org_id into v_org from public.run_of_show_segments s where s.id = p_segment;
  if v_org is null then
    raise exception 'run_of_show_segment_not_found' using errcode = 'P0002';
  end if;
  if not public.can_edit_run_of_show(v_org) then
    raise exception 'run_of_show_forbidden' using errcode = '42501';
  end if;
  return v_org;
end;
$$;
revoke all on function public.run_of_show_editable_segment_org(uuid) from public, anon, authenticated;

create or replace function public.rename_run_of_show_segment(p_segment uuid, p_name text)
returns void
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
  v_org uuid := public.run_of_show_editable_segment_org(p_segment);
  v_name text := public.run_of_show_library_name(p_name);
begin
  if exists (select 1 from public.run_of_show_segments s
              where s.org_id = v_org and lower(s.name) = lower(v_name) and s.id <> p_segment) then
    raise exception 'run_of_show_segment_name_taken' using errcode = '23505';
  end if;
  update public.run_of_show_segments set name = v_name where id = p_segment;
end;
$$;

-- Rows inserted from it keep their content; only their tag goes (FK set null).
create or replace function public.delete_run_of_show_segment(p_segment uuid)
returns void
language plpgsql
security definer
set search_path = public, pg_temp
as $$
begin
  perform public.run_of_show_editable_segment_org(p_segment);
  delete from public.run_of_show_segments where id = p_segment;
end;
$$;

-- Copies the segment's rows below p_after_row (null appends), shifting later rows by the
-- segment's length in one statement. All or nothing: past 300 rows it inserts none.
-- SECURITY INVOKER like insert_run_of_show_row: locks and writes go through RLS.
create or replace function public.insert_run_of_show_segment(p_sheet uuid, p_after_row uuid, p_segment uuid)
returns int
language plpgsql
security invoker
set search_path = public
as $$
declare
  v_org uuid;
  v_rows jsonb;
  v_n int;
  v_pos int;
  v_cols jsonb;
begin
  select s.org_id into v_org from public.run_of_show_sheets s where s.id = p_sheet;
  if v_org is null or not public.can_edit_run_of_show(v_org) then
    raise exception 'run_of_show_forbidden' using errcode = '42501';
  end if;
  select g.rows into v_rows
    from public.run_of_show_segments g
   where g.id = p_segment and g.org_id = v_org;
  if v_rows is null then
    raise exception 'run_of_show_segment_not_found' using errcode = 'P0002';
  end if;
  v_n := jsonb_array_length(v_rows);

  -- 1. every row of the sheet, ascending id. 2. the sheet.
  perform 1
     from public.run_of_show_rows r
    where r.sheet_id = p_sheet
    order by r.id
      for no key update;
  perform 1 from public.run_of_show_sheets s where s.id = p_sheet for no key update;
  if not found then
    raise exception 'run_of_show_forbidden' using errcode = '42501';
  end if;
  select s.columns into v_cols from public.run_of_show_sheets s where s.id = p_sheet;

  if (select count(*) from public.run_of_show_rows r where r.sheet_id = p_sheet) + v_n > 300 then
    raise exception 'run_of_show_row_limit' using errcode = '23514',
      hint = 'A run of show holds at most 300 rows.';
  end if;

  if p_after_row is null then
    select coalesce(max(r.position) + 1, 0) into v_pos
      from public.run_of_show_rows r where r.sheet_id = p_sheet;
  else
    select r.position + 1 into v_pos
      from public.run_of_show_rows r where r.id = p_after_row and r.sheet_id = p_sheet;
    if v_pos is null then
      raise exception 'run_of_show_row_not_on_sheet' using errcode = '22023';
    end if;
    update public.run_of_show_rows r
       set position = r.position + v_n
     where r.sheet_id = p_sheet and r.position >= v_pos;
  end if;

  insert into public.run_of_show_rows
    (sheet_id, position, kind, title, duration_seconds, timed, cells, source_segment_id)
  -- Cells keep only the keys of the target's own columns: a segment saved on a sheet with
  -- other department columns brings no orphan text (as remove_run_of_show_column drops it).
  select p_sheet, v_pos + x.n - 1, x.kind, coalesce(x.title, ''), x.duration_seconds,
         coalesce(x.timed, true),
         coalesce((select jsonb_object_agg(c.key, c.value)
                     from jsonb_each(coalesce(x.cells, '{}'::jsonb)) c
                    where c.key in (select col->>'key' from jsonb_array_elements(v_cols) col)),
                  '{}'::jsonb),
         p_segment
    from (
      select r.*, row_number() over (order by r.position) as n
        from jsonb_to_recordset(v_rows)
             as r(position int, kind text, title text, duration_seconds int, timed boolean, cells jsonb)
    ) x
   order by x.n;
  return v_n;
end;
$$;

-- ── Grants ───────────────────────────────────────────────────────────────────
do $$
declare
  f text;
begin
  foreach f in array array[
    'save_run_of_show_template(uuid, text, text, boolean)',
    'update_run_of_show_template(uuid, text, text)',
    'set_run_of_show_template_default(uuid, uuid)',
    'delete_run_of_show_template(uuid)',
    'list_run_of_show_templates(uuid)',
    'run_of_show_template_dates(uuid)',
    'copy_run_of_show_from_template(uuid, uuid, boolean)',
    'save_run_of_show_segment(uuid, uuid[], text)',
    'rename_run_of_show_segment(uuid, text)',
    'delete_run_of_show_segment(uuid)',
    'insert_run_of_show_segment(uuid, uuid, uuid)'
  ] loop
    execute format('revoke all on function public.%s from public, anon', f);
    execute format('grant execute on function public.%s to authenticated, service_role', f);
  end loop;
end $$;

-- ── export_my_data: templates and segments the user created (names only) ─────
-- Copied verbatim from 20261216230000_run_of_show_history.sql (the newest definition),
-- plus the run_of_show_templates and run_of_show_segments keys.
create or replace function public.export_my_data()
returns jsonb
language plpgsql stable security definer set search_path = public as $$
declare v_uid uuid := auth.uid(); v_result jsonb;
begin
  if v_uid is null then
    raise exception 'Unauthorized' using errcode = '42501';
  end if;
  select jsonb_build_object(
    'schema_version', 2,
    'exported_at', now(),
    'account', (select to_jsonb(p) from public.profiles p where p.user_id = v_uid),
    'memberships', coalesce((select jsonb_agg(to_jsonb(m)) from public.org_memberships m where m.user_id = v_uid), '[]'::jsonb),
    'notification_preferences', coalesce((select jsonb_agg(to_jsonb(np)) from public.notification_preferences np where np.user_id = v_uid), '[]'::jsonb),
    'artists', coalesce((select jsonb_agg(to_jsonb(a)) from public.artists a where a.user_id = v_uid), '[]'::jsonb),
    'artist_skills', coalesce((select jsonb_agg(to_jsonb(s)) from public.artist_skills s
                          where s.artist_id in (select id from public.artists where user_id = v_uid)), '[]'::jsonb),
    'bookings', coalesce((select jsonb_agg(to_jsonb(b)) from public.bookings b
                          where b.artist_id in (select id from public.artists where user_id = v_uid)), '[]'::jsonb),
    'availability', coalesce((select jsonb_agg(to_jsonb(bd)) from public.blocked_dates bd
                          where bd.artist_id in (select id from public.artists where user_id = v_uid)), '[]'::jsonb),
    'chat_messages', coalesce((select jsonb_agg(to_jsonb(c)) from
                          (select * from public.chat_messages where user_id = v_uid order by created_at limit 100000) c), '[]'::jsonb),
    'notifications', coalesce((select jsonb_agg(to_jsonb(n)) from
                          (select * from public.notifications where user_id = v_uid order by created_at desc limit 100000) n), '[]'::jsonb),
    'run_of_show_versions', coalesce((select jsonb_agg(jsonb_build_object(
                          'id', v.id, 'kind', v.kind, 'label', v.label, 'created_at', v.created_at)
                          order by v.created_at)
                          from public.run_of_show_versions v where v.created_by = v_uid), '[]'::jsonb),
    'run_of_show_templates', coalesce((select jsonb_agg(jsonb_build_object(
                          'id', t.id, 'name', t.name, 'created_at', t.created_at)
                          order by t.created_at)
                          from public.run_of_show_templates t where t.created_by = v_uid), '[]'::jsonb),
    'run_of_show_segments', coalesce((select jsonb_agg(jsonb_build_object(
                          'id', g.id, 'name', g.name, 'created_at', g.created_at)
                          order by g.created_at)
                          from public.run_of_show_segments g where g.created_by = v_uid), '[]'::jsonb)
  ) into v_result;
  return v_result;
end;
$$;
revoke all on function public.export_my_data() from public, anon;
grant execute on function public.export_my_data() to authenticated;
