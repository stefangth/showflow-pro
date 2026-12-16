-- Run of show A2, part 1: link name and per-link columns
-- (plan docs/superpowers/plans/2026-12-16-run-of-show-link-columns.md, contracts
-- "Database" and "Migrations and their order").
--
-- Adds to run_of_show_share_links:
--   * name text null: null, or trimmed and 1 to 60 characters
--     (run_of_show_share_links_name_shape). run-of-show-ops trims and sends null for blank.
--   * columns jsonb not null default '["title"]': the column keys the link shows
--     (run_of_show_share_links_columns_shape via run_of_show_link_columns_valid). The
--     public view shows a column only when it is visible on the sheet AND (it is title or
--     it is in this list). Keys of columns that no longer exist may stay; they are ignored
--     on read. The default only serves fixtures and direct inserts; ops always writes it.
--   * kind text not null default 'sheet', 'sheet' or 'timer' (run_of_show_share_links_kind).
--     The edge refuses 'timer' until B2.
--   * share_files boolean not null default false (read by nothing until C5).
-- Plus the immutable helper run_of_show_visible_link_keys(columns, builtin_columns), the
-- SQL twin of visibleLinkKeys in supabase/functions/_shared/shareLinks.ts (pinned by the
-- same fixtures in supabase/tests/run_of_show_share_link_columns.test.sql), and a
-- backfill that gives every existing link, revoked and expired ones included, the
-- columns visible on its sheet today (title always, artists never).
--
-- The backfill runs with showflow.sample_write on so zz_sample_readonly_guard lets it
-- reach a read-only sample org, and switches it back off.
--
-- Rollback (independent of 20261216220100_run_of_show_share_token_hash.sql):
--   alter table public.run_of_show_share_links
--     drop constraint if exists run_of_show_share_links_name_shape,
--     drop constraint if exists run_of_show_share_links_columns_shape,
--     drop constraint if exists run_of_show_share_links_kind,
--     drop column if exists name, drop column if exists columns,
--     drop column if exists kind, drop column if exists share_files;
--   drop function if exists public.run_of_show_link_columns_valid(jsonb);
--   drop function if exists public.run_of_show_visible_link_keys(jsonb, jsonb);

-- ── 1. Validator ──────────────────────────────────────────────────────────────
-- An array of distinct strings, 1 to 64 characters each, at most 16 entries, containing
-- "title" and never "artists". Tolerates any input shape (answers false).
create or replace function public.run_of_show_link_columns_valid(p_columns jsonb)
returns boolean
language sql
immutable
set search_path = public
as $$
  select case
    when p_columns is null or jsonb_typeof(p_columns) <> 'array' then false
    when jsonb_array_length(p_columns) > 16 then false
    when exists (select 1
                   from jsonb_array_elements(p_columns) e
                  where jsonb_typeof(e) <> 'string'
                     or char_length(e #>> '{}') not between 1 and 64) then false
    else p_columns ? 'title'
         and not p_columns ? 'artists'
         and (select count(*) from jsonb_array_elements_text(p_columns))
           = (select count(distinct e) from jsonb_array_elements_text(p_columns) e)
  end;
$$;

-- ── 2. Helper: the keys a link made today shows by default ───────────────────
-- "time" and "duration" unless the built-in entry says visible false, "title" always
-- (even when the sheet hides it; the sheet still hides it on read), then every
-- department key with visible true in sheet array order. Never "artists". Bad shapes
-- read as the default sheet. Result order: time, duration, title, department keys.
create or replace function public.run_of_show_visible_link_keys(p_columns jsonb, p_builtin jsonb)
returns jsonb
language sql
immutable
set search_path = public
as $$
  select coalesce(jsonb_agg(k order by o), '[]'::jsonb)
    from (
      select b.k, b.o
        from unnest(array['time', 'duration', 'title']) with ordinality b(k, o)
       where b.k = 'title'
          or (case when jsonb_typeof(p_builtin) = 'object'
                   then p_builtin->b.k->'visible' end) is distinct from 'false'::jsonb
      union all
      select d.k, d.o
        from (
          select c->>'key' as k, 3 + min(t.o) as o
            from jsonb_array_elements(case when jsonb_typeof(p_columns) = 'array'
                                           then p_columns else '[]'::jsonb end)
                 with ordinality t(c, o)
           where jsonb_typeof(c) = 'object'
             and c->'visible' = 'true'::jsonb
             and jsonb_typeof(c->'key') = 'string'
             and char_length(c->>'key') between 1 and 64
             and c->>'key' not in ('time', 'duration', 'title', 'artists')
           group by c->>'key'
        ) d
    ) keys(k, o);
$$;

-- ── 3. Columns and constraints ───────────────────────────────────────────────
alter table public.run_of_show_share_links
  add column name text,
  add column columns jsonb not null default '["title"]'::jsonb,
  add column kind text not null default 'sheet',
  add column share_files boolean not null default false;

alter table public.run_of_show_share_links
  add constraint run_of_show_share_links_name_shape
    check (name is null or (btrim(name) = name and char_length(name) between 1 and 60)),
  add constraint run_of_show_share_links_columns_shape
    check (public.run_of_show_link_columns_valid(columns)),
  add constraint run_of_show_share_links_kind
    check (kind in ('sheet', 'timer'));

-- ── 4. Backfill: every link shows what its sheet shows today ──────────────────
do $$
begin
  perform set_config('showflow.sample_write', 'on', true);

  update public.run_of_show_share_links l
     set columns = public.run_of_show_visible_link_keys(s.columns, s.builtin_columns)
    from public.run_of_show_sheets s
   where s.id = l.sheet_id;

  perform set_config('showflow.sample_write', '', true);
end;
$$;
