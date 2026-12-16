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
    -- Checked first so a multi-row statement does not fire the editors table's BEFORE
    -- triggers once per row for a row that is already there.
    if not exists (select 1 from public.run_of_show_version_editors e
                    where e.version_id = v_last.id and e.user_id = v_uid) then
      insert into public.run_of_show_version_editors (version_id, user_id)
      values (v_last.id, v_uid)
      on conflict do nothing;
    end if;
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


-- ═════════════════════════════════════════════════════════════════════════════
-- Task 2: save, list, preview and restore; checkpoints on copy and clear.
-- Every RPC below raises run_of_show_forbidden (42501) unless the caller can edit the
-- run of show of the sheet's org; an unknown sheet or version is refused the same way,
-- so ids from another org reveal nothing.
-- ═════════════════════════════════════════════════════════════════════════════

-- ── Snapshot with only the artists that still resolve ─────────────────────────
-- Drops artist ids that are no longer an artist of p_org (an artist removed by a bulk
-- delete, delete_org or wipe_demo_org, which skip the snapshot scrub). Used by preview
-- and restore, so neither ever shows or links an artist that is gone.
create or replace function public.run_of_show_resolve_snapshot(p_snap jsonb, p_org uuid)
returns jsonb
language sql
stable
security definer
set search_path = public, pg_temp
as $$
  select case when p_snap is null then null else
    jsonb_set(p_snap, '{rows}', coalesce((
      select jsonb_agg(
               case when jsonb_array_length(coalesce(r->'artist_ids', '[]'::jsonb)) = 0 then r else
               jsonb_set(r, '{artist_ids}', coalesce((
                 select jsonb_agg(x.artist_id order by x.artist_id::uuid)
                   from jsonb_array_elements_text(coalesce(r->'artist_ids', '[]'::jsonb)) x(artist_id)
                  where exists (select 1 from public.artists a
                                 where a.id = x.artist_id::uuid and a.org_id = p_org)), '[]'::jsonb))
               end
               order by t.ord)
        from jsonb_array_elements(coalesce(p_snap->'rows', '[]'::jsonb)) with ordinality t(r, ord)), '[]'::jsonb))
  end;
$$;

revoke all on function public.run_of_show_resolve_snapshot(jsonb, uuid) from public, anon, authenticated;

-- ── The state an entry restores ───────────────────────────────────────────────
-- A session restores the state after it: the next entry's snapshot. The newest session
-- has none (its "after" is the sheet as it is). A checkpoint or named version restores
-- its own snapshot, except when it is the newest entry and equals the sheet (nothing
-- happened after it). NULL means "nothing to restore". Raw snapshot, not resolved.
-- Entries order by (created_at, id), the same order the session hook and the list use.
create or replace function public.run_of_show_version_target(p_version uuid)
returns jsonb
language plpgsql
stable
security definer
set search_path = public, pg_temp
as $$
declare
  v record;
  v_next jsonb;
begin
  select id, sheet_id, kind, snapshot, created_at into v
    from public.run_of_show_versions where id = p_version;
  if not found then
    return null;
  end if;

  select n.snapshot into v_next
    from public.run_of_show_versions n
   where n.sheet_id = v.sheet_id
     and (n.created_at, n.id) > (v.created_at, v.id)
   order by n.created_at, n.id
   limit 1;

  if v.kind = 'session' then
    return v_next;
  end if;
  if v_next is null and v.snapshot = public.run_of_show_snapshot(v.sheet_id) then
    return null;
  end if;
  return v.snapshot;
end;
$$;

revoke all on function public.run_of_show_version_target(uuid) from public, anon, authenticated;

-- ── Checkpoint entry point for the SECURITY INVOKER writers ───────────────────
-- copy_run_of_show and clear_run_of_show run as the caller (their RLS-based gates rely
-- on it), and run_of_show_write_point is closed to authenticated. This is the one door
-- they use: it checks the right, allows only their reasons, takes the sheet lock (a
-- no-op for a caller that holds it already; sheet only is safe because it writes no
-- rows) and writes the checkpoint. Called on its own it can only add a checkpoint of
-- the sheet as it is, which an editor could do with Save version anyway.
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
  else
    raise exception 'run_of_show_bad_checkpoint' using errcode = '22023';
  end if;
  perform 1 from public.run_of_show_sheets s where s.id = p_sheet for no key update;
  return public.run_of_show_write_point(p_sheet, 'checkpoint', p_reason, null, v_meta);
