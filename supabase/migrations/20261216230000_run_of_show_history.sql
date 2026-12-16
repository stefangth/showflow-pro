-- Run of show version history (C1; spec docs/superpowers/specs/2026-12-16-run-of-show-phase-2-design.md,
-- "Library > Version history"; plan docs/superpowers/plans/2026-12-16-run-of-show-history.md).
-- Ships dark: every read goes through can_edit_run_of_show(org) (run_of_show entitlement +
-- admin, or producer with producer_can_edit_run_of_show).
--
-- Three org-scoped tables:
--   * run_of_show_versions: sessions (the sheet before a run of edits less than 10
--     minutes apart, by anyone), checkpoints (a machine reason, written before a copy,
--     clear or restore) and named versions (a typed label). Each holds a full snapshot.
--   * run_of_show_version_editors: who edited in a session (FK to auth.users, cascade,
--     so deleting an account cleans it with no code).
--   * run_of_show_version_artists: which versions mention an artist (no FK, so an
--     artist delete can find and scrub the snapshots that hold the id).
-- org_id is derived by trigger from the sheet (versions) or the version (side tables),
-- and a reparent across organizations raises, as derive_org_id_for_run_of_show_* do.
-- RLS: editors read, nobody writes directly (the history functions are SECURITY DEFINER),
-- RESTRICTIVE org_isolation and zz_sample_readonly_guard on all three.
--
-- The session hook (run_of_show_open_session) runs inside the BEFORE triggers that every
-- write path already passes through: trg_touch_sheet on run_of_show_rows and
-- run_of_show_row_artists, and the new trg_run_of_show_history on run_of_show_sheets
-- (columns, builtin_columns, column_order). A BEFORE ROW trigger does not see its own
-- change, so the snapshot of a new session is the sheet before the edit that opened it,
-- including a plain UPDATE of a title or a row DELETE that no RPC wraps. Writes with no
-- JWT subject (service role, demo seed, sample reseed, cron) open nothing.
--
-- Lock order is unchanged: rows of run_of_show_rows (ascending id, FOR NO KEY UPDATE),
-- then their run_of_show_row_artists links, then the run_of_show_sheets row. The hook is
-- called right AFTER the sheet lock (the row and link triggers) or while the sheet UPDATE
-- holds it (the sheet trigger), so it never takes a lock out of that order, and session
-- creation is serialized per sheet: two editors can never open two sessions at once.
-- The version rows it writes are only ever written under that sheet lock.
-- run_of_show_write_point does not lock: its callers (copy, clear, restore, save) hold
-- the sheet lock in the order above before they call it.
--
-- A write point ends the open session and sets the transaction-local switch
-- showflow.ros_history_paused to its sheet id, so the edits that follow in the same
-- transaction (the copy, clear or restore itself) open no session: one clean checkpoint.
-- PostgREST gives clients no way to set it; history is an undo aid, not an audit log.
--
-- live_notes_column (B1) is not merged yet: B1 adds it to run_of_show_snapshot, the
-- trg_run_of_show_history column list and restore.

-- ── Tables ──────────────────────────────────────────────────────────────────
create table public.run_of_show_versions (
  id uuid primary key default gen_random_uuid(),
  org_id uuid not null references public.organizations(id) on delete cascade,
  sheet_id uuid not null references public.run_of_show_sheets(id) on delete cascade,
  kind text not null check (kind in ('session', 'checkpoint', 'named')),
  label text null
    constraint run_of_show_versions_label_length
    check (label is null or char_length(btrim(label)) between 1 and 80),
  reason text null,
  meta jsonb not null default '{}'::jsonb,
  summary jsonb null,
  snapshot jsonb not null,
  created_by uuid null default auth.uid() references auth.users(id) on delete set null,
  -- clock_timestamp, not now(): a write point ends a session and inserts its checkpoint
  -- in one transaction, and the newest entry must sort last.
  created_at timestamptz not null default clock_timestamp(),
  last_edit_at timestamptz not null default now(),
  ended boolean not null default false,
  constraint run_of_show_versions_named_label check ((kind = 'named') = (label is not null)),
  constraint run_of_show_versions_checkpoint_reason check ((kind = 'checkpoint') = (reason is not null))
);

