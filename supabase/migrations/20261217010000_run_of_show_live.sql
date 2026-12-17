-- Run of show live show calling, B1 (plan docs/superpowers/plans/2026-12-16-run-of-show-live.md,
-- Task 2; spec docs/superpowers/specs/2026-12-16-run-of-show-phase-2-design.md, "Live show").
-- On top of 20261216170000_run_of_show_timed.sql (A0), 20261216200000 (A1, built-in
-- columns), 20261216220000/20261216220100 (A2, share link columns), 20261216230000 and
-- 20261216231500 (C1, version history) and 20261217000000 (C2/C3, templates and segments);
-- timestamped after them because production applied them first (this file was first
-- written as 20261216233000 and renamed when C2/C3 shipped ahead of it). Existing
-- migrations are never edited, everything below adds or redefines.
--
--   1. run_of_show_sheets.live_notes_column: the department column shown while calling
--      ("Show while calling"). A BEFORE trigger nulls it when its key leaves columns, so
--      remove_run_of_show_column and set_run_of_show_columns need no change. Hiding the
--      column keeps it. Only department columns qualify: since A1 the built-in keys
--      (time, duration, title, artists) live in builtin_columns and are refused in
--      columns, so neither the trigger nor the setter ever accepts one.
--   2. run_of_show_live: one row per sheet, the live state. Written only by the RPCs
--      below (SECURITY DEFINER); admins and producers of the org read it. In realtime so
--      clients follow it (filtered by sheet_id).
--      run_of_show_live_log: one row per play of a row. A row played twice (Back) has
--      two entries; its actual length is the sum (Decision 5). Not in realtime.
--   3. Private helpers (state json, gates, log open and close, neighbour selection).
--   4. The reads: run_of_show_live_state and run_of_show_is_live.
--   5. The calls: start, step, pause, resume, end and take over, and
--      set_run_of_show_live_notes_column.
--   6. copy_run_of_show (C1's body in 20261216230000, itself A1's plus the before_copy
--      checkpoint) carries live_notes_column.
--   7. C1's run_of_show_snapshot, restore_run_of_show_version and trg_run_of_show_history
--      carry live_notes_column.
--   8. export_my_data (C2/C3's body from 20261217000000) adds the live states the user
--      is the caller of.
--
-- Templates and segments (C2/C3, 20261217000000) run before this file and redefine none
-- of the functions below; C2/C3 redefines run_of_show_checkpoint (adding
-- before_template), which copy_run_of_show here calls with the unchanged before_copy
-- branch, and export_my_data, which section 8 takes as its base. Their new columns:
--   * run_of_show_sheets.copied_from_template_id is not carried by copy_run_of_show,
--     snapshot or restore (as in C2/C3, which left those bodies alone): copy sets
--     copied_from_sheet_id and trg_run_of_show_sheet_provenance clears the template link.
--   * run_of_show_rows.source_segment_id is not carried either (as in C2/C3): a copied or
--     restored row is no longer the untouched library copy, so it drops the tag.
--   * copy_run_of_show_from_template sets columns only; trg_run_of_show_live_notes_column
--     then keeps the target's live_notes_column when its key is among the template's
--     columns and nulls it otherwise. Templates do not store a notes column.
--   * copy_run_of_show_from_template and insert_run_of_show_segment take the editor lock
--     order (rows, links, sheet; FOR NO KEY UPDATE), and the segment insert's position
--     shift takes FOR UPDATE on the moved rows, like insert_run_of_show_row. Against the
--     live calls below they behave as a copy with replace and an insert that moves rows:
--     a live call waits for them at step 2 or refuses with busy at steps 4 and 5, and
--     never holds what they wait for. save_run_of_show_template and
--     save_run_of_show_segment hold the sheet FOR SHARE, which conflicts only with the
--     start's FOR NO KEY UPDATE SKIP LOCKED (busy), never with KEY SHARE.
--
-- Rules (plan decisions):
--   * Callable row: kind = 'item' and timed (A0). Next and Back skip everything else and
--     follow today's position order. With no current row (deleted while live), Next goes
--     to the first callable row this run has not played and Back to the last played
--     callable row still on the sheet, mirroring neighbourRowId in
--     src/lib/runOfShow/live.ts.
--   * planned_start_at is fixed at Go live: the session's time on the show date in
--     Europe/Berlin when the date is today in Berlin, else the moment of Go live
--     (Decisions 2 and 10).
--   * Every call but start carries p_expected_seq. A seq other than step_seq returns
--     stale; then a state that does not fit returns not_live; then a caller other than
--     caller_user_id returns not_caller (take over skips that last check). Refusals
--     change nothing and return the current state. Every change bumps step_seq.
--   * Paused: Next and Back step and stay paused, the closing log row gets the paused
--     span; End adds it the same way (Decision 9).
--   * A run with keep_times false deletes its log at End (Decision 6).
--   * Abandoned (Decision 11): live or paused with last_activity_at over 12 hours old.
--     run_of_show_is_live is false for it, every call but start returns not_live, and
--     start treats it as ended (closes its open log row at last_activity_at, deletes its
--     log when it did not keep its times). last_activity_at is written only by start,
--     step, pause, resume and take over.
--   * The caller's name is never stored: the state joins profiles.display_name at read
--     time (Decision 8). caller_user_id is set null when the account is deleted.
--
-- Lock order. A delete takes its row (or sheet) FOR UPDATE first and only then, in its
-- FK actions, the live row and the log rows. So every call (run_of_show_live_lock) takes
-- what a delete takes first BEFORE the live row, and never waits on a row while holding
-- the live row:
--   1. the sheet FOR KEY SHARE (a sheet or date delete waits here, or the call waits for
--      it and then finds no sheet: 42501);
--   2. the current row FOR KEY SHARE (a delete of it, a clear or a copy with replace
--      waits here, or the call waits for it to finish and set current_row_id null). The
--      open log row belongs to the current row, so no delete touches it while we hold it;
--   3. the live row FOR UPDATE;
--   4. the target row (start, step): picked first WITHOUT a lock, then that exact row
--      locked FOR KEY SHARE SKIP LOCKED (run_of_show_live_lock_target). position is a
--      key column (unique (sheet_id, position)), so a reorder or an insert that moves
--      rows takes FOR UPDATE on every moved row, and a delete takes FOR UPDATE on its
--      row. Either conflicts with KEY SHARE. Skipping locked rows in the pick itself
--      would silently pass over a moved row and land on the wrong cue (or no_next), so
--      instead a locked target refuses the call with busy and changes nothing; the
--      client retries once. Never waited on: a reorder can itself wait on this call's
--      KEY SHARE of the current row (step 2), so waiting here could deadlock. On retry a
--      deleted row is gone and the pick moves on. Edits that leave position alone take
--      FOR NO KEY UPDATE, which does not conflict with KEY SHARE, so they never cause busy.
--   5. start only, after the target: the sheet again, FOR NO KEY UPDATE SKIP LOCKED,
--      then the before_live checkpoint (run_of_show_write_point). C1 writes version rows
--      only under that lock, taken after an editor's rows and links (rows, links, sheet,
--      then the version rows). Waiting for it here could deadlock: an editor that holds
--      it (a restore, clear or copy with replace, a row delete or reorder) can go on to
--      need FOR UPDATE on the current row, on which this call holds KEY SHARE (step 2),
--      or the live row (the FK action of a delete), which this call holds (step 3). The
--      checkpoint cannot move before step 1 either: it would hold the open session's
--      version row while waiting for step 2, and an editor that deletes the current row
--      takes that row first and the version row next. So the lock is tried, never waited
--      on: a locked sheet returns busy and changes nothing, like a locked target. Once
--      held, the version rows wait on nothing this call does not already exclude (only
--      the nightly prune, which holds no other lock, can touch them).
--      This relies on run_of_show_write_point taking no lock of its own (C1's header);
--      this file only calls it. A redefinition that made it lock or wait (Lane C's
--      PR #436 redefines it) must keep that, or this step needs another look.
-- The FK checks of the writes that follow need only KEY SHARE locks on the sheet and the
-- current and target rows, which the call already holds. The editor RPCs take FOR NO KEY
-- UPDATE on rows and the sheet, which never conflicts with KEY SHARE, and never touch the
-- live row. Step 2 reads current_row_id before step 3 locks the live row; it can change
-- in between only to null (a delete) or through start or step, and both bump step_seq,
-- so the call is then refused (stale, already_live) and writes nothing.
--
-- Version history (C1, 20261216230000_run_of_show_history.sql, applied first): this file
-- replaces C1's run_of_show_is_live stub with the real body (section 4), calls
-- run_of_show_write_point from start_run_of_show_live (section 5), carries C1's
-- before_copy checkpoint in copy_run_of_show (section 6) and adds live_notes_column to
-- C1's snapshot, restore and column trigger (section 7).

-- ── 1. live_notes_column ──────────────────────────────────────────────────────
alter table public.run_of_show_sheets
  add column live_notes_column text null;

create or replace function public.run_of_show_live_notes_column_guard()
returns trigger
language plpgsql
set search_path = public
as $$
begin
  if new.live_notes_column is not null
     and not exists (
       select 1 from jsonb_array_elements(new.columns) c where c->>'key' = new.live_notes_column
     ) then
    new.live_notes_column := null;
  end if;
  return new;
end;
$$;

revoke all on function public.run_of_show_live_notes_column_guard() from public, anon, authenticated;

drop trigger if exists trg_run_of_show_live_notes_column on public.run_of_show_sheets;
create trigger trg_run_of_show_live_notes_column
  before insert or update of columns, live_notes_column on public.run_of_show_sheets
  for each row execute function public.run_of_show_live_notes_column_guard();

-- ── 2. Tables ─────────────────────────────────────────────────────────────────
create table public.run_of_show_live (
  sheet_id uuid primary key references public.run_of_show_sheets(id) on delete cascade,
  org_id uuid not null references public.organizations(id) on delete cascade,
  state text not null default 'idle' check (state in ('idle', 'live', 'paused', 'ended')),
  current_row_id uuid references public.run_of_show_rows(id) on delete set null,
  current_started_at timestamptz,
  paused_at timestamptz,
  paused_seconds int not null default 0 check (paused_seconds >= 0),
  show_started_at timestamptz,
  planned_start_at timestamptz,
  ended_at timestamptz,
  caller_user_id uuid references auth.users(id) on delete set null,
  step_seq int not null default 0,
  keep_times boolean not null default true,
  run_id uuid,
  session smallint check (session between 1 and 3),
  last_activity_at timestamptz,
  updated_at timestamptz not null default now()
);

create table public.run_of_show_live_log (
  id uuid primary key default gen_random_uuid(),
  run_id uuid not null,
  sheet_id uuid not null references public.run_of_show_sheets(id) on delete cascade,
  org_id uuid not null references public.organizations(id) on delete cascade,
  row_id uuid references public.run_of_show_rows(id) on delete set null,
  title text not null,
  planned_seconds int not null,
  started_at timestamptz not null,
  ended_at timestamptz,
  paused_seconds int not null default 0 check (paused_seconds >= 0)
);

create index run_of_show_live_log_sheet_run_idx
  on public.run_of_show_live_log (sheet_id, run_id, started_at);
-- The FK actions on a row delete look these up.
create index run_of_show_live_log_row_idx on public.run_of_show_live_log (row_id);
create index run_of_show_live_current_row_idx on public.run_of_show_live (current_row_id);

-- ── org_id derivation (from the sheet, on INSERT and any UPDATE of the key) ────
create or replace function public.derive_org_id_for_run_of_show_live()
returns trigger language plpgsql security definer set search_path = public as $$
declare
  v_org uuid;
begin
  select org_id into v_org from public.run_of_show_sheets where id = new.sheet_id;
  if tg_op = 'UPDATE' and v_org is distinct from old.org_id then
    raise exception '% for sheet % cannot be reparented across organizations (% -> %)',
      tg_table_name, new.sheet_id, old.org_id, v_org;
  end if;
  new.org_id := v_org;
  return new;
end;
$$;

revoke all on function public.derive_org_id_for_run_of_show_live() from public, anon, authenticated;

create trigger trg_derive_org_id
  before insert or update of sheet_id, org_id on public.run_of_show_live
  for each row execute function public.derive_org_id_for_run_of_show_live();

create trigger trg_derive_org_id
  before insert or update of sheet_id, org_id on public.run_of_show_live_log
  for each row execute function public.derive_org_id_for_run_of_show_live();

create trigger update_run_of_show_live_updated_at
  before update on public.run_of_show_live
  for each row execute function public.update_updated_at_column();

-- ── RLS: read only, admin and producer of the org ─────────────────────────────
alter table public.run_of_show_live enable row level security;
alter table public.run_of_show_live_log enable row level security;

create policy "Admins and producers read run of show live"
  on public.run_of_show_live for select to authenticated
  using (public.has_org_role(auth.uid(), org_id, 'admin')
      or public.has_org_role(auth.uid(), org_id, 'producer'));

create policy "Admins and producers read run of show live log"
  on public.run_of_show_live_log for select to authenticated
  using (public.has_org_role(auth.uid(), org_id, 'admin')
      or public.has_org_role(auth.uid(), org_id, 'producer'));

-- No write for anyone but the RPCs below (and the service role).
revoke all on public.run_of_show_live from anon, authenticated;
revoke all on public.run_of_show_live_log from anon, authenticated;
grant select on public.run_of_show_live to authenticated;
grant select on public.run_of_show_live_log to authenticated;
grant all on public.run_of_show_live to service_role;
grant all on public.run_of_show_live_log to service_role;

-- RESTRICTIVE cross-org isolation and the sample read-only guard, as in 20261215132624.
do $$
declare
  t text;
begin
  foreach t in array array['run_of_show_live','run_of_show_live_log'] loop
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

-- Clients follow the live row (INSERT and UPDATE, filtered by sheet_id). The log is
-- read on demand.
alter publication supabase_realtime add table public.run_of_show_live;

-- ── 3. Private helpers (no grant to authenticated) ────────────────────────────
-- The state as snake_case json plus caller_name, or the idle default (no insert) when
-- the sheet has no live row yet.
create or replace function public.run_of_show_live_json(p_sheet uuid)
returns jsonb
language sql
stable
security definer
set search_path = public
as $$
  select coalesce(
    (select to_jsonb(l) || jsonb_build_object(
              'caller_name',
              (select p.display_name from public.profiles p where p.user_id = l.caller_user_id))
       from public.run_of_show_live l
      where l.sheet_id = p_sheet),
    (select to_jsonb(jsonb_populate_record(null::public.run_of_show_live, jsonb_build_object(
              'sheet_id', s.id, 'org_id', s.org_id, 'state', 'idle', 'paused_seconds', 0,
              'step_seq', 0, 'keep_times', true)))
            || jsonb_build_object('caller_name', null)
       from public.run_of_show_sheets s
      where s.id = p_sheet)
  );
$$;

create or replace function public.run_of_show_live_result(p_sheet uuid, p_ok boolean, p_reason text)
returns jsonb
language sql
stable
security definer
set search_path = public
as $$
  select jsonb_build_object(
    'ok', p_ok,
    'reason', p_reason,
    'state', public.run_of_show_live_json(p_sheet),
    'server_now', now()
  );
$$;

-- Read gate: admin or producer of the org (with or without the edit right), entitlement on.
create or replace function public.run_of_show_live_can_read(p_org uuid)
returns boolean
language sql
stable
security definer
set search_path = public
as $$
  select auth.uid() is not null
     and p_org is not null
     and public.is_org_member(auth.uid(), p_org)
     and public.is_feature_enabled(p_org, 'run_of_show')
     and (public.has_org_role(auth.uid(), p_org, 'admin')
          or public.has_org_role(auth.uid(), p_org, 'producer'));
$$;

-- Live or paused, and not abandoned (Decision 11).
create or replace function public.run_of_show_live_running(p_live public.run_of_show_live)
returns boolean
language sql
stable
set search_path = public
as $$
  select p_live.state in ('live', 'paused')
     and p_live.last_activity_at > now() - interval '12 hours';
$$;

-- The write gate, then the locks in the header's order: the sheet, the current row,
-- then the live row (created idle if missing). Every call below starts here.
create or replace function public.run_of_show_live_lock(p_sheet uuid)
returns public.run_of_show_live
language plpgsql
security definer
set search_path = public
as $$
declare
  v_org uuid;
  v_current uuid;
  v_live public.run_of_show_live;
begin
  select s.org_id into v_org
    from public.run_of_show_sheets s
   where s.id = p_sheet
     for key share;
  if v_org is null or not public.can_edit_run_of_show(v_org) then
    raise exception 'run_of_show_forbidden' using errcode = '42501';
  end if;
  insert into public.run_of_show_live (sheet_id, org_id)
  values (p_sheet, v_org)
  on conflict (sheet_id) do nothing;
  select l.current_row_id into v_current from public.run_of_show_live l where l.sheet_id = p_sheet;
  if v_current is not null then
    perform 1 from public.run_of_show_rows r where r.id = v_current for key share;
  end if;
  select * into v_live from public.run_of_show_live l where l.sheet_id = p_sheet for update;
  return v_live;
end;
$$;

-- stale, then not_live, then not_caller (when p_check_caller); null when the call may go on.
create or replace function public.run_of_show_live_refusal(
  p_live public.run_of_show_live, p_expected_seq int, p_check_caller boolean
)
returns text
language sql
stable
set search_path = public
as $$
  select case
    when p_expected_seq is null or p_expected_seq <> p_live.step_seq then 'stale'
    when not public.run_of_show_live_running(p_live) then 'not_live'
    when p_check_caller and p_live.caller_user_id is distinct from auth.uid() then 'not_caller'
  end;
$$;

-- Closes the run's open log row at p_at, adding the paused span when the run is paused.
create or replace function public.run_of_show_live_close_log(p_live public.run_of_show_live, p_at timestamptz)
returns void
language sql
security definer
set search_path = public
as $$
  update public.run_of_show_live_log g
     set ended_at = p_at,
         paused_seconds = g.paused_seconds + case
           when p_live.paused_at is null then 0
           else greatest(0, floor(extract(epoch from (p_at - p_live.paused_at))))::int
         end
   where g.sheet_id = p_live.sheet_id
     and g.run_id = p_live.run_id
     and g.ended_at is null;
$$;

-- Opens a log row for p_row, snapshotting its title and planned seconds.
create or replace function public.run_of_show_live_open_log(p_sheet uuid, p_run uuid, p_row uuid)
returns void
language sql
security definer
set search_path = public
as $$
  insert into public.run_of_show_live_log (run_id, sheet_id, row_id, title, planned_seconds, started_at)
  select p_run, p_sheet, r.id, r.title, coalesce(r.duration_seconds, 0), now()
    from public.run_of_show_rows r
   where r.id = p_row and r.sheet_id = p_sheet;
$$;

-- The next or previous callable row in today's position order (see the header). Picks
-- WITHOUT a lock; the caller then locks the exact row with run_of_show_live_lock_target
-- (see Lock order, step 4).
create or replace function public.run_of_show_live_neighbour(
  p_sheet uuid, p_current uuid, p_dir text, p_run uuid
)
returns uuid
language plpgsql
stable
security definer
set search_path = public
as $$
declare
  v_pos int;
  v_id uuid;
begin
  if p_current is not null then
    select r.position into v_pos
      from public.run_of_show_rows r
     where r.id = p_current and r.sheet_id = p_sheet;
  end if;

  if v_pos is null then
    if p_dir = 'next' then
      select r.id into v_id
        from public.run_of_show_rows r
       where r.sheet_id = p_sheet and r.kind = 'item' and r.timed
         and not exists (select 1 from public.run_of_show_live_log g
                          where g.sheet_id = p_sheet and g.run_id = p_run and g.row_id = r.id)
       order by r.position
       limit 1;
    else
      select r.id into v_id
        from public.run_of_show_rows r
       where r.sheet_id = p_sheet and r.kind = 'item' and r.timed
         and exists (select 1 from public.run_of_show_live_log g
                      where g.sheet_id = p_sheet and g.run_id = p_run and g.row_id = r.id)
       order by r.position desc
       limit 1;
    end if;
  elsif p_dir = 'next' then
    select r.id into v_id
      from public.run_of_show_rows r
     where r.sheet_id = p_sheet and r.kind = 'item' and r.timed and r.position > v_pos
     order by r.position
     limit 1;
  else
    select r.id into v_id
      from public.run_of_show_rows r
     where r.sheet_id = p_sheet and r.kind = 'item' and r.timed and r.position < v_pos
     order by r.position desc
     limit 1;
  end if;
  return v_id;
end;
$$;

-- Locks the picked target row FOR KEY SHARE, without waiting (see Lock order, step 4).
-- False when the row is locked by a reorder, an insert or a delete, or no longer a
-- callable row of the sheet: the caller then answers busy and changes nothing.
create or replace function public.run_of_show_live_lock_target(p_sheet uuid, p_row uuid)
returns boolean
language plpgsql
volatile
security definer
set search_path = public
as $$
begin
  perform 1
     from public.run_of_show_rows r
    where r.id = p_row and r.sheet_id = p_sheet and r.kind = 'item' and r.timed
      for key share skip locked;
  return found;
end;
$$;

revoke all on function public.run_of_show_live_json(uuid) from public, anon, authenticated;
revoke all on function public.run_of_show_live_result(uuid, boolean, text) from public, anon, authenticated;
revoke all on function public.run_of_show_live_can_read(uuid) from public, anon, authenticated;
revoke all on function public.run_of_show_live_running(public.run_of_show_live) from public, anon, authenticated;
revoke all on function public.run_of_show_live_lock(uuid) from public, anon, authenticated;
revoke all on function public.run_of_show_live_refusal(public.run_of_show_live, int, boolean) from public, anon, authenticated;
revoke all on function public.run_of_show_live_close_log(public.run_of_show_live, timestamptz) from public, anon, authenticated;
revoke all on function public.run_of_show_live_open_log(uuid, uuid, uuid) from public, anon, authenticated;
revoke all on function public.run_of_show_live_neighbour(uuid, uuid, text, uuid) from public, anon, authenticated;
revoke all on function public.run_of_show_live_lock_target(uuid, uuid) from public, anon, authenticated;

-- ── 4. Reads ──────────────────────────────────────────────────────────────────
-- The state (or the idle default, without inserting) plus server_now. 42501 unless the
-- caller is an admin or producer of the org and the entitlement is on.
create or replace function public.run_of_show_live_state(p_sheet uuid)
returns jsonb
language plpgsql
stable
security definer
set search_path = public
as $$
declare
  v_org uuid;
begin
  select s.org_id into v_org from public.run_of_show_sheets s where s.id = p_sheet;
  if not public.run_of_show_live_can_read(v_org) then
    raise exception 'run_of_show_forbidden' using errcode = '42501';
  end if;
  return public.run_of_show_live_result(p_sheet, true, null);
end;
$$;

-- True while live or paused and not abandoned. Same gate as run_of_show_live_state for a
-- signed-in caller; with no JWT subject (the service role, a cron or a direct database
-- session) it answers without the gate. auth.uid() survives SECURITY DEFINER, so C1's
-- restore, which runs for a signed-in editor, takes the gated path; that is harmless,
-- because can_edit_run_of_show implies run_of_show_live_can_read. The ungated path is
-- safe only because anon has no execute grant on this function (revoked below): keep it
-- that way, or an anonymous caller could probe any sheet.
create or replace function public.run_of_show_is_live(p_sheet uuid)
returns boolean
language plpgsql
stable
security definer
set search_path = public
as $$
declare
  v_org uuid;
begin
  if auth.uid() is not null then
    select s.org_id into v_org from public.run_of_show_sheets s where s.id = p_sheet;
    if not public.run_of_show_live_can_read(v_org) then
      raise exception 'run_of_show_forbidden' using errcode = '42501';
    end if;
  end if;
  return exists (
    select 1
      from public.run_of_show_live l
     where l.sheet_id = p_sheet
       and public.run_of_show_live_running(l)
  );
end;
$$;

-- ── 5. Calls ──────────────────────────────────────────────────────────────────
-- Go live. From idle, ended or an abandoned run: a new run_id on the first callable row,
-- the caller is the user. While live: already_live. No callable row: no_rows.
create or replace function public.start_run_of_show_live(
  p_sheet uuid, p_session smallint, p_keep_times boolean
)
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  v_live public.run_of_show_live;
  v_first uuid;
  v_date date;
  v_time time;
  v_planned timestamptz;
  v_run uuid := gen_random_uuid();
begin
  v_live := public.run_of_show_live_lock(p_sheet);
  if p_session is not null and p_session not between 1 and 3 then
    raise exception 'run_of_show_bad_session' using errcode = '22023';
  end if;
  if public.run_of_show_live_running(v_live) then
    return public.run_of_show_live_result(p_sheet, false, 'already_live');
  end if;

  -- Picked without a lock, then locked without waiting (see Lock order, step 4).
  select r.id into v_first
    from public.run_of_show_rows r
   where r.sheet_id = p_sheet and r.kind = 'item' and r.timed
   order by r.position
   limit 1;
  if v_first is null then
    return public.run_of_show_live_result(p_sheet, false, 'no_rows');
  end if;
  if not public.run_of_show_live_lock_target(p_sheet, v_first) then
    return public.run_of_show_live_result(p_sheet, false, 'busy');
  end if;

  -- Version history (C1): a before_live checkpoint of the sheet, so the running order as
  -- it was at Go live can be found and restored later. Version rows are written only
  -- under the sheet's FOR NO KEY UPDATE lock, which this call takes last and without
  -- waiting (see Lock order, step 5); an editor holding it makes this call busy, and the
  -- client retries once, as for a locked target.
  perform 1 from public.run_of_show_sheets s where s.id = p_sheet for no key update skip locked;
  if not found then
    return public.run_of_show_live_result(p_sheet, false, 'busy');
  end if;
  perform public.run_of_show_write_point(p_sheet, 'checkpoint', 'before_live', null, '{}'::jsonb);

  -- An abandoned run ends here, at its last activity.
  if v_live.state in ('live', 'paused') then
    perform public.run_of_show_live_close_log(v_live, v_live.last_activity_at);
    if not v_live.keep_times then
      delete from public.run_of_show_live_log g
       where g.sheet_id = p_sheet and g.run_id = v_live.run_id;
    end if;
  end if;

  select sd.date,
         case p_session when 1 then sd.session_1 when 2 then sd.session_2 when 3 then sd.session_3 end
    into v_date, v_time
    from public.run_of_show_sheets s
    join public.show_dates sd on sd.id = s.show_date_id
   where s.id = p_sheet;
  if v_date = (now() at time zone 'Europe/Berlin')::date and v_time is not null then
    v_planned := (v_date + v_time) at time zone 'Europe/Berlin';
  else
    v_planned := now();
  end if;

  update public.run_of_show_live l
     set state = 'live',
         run_id = v_run,
         current_row_id = v_first,
         current_started_at = now(),
         paused_at = null,
         paused_seconds = 0,
         show_started_at = now(),
         planned_start_at = v_planned,
         ended_at = null,
         caller_user_id = auth.uid(),
         step_seq = l.step_seq + 1,
         keep_times = coalesce(p_keep_times, true),
         session = p_session,
         last_activity_at = now()
   where l.sheet_id = p_sheet;
  perform public.run_of_show_live_open_log(p_sheet, v_run, v_first);
  return public.run_of_show_live_result(p_sheet, true, null);
end;
$$;

-- Next or Back. Closes the open log row and opens one for the neighbour; while paused
-- the new row starts paused at zero (Decision 9).
create or replace function public.step_run_of_show_live(p_sheet uuid, p_expected_seq int, p_dir text)
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  v_live public.run_of_show_live;
  v_reason text;
  v_target uuid;
begin
  v_live := public.run_of_show_live_lock(p_sheet);
  if p_dir is null or p_dir not in ('next', 'back') then
    raise exception 'run_of_show_bad_direction' using errcode = '22023';
  end if;
  v_reason := public.run_of_show_live_refusal(v_live, p_expected_seq, true);
  if v_reason is not null then
    return public.run_of_show_live_result(p_sheet, false, v_reason);
  end if;

  v_target := public.run_of_show_live_neighbour(p_sheet, v_live.current_row_id, p_dir, v_live.run_id);
  if v_target is null then
    return public.run_of_show_live_result(p_sheet, false,
      case p_dir when 'next' then 'no_next' else 'no_back' end);
  end if;
  if not public.run_of_show_live_lock_target(p_sheet, v_target) then
    return public.run_of_show_live_result(p_sheet, false, 'busy');
  end if;

  perform public.run_of_show_live_close_log(v_live, now());
  update public.run_of_show_live l
     set current_row_id = v_target,
         current_started_at = now(),
         paused_seconds = 0,
         paused_at = case when l.state = 'paused' then now() end,
         step_seq = l.step_seq + 1,
         last_activity_at = now()
   where l.sheet_id = p_sheet;
  perform public.run_of_show_live_open_log(p_sheet, v_live.run_id, v_target);
  return public.run_of_show_live_result(p_sheet, true, null);
end;
$$;

create or replace function public.pause_run_of_show_live(p_sheet uuid, p_expected_seq int)
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  v_live public.run_of_show_live;
  v_reason text;
begin
  v_live := public.run_of_show_live_lock(p_sheet);
  v_reason := public.run_of_show_live_refusal(v_live, p_expected_seq, true);
  if v_reason is null and v_live.state <> 'live' then
    v_reason := 'not_live';
  end if;
  if v_reason is not null then
    return public.run_of_show_live_result(p_sheet, false, v_reason);
  end if;

  update public.run_of_show_live l
     set state = 'paused',
         paused_at = now(),
         step_seq = l.step_seq + 1,
         last_activity_at = now()
   where l.sheet_id = p_sheet;
  return public.run_of_show_live_result(p_sheet, true, null);
end;
$$;

-- Adds the paused span to the live row and to the open log row.
create or replace function public.resume_run_of_show_live(p_sheet uuid, p_expected_seq int)
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  v_live public.run_of_show_live;
  v_reason text;
  v_span int;
begin
  v_live := public.run_of_show_live_lock(p_sheet);
  v_reason := public.run_of_show_live_refusal(v_live, p_expected_seq, true);
  if v_reason is null and v_live.state <> 'paused' then
    v_reason := 'not_live';
  end if;
  if v_reason is not null then
    return public.run_of_show_live_result(p_sheet, false, v_reason);
  end if;

  v_span := greatest(0, floor(extract(epoch from (now() - coalesce(v_live.paused_at, now())))))::int;
  update public.run_of_show_live l
     set state = 'live',
         paused_at = null,
         paused_seconds = l.paused_seconds + v_span,
         step_seq = l.step_seq + 1,
         last_activity_at = now()
   where l.sheet_id = p_sheet;
  update public.run_of_show_live_log g
     set paused_seconds = g.paused_seconds + v_span
   where g.sheet_id = p_sheet and g.run_id = v_live.run_id and g.ended_at is null;
  return public.run_of_show_live_result(p_sheet, true, null);
end;
$$;

-- End show. Closes the open log row (adding a paused span), and deletes the run's log
-- when it does not keep its times (Decision 6). Does not write last_activity_at.
create or replace function public.end_run_of_show_live(p_sheet uuid, p_expected_seq int)
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  v_live public.run_of_show_live;
  v_reason text;
begin
  v_live := public.run_of_show_live_lock(p_sheet);
  v_reason := public.run_of_show_live_refusal(v_live, p_expected_seq, true);
  if v_reason is not null then
    return public.run_of_show_live_result(p_sheet, false, v_reason);
  end if;

  perform public.run_of_show_live_close_log(v_live, now());
  update public.run_of_show_live l
     set state = 'ended',
         ended_at = now(),
         paused_at = null,
         current_row_id = null,
         current_started_at = null,
         step_seq = l.step_seq + 1
   where l.sheet_id = p_sheet;
  if not v_live.keep_times then
    delete from public.run_of_show_live_log g
     where g.sheet_id = p_sheet and g.run_id = v_live.run_id;
  end if;
  return public.run_of_show_live_result(p_sheet, true, null);
end;
$$;

-- Take over calling: any editor, any time while live or paused (Decision 3).
create or replace function public.take_over_run_of_show_live(p_sheet uuid, p_expected_seq int)
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  v_live public.run_of_show_live;
  v_reason text;
begin
  v_live := public.run_of_show_live_lock(p_sheet);
  v_reason := public.run_of_show_live_refusal(v_live, p_expected_seq, false);
  if v_reason is not null then
    return public.run_of_show_live_result(p_sheet, false, v_reason);
  end if;

  update public.run_of_show_live l
     set caller_user_id = auth.uid(),
         step_seq = l.step_seq + 1,
         last_activity_at = now()
   where l.sheet_id = p_sheet;
  return public.run_of_show_live_result(p_sheet, true, null);
end;
$$;

-- Show while calling: a visible department column of the sheet, or null. The sheet is
-- locked (FOR NO KEY UPDATE, like every column RPC) so the check and the write see the
-- same columns.
create or replace function public.set_run_of_show_live_notes_column(p_sheet uuid, p_key text)
returns void
language plpgsql
security definer
set search_path = public
as $$
declare
  v_org uuid;
  v_columns jsonb;
begin
  select s.org_id into v_org from public.run_of_show_sheets s where s.id = p_sheet;
  if v_org is null or not public.can_edit_run_of_show(v_org) then
    raise exception 'run_of_show_forbidden' using errcode = '42501';
  end if;
  select s.columns into v_columns
    from public.run_of_show_sheets s
   where s.id = p_sheet
   for no key update;
  if p_key is not null
     and not exists (
       select 1 from jsonb_array_elements(v_columns) c
        where c->>'key' = p_key and c->'visible' = 'true'::jsonb
     ) then
    raise exception 'run_of_show_unknown_column' using errcode = '22023';
  end if;
  update public.run_of_show_sheets s
     set live_notes_column = p_key
   where s.id = p_sheet;
end;
$$;

revoke all on function public.run_of_show_live_state(uuid) from public, anon;
revoke all on function public.run_of_show_is_live(uuid) from public, anon;
revoke all on function public.start_run_of_show_live(uuid, smallint, boolean) from public, anon;
revoke all on function public.step_run_of_show_live(uuid, int, text) from public, anon;
revoke all on function public.pause_run_of_show_live(uuid, int) from public, anon;
revoke all on function public.resume_run_of_show_live(uuid, int) from public, anon;
revoke all on function public.end_run_of_show_live(uuid, int) from public, anon;
revoke all on function public.take_over_run_of_show_live(uuid, int) from public, anon;
revoke all on function public.set_run_of_show_live_notes_column(uuid, text) from public, anon;
grant execute on function public.run_of_show_live_state(uuid) to authenticated;
grant execute on function public.run_of_show_is_live(uuid) to authenticated;
grant execute on function public.start_run_of_show_live(uuid, smallint, boolean) to authenticated;
grant execute on function public.step_run_of_show_live(uuid, int, text) to authenticated;
grant execute on function public.pause_run_of_show_live(uuid, int) to authenticated;
grant execute on function public.resume_run_of_show_live(uuid, int) to authenticated;
grant execute on function public.end_run_of_show_live(uuid, int) to authenticated;
grant execute on function public.take_over_run_of_show_live(uuid, int) to authenticated;
grant execute on function public.set_run_of_show_live_notes_column(uuid, text) to authenticated;

-- ── 6. Copy carries live_notes_column ─────────────────────────────────────────
-- Same body as 20261216230000_run_of_show_history.sql (C1, which is A1's body from
-- 20261216200000 plus the before_copy checkpoint); the only change is live_notes_column,
-- read with the source in the one-statement snapshot and written with the columns
-- (null when its key is not among the copied department columns; the sheet trigger
-- would null it too). This is the "whichever of A1 and B1 merges second" redefinition:
-- it carries both lanes' fields. The full contract, errors and lock order are in the
-- header of copy_run_of_show in 20261216170000 and 20261215184315.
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

revoke all on function public.copy_run_of_show(uuid, uuid, boolean) from public, anon;
-- service_role can call it but is always refused: can_edit_run_of_show needs auth.uid().
grant execute on function public.copy_run_of_show(uuid, uuid, boolean) to authenticated, service_role;

-- ── 7. Version history (C1) carries live_notes_column ────────────────────────
-- C1 (20261216230000_run_of_show_history.sql) shipped before this column existed. Its
-- snapshot, restore and column trigger are redefined here from C1's bodies, each with
-- live_notes_column added and nothing else changed. The snapshot carries the key only
-- when it is set, so a snapshot of a sheet with no notes column is exactly what C1 stored
-- before B1 (snapshots compare by equality: "is current", "nothing after it"), and an
-- older snapshot reads as "no notes column". run_of_show_snapshot_diff is unchanged: a
-- session that only picked the notes column summarises as no counted change.

-- The whole running order of one sheet: columns, built-in columns, column order, the
-- live notes column when set, and the rows by position with their artist ids (sorted).
-- NULL when the sheet does not exist.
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
    || case when s.live_notes_column is not null
            then jsonb_build_object('live_notes_column', s.live_notes_column)
            else '{}'::jsonb end
    from public.run_of_show_sheets s
   where s.id = p_sheet;
$$;

revoke all on function public.run_of_show_snapshot(uuid) from public, anon, authenticated;

-- ── Restore ───────────────────────────────────────────────────────────────────
-- Locks first (rows ascending id FOR NO KEY UPDATE, then their links, then the sheet),
-- then resolves the target under them, so a concurrent edit cannot change which entry
-- is newest between the check and the write. Refuses the current state and a live
-- sheet. Writes a before_restore checkpoint (which also pauses the session hook for the
-- rest of the transaction), then replaces columns, rows (with the snapshot's ids and
-- positions) and links (only artists of the org that still exist). meta.at is the time
-- of the state restored: a session's last edit, otherwise the entry's created_at.
-- live_notes_column comes back with the columns, in the same UPDATE, so
-- trg_run_of_show_live_notes_column sees the restored columns and nulls a key that is no
-- longer among them. A snapshot without the key (taken while it was null, or before B1)
-- restores null.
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
         column_order = coalesce(v_target->'column_order', '[]'::jsonb),
         live_notes_column = v_target->>'live_notes_column'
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

-- The column hook also fires on a change of the notes column (Show while calling), so
-- picking or clearing it opens or extends a session like any other column change.
drop trigger if exists trg_run_of_show_history on public.run_of_show_sheets;
create trigger trg_run_of_show_history
  before update of columns, builtin_columns, column_order, live_notes_column
  on public.run_of_show_sheets
  for each row
  when (old.columns is distinct from new.columns
        or old.builtin_columns is distinct from new.builtin_columns
        or old.column_order is distinct from new.column_order
        or old.live_notes_column is distinct from new.live_notes_column)
  execute function public.run_of_show_sheets_history();

-- ── 8. export_my_data: the live states the user is the caller of ─────────────
-- Copied verbatim from 20261217000000_run_of_show_templates_segments.sql (the newest
-- definition), plus the run_of_show_live key: one entry per sheet whose live state names
-- the user as caller (caller_user_id, set null when the account is deleted). The log
-- holds no user ids, so it is not listed.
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
                          from public.run_of_show_segments g where g.created_by = v_uid), '[]'::jsonb),
    'run_of_show_live', coalesce((select jsonb_agg(jsonb_build_object(
                          'sheet_id', l.sheet_id, 'state', l.state,
                          'show_started_at', l.show_started_at, 'ended_at', l.ended_at,
                          'last_activity_at', l.last_activity_at)
                          order by l.updated_at)
                          from public.run_of_show_live l where l.caller_user_id = v_uid), '[]'::jsonb)
  ) into v_result;
  return v_result;
end;
$$;
revoke all on function public.export_my_data() from public, anon;
grant execute on function public.export_my_data() to authenticated;