end;
$$;

revoke all on function public.run_of_show_checkpoint(uuid, text, uuid) from public, anon;
grant execute on function public.run_of_show_checkpoint(uuid, text, uuid) to authenticated, service_role;

-- ── Save version ──────────────────────────────────────────────────────────────
create or replace function public.save_run_of_show_version(p_sheet uuid, p_label text)
returns uuid
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
  v_org uuid;
  v_label text := btrim(p_label);
begin
  select s.org_id into v_org from public.run_of_show_sheets s where s.id = p_sheet;
  if v_org is null or not public.can_edit_run_of_show(v_org) then
    raise exception 'run_of_show_forbidden' using errcode = '42501';
  end if;
  if v_label is null or char_length(v_label) not between 1 and 80 then
    raise exception 'run_of_show_version_label'
      using errcode = '22023', hint = 'A version name has 1 to 80 characters.';
  end if;
  -- No row writes, so the sheet lock alone keeps the documented order.
  perform 1 from public.run_of_show_sheets s where s.id = p_sheet for no key update;
  return public.run_of_show_write_point(p_sheet, 'named', null, v_label, '{}'::jsonb);
end;
$$;

revoke all on function public.save_run_of_show_version(uuid, text) from public, anon;
grant execute on function public.save_run_of_show_version(uuid, text) to authenticated, service_role;

-- ── List ──────────────────────────────────────────────────────────────────────
-- Newest first, at most 200 (the UI notes when exactly 200 come back). The newest
-- session's summary is computed here against the sheet and never stored; every other
-- session's summary was filled when the next entry began. Names come from
-- profiles.display_name, as list_org_members reads them; no profile, or an empty name,
-- gives null (the UI says "Someone"). editor_names is ordered by name, nulls last.
create or replace function public.list_run_of_show_versions(p_sheet uuid)
returns table(
  id uuid, kind text, label text, reason text, meta jsonb, summary jsonb,
  created_at timestamptz, last_edit_at timestamptz, created_by_name text,
  editor_names text[], has_after boolean)
language plpgsql
stable
security definer
set search_path = public, pg_temp
as $$
declare
  v_org uuid;
  v_current jsonb;
begin
  select s.org_id into v_org from public.run_of_show_sheets s where s.id = p_sheet;
  if v_org is null or not public.can_edit_run_of_show(v_org) then
    raise exception 'run_of_show_forbidden' using errcode = '42501';
  end if;
  v_current := public.run_of_show_snapshot(p_sheet);

  return query
  with entries as (
    select v.*, row_number() over (order by v.created_at desc, v.id desc) as rn
      from public.run_of_show_versions v
     where v.sheet_id = p_sheet
     order by v.created_at desc, v.id desc
     limit 200
  )
  select e.id,
         e.kind,
         e.label,
         e.reason,
         e.meta,
         case when e.rn = 1 and e.kind = 'session'
              then public.run_of_show_snapshot_diff(e.snapshot, v_current)
              else e.summary end,
         e.created_at,
         e.last_edit_at,
         nullif(btrim(p.display_name), ''),
         case when e.kind = 'session' then coalesce((
           select array_agg(nullif(btrim(ep.display_name), '') order by nullif(btrim(ep.display_name), '') nulls last, ed.user_id)
             from public.run_of_show_version_editors ed
             left join public.profiles ep on ep.user_id = ed.user_id
            where ed.version_id = e.id), '{}'::text[])
         else '{}'::text[] end,
         case when e.rn <= 20
              then coalesce(tg.resolved is not null and tg.resolved <> v_current, false)
              else tg.raw is not null end
    from entries e
    -- has_after is true exactly when restore would succeed: the resolved target exists
    -- and differs from the sheet as it is (v_current is computed once, above).
    -- Speed: that exact check (resolve + compare) runs only for the newest 20 entries.
    -- For older entries has_after is just "the target exists"; if such an old entry
    -- happens to equal the current sheet, restore still refuses it with
    -- run_of_show_version_is_current, which the UI maps to friendly copy.
    cross join lateral (
      select t.raw,
             case when e.rn <= 20 then public.run_of_show_resolve_snapshot(t.raw, v_org) end as resolved
        from (select public.run_of_show_version_target(e.id) as raw) t
    ) tg
    left join public.profiles p on p.user_id = e.created_by
   order by e.rn;