create index run_of_show_versions_sheet_created_idx
  on public.run_of_show_versions (sheet_id, created_at desc);
create index run_of_show_versions_created_by_idx on public.run_of_show_versions (created_by);

create table public.run_of_show_version_editors (
  version_id uuid not null references public.run_of_show_versions(id) on delete cascade,
  user_id uuid not null references auth.users(id) on delete cascade,
  org_id uuid not null references public.organizations(id) on delete cascade,
  primary key (version_id, user_id)
);

create index run_of_show_version_editors_user_idx on public.run_of_show_version_editors (user_id);

create table public.run_of_show_version_artists (
  version_id uuid not null references public.run_of_show_versions(id) on delete cascade,
  -- No FK: when an artist is deleted this table finds the snapshots to scrub.
  artist_id uuid not null,
  org_id uuid not null references public.organizations(id) on delete cascade,
  primary key (version_id, artist_id)
);

create index run_of_show_version_artists_artist_idx on public.run_of_show_version_artists (artist_id);

-- ── org_id derivation (INSERT and any UPDATE of the parent key or org_id) ─────
create or replace function public.derive_org_id_for_run_of_show_version()
returns trigger language plpgsql security definer set search_path = public, pg_temp as $$
declare
  v_org uuid;
begin
  select org_id into v_org from public.run_of_show_sheets where id = new.sheet_id;
  if tg_op = 'UPDATE' and v_org is distinct from old.org_id then
    raise exception 'run_of_show_version % cannot be reparented across organizations (% -> %)',
      new.id, old.org_id, v_org;
  end if;
  new.org_id := v_org;
  return new;
end;
$$;

create trigger trg_derive_org_id
  before insert or update of sheet_id, org_id on public.run_of_show_versions
  for each row execute function public.derive_org_id_for_run_of_show_version();

-- Shared by both side tables (both carry version_id).
create or replace function public.derive_org_id_for_run_of_show_version_child()
returns trigger language plpgsql security definer set search_path = public, pg_temp as $$
declare
  v_org uuid;
begin
  select org_id into v_org from public.run_of_show_versions where id = new.version_id;
  if tg_op = 'UPDATE' and v_org is distinct from old.org_id then
    raise exception '% row of version % cannot be reparented across organizations (% -> %)',
      tg_table_name, new.version_id, old.org_id, v_org;
  end if;
  new.org_id := v_org;
  return new;
end;
$$;

create trigger trg_derive_org_id
  before insert or update of version_id, org_id on public.run_of_show_version_editors
  for each row execute function public.derive_org_id_for_run_of_show_version_child();

create trigger trg_derive_org_id
  before insert or update of version_id, org_id on public.run_of_show_version_artists
  for each row execute function public.derive_org_id_for_run_of_show_version_child();

revoke all on function public.derive_org_id_for_run_of_show_version() from public, anon, authenticated;
revoke all on function public.derive_org_id_for_run_of_show_version_child() from public, anon, authenticated;

-- ── RLS ──────────────────────────────────────────────────────────────────────
alter table public.run_of_show_versions enable row level security;
alter table public.run_of_show_version_editors enable row level security;
alter table public.run_of_show_version_artists enable row level security;

create policy "Editors read run of show versions"
  on public.run_of_show_versions for select to authenticated
  using (public.can_edit_run_of_show(org_id));

create policy "Editors read run of show version editors"
  on public.run_of_show_version_editors for select to authenticated
  using (public.can_edit_run_of_show(org_id));

create policy "Editors read run of show version artists"
  on public.run_of_show_version_artists for select to authenticated
  using (public.can_edit_run_of_show(org_id));

-- No write policy, and no write grant: only the SECURITY DEFINER history functions write.
revoke all on public.run_of_show_versions from anon;
revoke all on public.run_of_show_version_editors from anon;
revoke all on public.run_of_show_version_artists from anon;
revoke insert, update, delete, truncate, references, trigger on public.run_of_show_versions from authenticated;
revoke insert, update, delete, truncate, references, trigger on public.run_of_show_version_editors from authenticated;
revoke insert, update, delete, truncate, references, trigger on public.run_of_show_version_artists from authenticated;
grant select on public.run_of_show_versions to authenticated;
grant select on public.run_of_show_version_editors to authenticated;
grant select on public.run_of_show_version_artists to authenticated;

-- RESTRICTIVE cross-org isolation, same body as 20260603120200_org_isolation_rls.sql.
do $$
declare
  t text;
begin
  foreach t in array array['run_of_show_versions','run_of_show_version_editors','run_of_show_version_artists'] loop
    execute format('drop policy if exists org_isolation on public.%I', t);
    execute format(
      'create policy org_isolation on public.%I as restrictive for all to authenticated '
      || 'using (public.is_org_member(auth.uid(), org_id)) '
      || 'with check (public.is_org_member(auth.uid(), org_id))',
      t);
  end loop;
end $$;

-- ── Sample read-only guard (every table with an org_id carries it) ────────────
do $$
declare
  t text;
begin
  foreach t in array array['run_of_show_versions','run_of_show_version_editors','run_of_show_version_artists'] loop
    execute format('drop trigger if exists zz_sample_readonly_guard on public.%I', t);
    execute format(
      'create trigger zz_sample_readonly_guard
         before insert or update or delete on public.%I
         for each row execute function public.guard_sample_readonly()',
      t);
  end loop;
end $$;

-- ── Snapshot ──────────────────────────────────────────────────────────────────
-- The whole running order of one sheet: columns, built-in columns, column order and the
-- rows by position with their artist ids (sorted). NULL when the sheet does not exist.
create or replace function public.run_of_show_snapshot(p_sheet uuid)
returns jsonb
language sql
stable
security definer
set search_path = public, pg_temp
as $$
  select jsonb_build_object(
    'columns', s.columns,
    'builtin_columns', s.builtin_columns,
    'column_order', s.column_order,
    'rows', coalesce((
      select jsonb_agg(
               jsonb_build_object(
                 'id', r.id,
                 'position', r.position,
                 'kind', r.kind,
                 'title', r.title,
                 'duration_seconds', r.duration_seconds,
                 'timed', r.timed,
                 'cells', r.cells,
                 'artist_ids', coalesce((
                   select jsonb_agg(a.artist_id order by a.artist_id)
                     from public.run_of_show_row_artists a
                    where a.row_id = r.id), '[]'::jsonb))
               order by r.position)
        from public.run_of_show_rows r
       where r.sheet_id = s.id), '[]'::jsonb))
    from public.run_of_show_sheets s
   where s.id = p_sheet;
$$;

revoke all on function public.run_of_show_snapshot(uuid) from public, anon, authenticated;