end;
$$;

revoke all on function public.list_run_of_show_versions(uuid) from public, anon;
grant execute on function public.list_run_of_show_versions(uuid) to authenticated, service_role;

-- ── Preview ───────────────────────────────────────────────────────────────────
-- {snapshot, artist_names: [{id, name}]}: the state the entry restores (see
-- run_of_show_version_target), with artists that no longer resolve dropped, and the
-- names of the ones that do (ordered by name). NULL when there is nothing to restore.
create or replace function public.get_run_of_show_version_state(p_version uuid)
returns jsonb
language plpgsql
stable
security definer
set search_path = public, pg_temp
as $$
declare
  v_org uuid;
  v_snap jsonb;
begin
  select v.org_id into v_org from public.run_of_show_versions v where v.id = p_version;
  if v_org is null or not public.can_edit_run_of_show(v_org) then
    raise exception 'run_of_show_forbidden' using errcode = '42501';
  end if;

  v_snap := public.run_of_show_resolve_snapshot(public.run_of_show_version_target(p_version), v_org);
  if v_snap is null then
    return null;
  end if;

  return jsonb_build_object(
    'snapshot', v_snap,
    'artist_names', coalesce((
      select jsonb_agg(jsonb_build_object('id', a.id, 'name', a.name) order by a.name, a.id)
        from public.artists a
       where a.org_id = v_org
         and a.id in (select distinct x::uuid
                        from jsonb_array_elements(v_snap->'rows') r,
                             jsonb_array_elements_text(r->'artist_ids') x)), '[]'::jsonb));
end;
$$;

revoke all on function public.get_run_of_show_version_state(uuid) from public, anon;
grant execute on function public.get_run_of_show_version_state(uuid) to authenticated, service_role;

-- ── Restore ───────────────────────────────────────────────────────────────────
-- Locks first (rows ascending id FOR NO KEY UPDATE, then their links, then the sheet),
-- then resolves the target under them, so a concurrent edit cannot change which entry
-- is newest between the check and the write. Refuses the current state and a live
-- sheet. Writes a before_restore checkpoint (which also pauses the session hook for the
-- rest of the transaction), then replaces columns, rows (with the snapshot's ids and
-- positions) and links (only artists of the org that still exist). meta.at is the time
-- of the state restored: a session's last edit, otherwise the entry's created_at.
-- live_notes_column (B1) is not merged yet: B1 adds it here (a key no longer among the
-- columns becomes null).
create or replace function public.restore_run_of_show_version(p_version uuid)
returns void
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
  v record;
  v_target jsonb;
begin
  select ver.sheet_id, ver.org_id, ver.kind, ver.created_at, ver.last_edit_at into v
    from public.run_of_show_versions ver where ver.id = p_version;
  if not found or not public.can_edit_run_of_show(v.org_id) then
    raise exception 'run_of_show_forbidden' using errcode = '42501';
  end if;

  -- 1. Locks, in the documented order.
  perform 1
     from public.run_of_show_rows r
    where r.sheet_id = v.sheet_id
    order by r.id
      for no key update;
  perform 1
     from public.run_of_show_row_artists ra
     join public.run_of_show_rows r on r.id = ra.row_id
    where r.sheet_id = v.sheet_id
    order by ra.id
      for update of ra;
  perform 1 from public.run_of_show_sheets s where s.id = v.sheet_id for no key update;
  if not found then
    raise exception 'run_of_show_forbidden' using errcode = '42501';
  end if;

  -- A concurrent prune can delete the version between the first read and the locks.
  -- Not reachable from a single-transaction test (the lock wait cannot be interleaved).
  perform 1 from public.run_of_show_versions ver where ver.id = p_version;
  if not found then
    raise exception 'run_of_show_version_not_found' using errcode = 'P0002';
  end if;

  -- 2. The target, resolved under the locks.
  v_target := public.run_of_show_resolve_snapshot(public.run_of_show_version_target(p_version), v.org_id);
  if v_target is null or v_target = public.run_of_show_snapshot(v.sheet_id) then
    raise exception 'run_of_show_version_is_current' using errcode = 'P0001';
  end if;
  if public.run_of_show_is_live(v.sheet_id) then
    raise exception 'run_of_show_live' using errcode = 'P0001';
  end if;

  -- 3. The checkpoint (the undo of this restore).
  perform public.run_of_show_write_point(
    v.sheet_id, 'checkpoint', 'before_restore', null,
    jsonb_build_object(
      'version_id', p_version,
      'at', case when v.kind = 'session' then v.last_edit_at else v.created_at end));

  -- 4. Replace. Rows go first (their links cascade), so the column update below and the
  --    inserts never meet the rows being replaced.
  delete from public.run_of_show_rows where sheet_id = v.sheet_id;

  update public.run_of_show_sheets
     set columns = v_target->'columns',
         builtin_columns = coalesce(v_target->'builtin_columns', '{}'::jsonb),
         column_order = coalesce(v_target->'column_order', '[]'::jsonb)
   where id = v.sheet_id;

  insert into public.run_of_show_rows (id, sheet_id, position, kind, title, duration_seconds, timed, cells)
  select x.id, v.sheet_id, x.position, x.kind, coalesce(x.title, ''), x.duration_seconds,
         coalesce(x.timed, true), coalesce(x.cells, '{}'::jsonb)
    from jsonb_to_recordset(v_target->'rows')
         as x(id uuid, position int, kind text, title text, duration_seconds int, timed boolean, cells jsonb)
   order by x.position;

  -- A separate statement: the link triggers look the row up, and rows inserted by the
  -- same statement would be invisible to them. The ids are already resolved to artists
  -- of the org that exist.
  insert into public.run_of_show_row_artists (row_id, artist_id)
  select x.id, a.artist_id::uuid
    from jsonb_to_recordset(v_target->'rows') as x(id uuid, artist_ids jsonb)
    cross join lateral jsonb_array_elements_text(coalesce(x.artist_ids, '[]'::jsonb)) as a(artist_id)
  on conflict (row_id, artist_id) do nothing;
end;
$$;

revoke all on function public.restore_run_of_show_version(uuid) from public, anon;
grant execute on function public.restore_run_of_show_version(uuid) to authenticated, service_role;

-- ── clear_run_of_show: checkpoint before the rows go ──────────────────────────
-- Verbatim from 20261215154053_run_of_show_editor.sql (the newest definition), plus the
-- before_clear checkpoint after the locks and before the delete, skipped when the sheet
-- has no rows. SECURITY INVOKER as before, so it goes through run_of_show_checkpoint.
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

-- ── copy_run_of_show: checkpoint before the target is overwritten ─────────────
-- Verbatim from 20261216200000_run_of_show_builtin_columns.sql (the newest definition),
-- plus the before_copy checkpoint (meta: source_sheet_id, source_date) after the locks
-- and before the first write to the target.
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

-- ═════════════════════════════════════════════════════════════════════════════
-- Task 3: personal data and retention.
-- ═════════════════════════════════════════════════════════════════════════════

-- ── Artist delete: scrub the id from every snapshot that holds it ────────────
-- run_of_show_version_artists (no FK) names the versions to rewrite, so the scrub touches
-- only those. AFTER DELETE, and named after the RI_ConstraintTrigger_* triggers, so it
-- runs after the cascade through run_of_show_row_artists: when a signed-in user deletes a
-- linked artist, that cascade opens (or extends) a session in the same transaction whose
-- snapshot still holds the id, and this scrub catches it too.
-- Only `snapshot` changes (under the version row lock; an UPDATE that waits re-reads the
-- newer row, so a concurrent last_edit_at bump is not lost). Summaries hold counts only.
-- The bulk deleters (delete_org, wipe_demo_org) set showflow.bulk_delete and skip it: the
-- org's versions go with the org, and preview and restore drop ids that no longer resolve
-- (run_of_show_resolve_snapshot).
create or replace function public.scrub_run_of_show_version_artist()
returns trigger
language plpgsql
security definer
set search_path = public, pg_temp
as $$
begin
  if coalesce(current_setting('showflow.bulk_delete', true), '') = 'on' then
    return old;
  end if;

  update public.run_of_show_versions v
     set snapshot = jsonb_set(v.snapshot, '{rows}', coalesce((
           select jsonb_agg(
                    case when jsonb_typeof(r->'artist_ids') = 'array' and r->'artist_ids' ? old.id::text
                         then jsonb_set(r, '{artist_ids}', (r->'artist_ids') - old.id::text)
                         else r end
                    order by t.ord)
             from jsonb_array_elements(coalesce(v.snapshot->'rows', '[]'::jsonb)) with ordinality t(r, ord)),
           '[]'::jsonb))
   where v.id in (select va.version_id from public.run_of_show_version_artists va
                   where va.artist_id = old.id);

  delete from public.run_of_show_version_artists where artist_id = old.id;
  return old;