-- ── Diff ──────────────────────────────────────────────────────────────────────
-- What changed from snapshot a to snapshot b, as counts per change kind. Rows match by id.
-- Only rows present in both count for titles, lengths, kinds, timed, artists and cells
-- (cells per column key; a missing cell equals an empty one). "Moved" is the fewest rows
-- whose relative order changed: the rows in both, minus the longest run that kept its
-- order. Columns match by key; a renamed built-in column (its typed label) counts as a
-- rename too. renamed holds new labels and moved holds titles (in b's order), at most 3
-- each. Zero counts and empty arrays are left out, so no change is {}.
create or replace function public.run_of_show_snapshot_diff(a jsonb, b jsonb)
returns jsonb
language plpgsql
immutable
security definer
set search_path = public, pg_temp
as $$
declare
  v_added int;
  v_removed int;
  v_titles int;
  v_lengths int;
  v_kinds int;
  v_timed int;
  v_artists int;
  v_cells jsonb;
  v_cols_added int;
  v_cols_removed int;
  v_cols_renamed int;
  v_renamed jsonb;
  v_ids text[];
  v_titles_b text[];
  v_seq int[];
  v_len int[];
  v_prev int[];
  v_n int;
  v_best int := 0;
  v_end int := 0;
  v_keep boolean[];
  v_moved_count int := 0;
  v_moved jsonb := '[]'::jsonb;
  i int;
  j int;
begin
  -- Rows
  with ra as (
    select r->>'id' as id, r from jsonb_array_elements(coalesce(a->'rows', '[]'::jsonb)) r
  ), rb as (
    select r->>'id' as id, r from jsonb_array_elements(coalesce(b->'rows', '[]'::jsonb)) r
  ), both_rows as (
    select ra.r as ar, rb.r as br from ra join rb using (id)
  )
  select
    (select count(*) from rb where not exists (select 1 from ra where ra.id = rb.id)),
    (select count(*) from ra where not exists (select 1 from rb where rb.id = ra.id)),
    (select count(*) from both_rows where ar->'title' is distinct from br->'title'),
    (select count(*) from both_rows where ar->'duration_seconds' is distinct from br->'duration_seconds'),
    (select count(*) from both_rows where ar->'kind' is distinct from br->'kind'),
    (select count(*) from both_rows where ar->'timed' is distinct from br->'timed'),
    (select count(*) from both_rows
      where coalesce(ar->'artist_ids', '[]'::jsonb) is distinct from coalesce(br->'artist_ids', '[]'::jsonb)),
    (select coalesce(jsonb_object_agg(k, n), '{}'::jsonb) from (
       select k, count(*) as n
         from both_rows,
              lateral (select jsonb_object_keys(coalesce(ar->'cells', '{}'::jsonb))
                        union
                       select jsonb_object_keys(coalesce(br->'cells', '{}'::jsonb))) keys(k)
        where coalesce(ar->'cells'->>k, '') <> coalesce(br->'cells'->>k, '')
        group by k) c)
  into v_added, v_removed, v_titles, v_lengths, v_kinds, v_timed, v_artists, v_cells;

  -- Moved: rows in both, in a's order, mapped to their rank in b. The rows outside one
  -- longest increasing run moved. n is at most 300, so the quadratic search is cheap.
  with ra as (
    select r->>'id' as id,
           row_number() over (order by (r->>'position')::int, ord) as pos
      from jsonb_array_elements(coalesce(a->'rows', '[]'::jsonb)) with ordinality t(r, ord)
  ), rb as (
    select r->>'id' as id, r->>'title' as title,
           row_number() over (order by (r->>'position')::int, ord) as pos
      from jsonb_array_elements(coalesce(b->'rows', '[]'::jsonb)) with ordinality t(r, ord)
  )
  select array_agg(rb.id order by ra.pos),
         array_agg(rb.title order by ra.pos),
         array_agg(rb.pos::int order by ra.pos)
    into v_ids, v_titles_b, v_seq
    from ra join rb using (id);

  v_n := coalesce(array_length(v_seq, 1), 0);
  if v_n > 1 then
    v_len := array_fill(1, array[v_n]);
    v_prev := array_fill(0, array[v_n]);
    for i in 1..v_n loop
      for j in 1..i - 1 loop
        if v_seq[j] < v_seq[i] and v_len[j] + 1 > v_len[i] then
          v_len[i] := v_len[j] + 1;
          v_prev[i] := j;
        end if;
      end loop;
      if v_len[i] > v_best then
        v_best := v_len[i];
        v_end := i;
      end if;
    end loop;
    v_keep := array_fill(false, array[v_n]);
    i := v_end;
    while i > 0 loop
      v_keep[i] := true;
      i := v_prev[i];
    end loop;
    v_moved_count := v_n - v_best;
    select coalesce(jsonb_agg(t.title order by t.pos), '[]'::jsonb)
      into v_moved
      from (select v_titles_b[k] as title, v_seq[k] as pos
              from generate_series(1, v_n) k
             where not v_keep[k]
             order by v_seq[k]
             limit 3) t;
  end if;

  -- Columns (department columns by key, then the four built-ins by typed label)
  with ca as (
    select c->>'key' as key, c->>'label' as label
      from jsonb_array_elements(coalesce(a->'columns', '[]'::jsonb)) c
  ), cb as (
    select c->>'key' as key, c->>'label' as label, ord
      from jsonb_array_elements(coalesce(b->'columns', '[]'::jsonb)) with ordinality t(c, ord)
  ), renames as (
    select cb.label, cb.ord as sort
      from ca join cb using (key)
     where ca.label is distinct from cb.label
    union all
    select b->'builtin_columns'->k.key->>'label', 1000 + k.ord
      from unnest(array['time', 'duration', 'title', 'artists']) with ordinality k(key, ord)
     where (a->'builtin_columns'->k.key->>'label') is distinct from (b->'builtin_columns'->k.key->>'label')
  )
  select
    (select count(*) from cb where not exists (select 1 from ca where ca.key = cb.key)),
    (select count(*) from ca where not exists (select 1 from cb where cb.key = ca.key)),
    (select count(*) from renames),
    (select coalesce(jsonb_agg(label order by sort), '[]'::jsonb)
       from (select label, sort from renames where label is not null order by sort limit 3) r)
  into v_cols_added, v_cols_removed, v_cols_renamed, v_renamed;

  return jsonb_strip_nulls(jsonb_build_object(
    'rows_added', nullif(v_added, 0),
    'rows_removed', nullif(v_removed, 0),
    'rows_moved', nullif(v_moved_count, 0),
    'titles', nullif(v_titles, 0),
    'lengths', nullif(v_lengths, 0),
    'kinds', nullif(v_kinds, 0),
    'timed', nullif(v_timed, 0),
    'artists', nullif(v_artists, 0),
    'cells', nullif(v_cells, '{}'::jsonb),
    'columns_added', nullif(v_cols_added, 0),
    'columns_removed', nullif(v_cols_removed, 0),
    'columns_renamed', nullif(v_cols_renamed, 0),
    'renamed', nullif(v_renamed, '[]'::jsonb),
    'moved', nullif(v_moved, '[]'::jsonb)));
end;
$$;

revoke all on function public.run_of_show_snapshot_diff(jsonb, jsonb) from public, anon;
grant execute on function public.run_of_show_snapshot_diff(jsonb, jsonb) to authenticated, service_role;

-- ── Session hook ──────────────────────────────────────────────────────────────
-- Called with the sheet lock held, before the change lands. Common path (an open session
-- on this sheet): one indexed lookup, a last_edit_at bump once per transaction and the
-- editor row. Otherwise: snapshot the sheet, end the previous session (its summary is
-- the diff to this snapshot, which is the state after it), open a new one.
create or replace function public.run_of_show_open_session(p_sheet uuid)
returns void
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
  v_uid uuid := auth.uid();
  v_last record;
  v_snap jsonb;
  v_id uuid;
begin
  if v_uid is null or p_sheet is null then
    return;
  end if;
  if current_setting('showflow.ros_history_paused', true) = p_sheet::text then
    return;
  end if;

  select v.id, v.kind, v.ended, v.last_edit_at
    into v_last
    from public.run_of_show_versions v
   where v.sheet_id = p_sheet
   order by v.created_at desc, v.id desc
   limit 1;

  if found and v_last.kind = 'session' and not v_last.ended
     and v_last.last_edit_at > now() - interval '10 minutes' then
    if v_last.last_edit_at is distinct from now() then
      update public.run_of_show_versions set last_edit_at = now() where id = v_last.id;
    end if;
    insert into public.run_of_show_version_editors (version_id, user_id)
    values (v_last.id, v_uid)
    on conflict do nothing;
    return;
  end if;

  v_snap := public.run_of_show_snapshot(p_sheet);
  if v_snap is null then
    return;
  end if;

  update public.run_of_show_versions
     set summary = coalesce(summary, public.run_of_show_snapshot_diff(snapshot, v_snap)),
         ended = true
   where sheet_id = p_sheet and kind = 'session' and not ended;

  insert into public.run_of_show_versions (sheet_id, kind, snapshot, created_by)
  values (p_sheet, 'session', v_snap, v_uid)
  returning id into v_id;

  insert into public.run_of_show_version_editors (version_id, user_id)
  values (v_id, v_uid)
  on conflict do nothing;

  insert into public.run_of_show_version_artists (version_id, artist_id)
  select distinct v_id, x.artist_id::uuid
    from jsonb_array_elements(v_snap->'rows') r,
         jsonb_array_elements_text(r->'artist_ids') x(artist_id);
end;
$$;

revoke all on function public.run_of_show_open_session(uuid) from public, anon, authenticated;

-- ── Write point (checkpoint or named version) ─────────────────────────────────
-- Ends the open session (its summary is the diff to this snapshot), stores the sheet as
-- it is now and pauses the session hook for this sheet for the rest of the transaction.
-- The caller holds the sheet lock (taken in the documented order) and checks the right.
create or replace function public.run_of_show_write_point(
  p_sheet uuid, p_kind text, p_reason text, p_label text, p_meta jsonb
)
returns uuid
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
  v_snap jsonb;
  v_id uuid;
begin
  if p_kind is null or p_kind not in ('checkpoint', 'named') then
    raise exception 'run_of_show_bad_version_kind' using errcode = '22023';
  end if;

  v_snap := public.run_of_show_snapshot(p_sheet);
  if v_snap is null then
    raise exception 'run_of_show_not_found' using errcode = 'P0002';
  end if;

  update public.run_of_show_versions
     set summary = coalesce(summary, public.run_of_show_snapshot_diff(snapshot, v_snap)),
         ended = true
   where sheet_id = p_sheet and kind = 'session' and not ended;

  insert into public.run_of_show_versions (sheet_id, kind, label, reason, meta, snapshot, created_by)
  values (
    p_sheet,
    p_kind,
    case when p_kind = 'named' then btrim(p_label) end,
    case when p_kind = 'checkpoint' then p_reason end,
    coalesce(p_meta, '{}'::jsonb),
    v_snap,
    auth.uid())
  returning id into v_id;

  insert into public.run_of_show_version_artists (version_id, artist_id)
  select distinct v_id, x.artist_id::uuid
    from jsonb_array_elements(v_snap->'rows') r,
         jsonb_array_elements_text(r->'artist_ids') x(artist_id);

  perform set_config('showflow.ros_history_paused', p_sheet::text, true);
  return v_id;
end;
$$;

revoke all on function public.run_of_show_write_point(uuid, text, text, text, jsonb) from public, anon, authenticated;

-- ── Live stub (B1 replaces the body) ──────────────────────────────────────────
create or replace function public.run_of_show_is_live(p_sheet uuid)
returns boolean
language sql
stable
security definer
set search_path = public, pg_temp
as $$
  select false;
$$;

revoke all on function public.run_of_show_is_live(uuid) from public, anon;
grant execute on function public.run_of_show_is_live(uuid) to authenticated, service_role;

-- ── Hooks in the touch triggers ───────────────────────────────────────────────
-- Copied verbatim from 20261215150153_run_of_show_review_fixes.sql (the newest
-- definition), plus the run_of_show_open_session call right after the sheet lock.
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
    -- Version history: open or extend the edit session before this change lands.
    perform public.run_of_show_open_session(v_sheet);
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

-- Copied verbatim from 20261215150153_run_of_show_review_fixes.sql (the newest
-- definition), plus the run_of_show_open_session call right after the sheet lock.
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
      -- Version history: open or extend the edit session before this change lands.
      perform public.run_of_show_open_session(v_sheet);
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

-- ── Hook on the sheet's columns ───────────────────────────────────────────────
-- A column add, rename, hide, resize, move or remove is a sheet UPDATE: the UPDATE holds
-- the sheet row lock, and this BEFORE trigger sees the sheet without the change.
-- (The touch triggers' updated_at bump does not name these columns, so it never fires.)
create or replace function public.run_of_show_sheets_history()
returns trigger language plpgsql security definer set search_path = public, pg_temp as $$
begin
  perform public.run_of_show_open_session(new.id);
  return new;
end;
$$;

revoke all on function public.run_of_show_sheets_history() from public, anon, authenticated;

create trigger trg_run_of_show_history
  before update of columns, builtin_columns, column_order on public.run_of_show_sheets
  for each row
  when (old.columns is distinct from new.columns
        or old.builtin_columns is distinct from new.builtin_columns
        or old.column_order is distinct from new.column_order)
  execute function public.run_of_show_sheets_history();