end;
$$;

revoke all on function public.scrub_run_of_show_version_artist() from public, anon, authenticated;

create trigger trg_scrub_run_of_show_version_artist
  after delete on public.artists
  for each row execute function public.scrub_run_of_show_version_artist();

-- ── _anonymize_user_data: versions lose their author, editor rows go ──────────
-- Copied verbatim from 20261203120400_sample_seat_privacy.sql (the newest definition),
-- plus the two run_of_show_version lines.
CREATE OR REPLACE FUNCTION public._anonymize_user_data(p_user uuid)
 RETURNS void
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
declare
  v_email text;
  v_prev text := coalesce(current_setting('showflow.sample_write', true), 'off');
begin
  select lower(email) into v_email from auth.users where id = p_user;

  delete from public.blocked_dates
    where artist_id in (select id from public.artists where user_id = p_user);

  update public.artists
    set name = 'Deleted artist', email = null, phone = null, bio = null, user_id = null
    where user_id = p_user;

  -- chat_messages.user_id is NOT NULL; delete the user's messages rather than nulling.
  delete from public.chat_messages where user_id = p_user;

  update public.booking_audit_log set performed_by = null where performed_by = p_user;
  update public.hire_order_signatures set signer_user_id = null where signer_user_id = p_user;
  update public.hire_orders set created_by = null where created_by = p_user;
  update public.run_of_show_versions set created_by = null where created_by = p_user;
  delete from public.run_of_show_version_editors where user_id = p_user;

  delete from public.notifications where user_id = p_user;
  delete from public.notification_preferences where user_id = p_user;
  -- Sample: remove the user's sample seats with the write switch on.
  perform set_config('showflow.sample_write', 'on', true);
  delete from public.org_memberships where user_id = p_user and sample_until is not null;
  perform set_config('showflow.sample_write', v_prev, true);
  delete from public.org_memberships where user_id = p_user;
  delete from public.org_invitations
    where lower(email) = (select lower(email) from auth.users where id = p_user);
  delete from public.profiles where user_id = p_user;

  if v_email is not null then
    update public.email_send_log set recipient_email = '[anonymized]'
      where lower(recipient_email) = v_email;
    delete from public.email_unsubscribe_tokens where lower(email) = v_email;
  end if;
end;
$function$;
revoke all on function public._anonymize_user_data(uuid) from public, anon, authenticated;

-- ── export_my_data: the versions the user created (no snapshots) ──────────────
-- Copied verbatim from 20260622205426_gdpr_review_fixes.sql (the newest definition),
-- plus the run_of_show_versions key.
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
                          from public.run_of_show_versions v where v.created_by = v_uid), '[]'::jsonb)
  ) into v_result;
  return v_result;
end;
$$;
revoke all on function public.export_my_data() from public, anon;
grant execute on function public.export_my_data() to authenticated;

-- ── Nightly prune: sessions 90 days after their last edit ─────────────────────
-- Checkpoints and named versions stay as long as the sheet (they cascade with it).
-- Sessions never overlap on a sheet, so an older session's last edit is never later than
-- a newer one's: the prune removes the oldest sessions first and a kept session never
-- loses its successor. Side rows cascade. Idempotent: unschedule first.
DO $$
BEGIN
  PERFORM cron.unschedule(jobname)
  FROM cron.job
  WHERE jobname = 'prune-run-of-show-versions';
EXCEPTION WHEN OTHERS THEN NULL;
END $$;

-- Nightly at 03:23 (no overlap with the on-the-hour jobs or the 03:41 sample reseed).
SELECT cron.schedule(
  'prune-run-of-show-versions',
  '23 3 * * *',
  $$ delete from public.run_of_show_versions where kind = 'session' and last_edit_at < now() - interval '90 days' $$
);
