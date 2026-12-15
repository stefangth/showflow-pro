-- Run of show, foundation (spec docs/superpowers/specs/2026-12-15-run-of-show-design.md,
-- Phase 1 PR 1). Ships dark behind the run_of_show entitlement (default off).
--
-- Four org-scoped tables: run_of_show_sheets (one per show date), run_of_show_rows,
-- run_of_show_row_artists and run_of_show_share_links. Conventions follow
-- 20260812130000_show_slots.sql and its reparent guard (20260812180000): org_id is
-- derived from the FK parent on INSERT and on any UPDATE of the parent key, a reparent
-- across organizations raises, the RESTRICTIVE org_isolation policy, the sample
-- read-only guard (zz_sample_readonly_guard) and the realtime publication.
--
-- Access:
--   * Admin and Production Team read every sheet of their org, whatever the entitlement
--     or capability says (switching the module off freezes the data read-only, as
--     booking_flow does).
--   * Writes need the entitlement AND (admin OR producer with
--     producer_can_edit_run_of_show), the shape of the producer_can_manage_show_dates
--     policies (20260723184124) plus the hire_orders module gate.
--   * An artist reads the whole sheet of a date they are booked on (booking status
--     soft_booked or confirmed, through the artist record linked to their login), and
--     only while the entitlement is on. A suggested offer grants nothing.
--   * Share links (live tokens): admin, or producer with the capability. No
--     authenticated write policy; the link functions write with the service role.
--
-- Lock order (every RPC and trigger below): rows of run_of_show_rows first (ascending
-- id when there are several), then their run_of_show_row_artists links, then the
-- run_of_show_sheets row. This is the order PostgreSQL itself takes for a plain UPDATE
-- or DELETE of a row: it locks the target row BEFORE its BEFORE ROW triggers run
-- (GetTupleForTrigger), and the trigger then locks the sheet. Locking the sheet first
-- in the RPCs would deadlock against a plain title edit on the same row, so the RPCs
-- follow the same order instead. Row locks use FOR NO KEY UPDATE so they never block
-- the FOR KEY SHARE that foreign key checks take.
--
-- Positions: unique (sheet_id, position) is DEFERRABLE INITIALLY DEFERRED so a reorder
-- or an insert that shifts rows is one statement. A deferrable unique constraint cannot
-- be an ON CONFLICT arbiter, so upserts on run_of_show_rows go by id only, and new rows
-- go through insert_run_of_show_row, which picks the position server-side.

-- ── Validation helpers (immutable, used by CHECK constraints) ─────────────────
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
          or jsonb_typeof(c->'label') is distinct from 'string'
          or char_length(c->>'label') > 100
          or jsonb_typeof(c->'width') is distinct from 'number'
          or jsonb_typeof(c->'visible') is distinct from 'boolean'
    )
    and (select count(*) from jsonb_array_elements(p_columns))
      = (select count(distinct c->>'key') from jsonb_array_elements(p_columns) c)
  end;
$$;

create or replace function public.run_of_show_cells_valid(p_cells jsonb)
returns boolean
language sql
immutable
set search_path = public
as $$
  select case
    when jsonb_typeof(p_cells) <> 'object' then false
    else not exists (
      select 1
        from jsonb_each(p_cells) e
       where jsonb_typeof(e.value) <> 'string'
          or char_length(e.value #>> '{}') > 2000
    )
  end;
$$;

-- ── Tables ──────────────────────────────────────────────────────────────────
create table public.run_of_show_sheets (
  id uuid primary key default gen_random_uuid(),
  org_id uuid not null references public.organizations(id) on delete cascade,
  show_date_id uuid not null unique references public.show_dates(id) on delete cascade,
  columns jsonb not null default '[
    {"key":"audio","label":"Audio","width":160,"visible":true},
    {"key":"light","label":"Light","width":160,"visible":true},
    {"key":"video","label":"Video","width":160,"visible":true},
    {"key":"notes","label":"Notes","width":160,"visible":true}
  ]'::jsonb,
  copied_from_sheet_id uuid null references public.run_of_show_sheets(id) on delete set null,
  created_by uuid default auth.uid(),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  constraint run_of_show_sheets_columns_limit check (
    case when jsonb_typeof(columns) = 'array' then jsonb_array_length(columns) <= 12 else false end
  ),
  constraint run_of_show_sheets_columns_shape check (public.run_of_show_columns_valid(columns))
);

create table public.run_of_show_rows (
  id uuid primary key default gen_random_uuid(),
  org_id uuid not null references public.organizations(id) on delete cascade,
  sheet_id uuid not null references public.run_of_show_sheets(id) on delete cascade,
  position int not null check (position >= 0),
  kind text not null check (kind in ('item','section','note')),
  title text not null default '',
  duration_seconds int null
    constraint run_of_show_rows_duration_range
    check (duration_seconds is null or duration_seconds between 0 and 86400),
  cells jsonb not null default '{}'::jsonb,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  constraint run_of_show_rows_duration_kind check ((kind = 'item') = (duration_seconds is not null)),
  constraint run_of_show_rows_title_length check (char_length(title) <= 200),
  constraint run_of_show_rows_cells_shape check (public.run_of_show_cells_valid(cells)),
  -- The binding per-row limit; the editor maps this name to "This row is full".
  constraint run_of_show_rows_cells_size check (pg_column_size(cells) <= 8192),
  constraint run_of_show_rows_sheet_position_key unique (sheet_id, position)
    deferrable initially deferred
);

create table public.run_of_show_row_artists (
  id uuid primary key default gen_random_uuid(),
  org_id uuid not null references public.organizations(id) on delete cascade,
  row_id uuid not null references public.run_of_show_rows(id) on delete cascade,
  artist_id uuid not null references public.artists(id) on delete cascade,
  created_at timestamptz not null default now(),
  unique (row_id, artist_id)
);

create index run_of_show_row_artists_artist_idx on public.run_of_show_row_artists(artist_id);

-- Same shape as demo_sandbox_links (20260817090000) plus sheet_id.
create table public.run_of_show_share_links (
  id uuid primary key default gen_random_uuid(),
  -- pgcrypto-free 64-char token, same idiom as demo_sandbox_links.token.
  token text not null unique
    default (replace(gen_random_uuid()::text,'-','') || replace(gen_random_uuid()::text,'-','')),
  org_id uuid not null references public.organizations(id) on delete cascade,
  sheet_id uuid not null references public.run_of_show_sheets(id) on delete cascade,
  expires_at timestamptz not null default now() + interval '14 days',
  revoked_at timestamptz,
  created_by uuid,
  created_at timestamptz not null default now()
);

create index run_of_show_share_links_sheet_idx on public.run_of_show_share_links(sheet_id);
create index run_of_show_share_links_org_idx on public.run_of_show_share_links(org_id);

-- ── org_id derivation (INSERT and any UPDATE of the parent key or org_id) ─────
create or replace function public.derive_org_id_for_run_of_show_sheet()
returns trigger language plpgsql security definer set search_path = public as $$
declare
  v_org uuid;
begin
  select org_id into v_org from public.show_dates where id = new.show_date_id;
  if tg_op = 'UPDATE' and v_org is distinct from old.org_id then
    raise exception 'run_of_show_sheet % cannot be reparented across organizations (% -> %)',
      new.id, old.org_id, v_org;
  end if;
  new.org_id := v_org;
  return new;
end;
$$;

create trigger trg_derive_org_id
  before insert or update of show_date_id, org_id on public.run_of_show_sheets
  for each row execute function public.derive_org_id_for_run_of_show_sheet();

create or replace function public.derive_org_id_for_run_of_show_row()
returns trigger language plpgsql security definer set search_path = public as $$
declare
  v_org uuid;
begin
  select org_id into v_org from public.run_of_show_sheets where id = new.sheet_id;
  if tg_op = 'UPDATE' and v_org is distinct from old.org_id then
    raise exception 'run_of_show_row % cannot be reparented across organizations (% -> %)',
      new.id, old.org_id, v_org;
  end if;
  new.org_id := v_org;
  return new;
end;
$$;

create trigger trg_derive_org_id
  before insert or update of sheet_id, org_id on public.run_of_show_rows
  for each row execute function public.derive_org_id_for_run_of_show_row();

create or replace function public.derive_org_id_for_run_of_show_row_artist()
returns trigger language plpgsql security definer set search_path = public as $$
declare
  v_org uuid;
begin
  select org_id into v_org from public.run_of_show_rows where id = new.row_id;
  if tg_op = 'UPDATE' and v_org is distinct from old.org_id then
    raise exception 'run_of_show_row_artist % cannot be reparented across organizations (% -> %)',
      new.id, old.org_id, v_org;
  end if;
  new.org_id := v_org;
  return new;
end;
$$;

create trigger trg_derive_org_id
  before insert or update of row_id, org_id on public.run_of_show_row_artists
  for each row execute function public.derive_org_id_for_run_of_show_row_artist();

create or replace function public.derive_org_id_for_run_of_show_share_link()
returns trigger language plpgsql security definer set search_path = public as $$
declare
  v_org uuid;
begin
  select org_id into v_org from public.run_of_show_sheets where id = new.sheet_id;
  if tg_op = 'UPDATE' and v_org is distinct from old.org_id then
    raise exception 'run_of_show_share_link % cannot be reparented across organizations (% -> %)',
      new.id, old.org_id, v_org;
  end if;
  new.org_id := v_org;
  return new;
end;
$$;

create trigger trg_derive_org_id
  before insert or update of sheet_id, org_id on public.run_of_show_share_links
  for each row execute function public.derive_org_id_for_run_of_show_share_link();

-- ── Same-org guard: a linked artist belongs to the row's org ──────────────────
-- BEFORE triggers fire in name order: trg_derive_org_id runs before
-- trg_run_of_show_artist_same_org ('d' < 'r'), so NEW.org_id is already derived.
create or replace function public.check_run_of_show_artist_same_org()
returns trigger language plpgsql security definer set search_path = public as $$
declare
  v_artist_org uuid;
begin
  select org_id into v_artist_org from public.artists where id = new.artist_id;
  if v_artist_org is distinct from new.org_id then
    raise exception 'run of show artist must belong to the same organization';
  end if;
  return new;
end;
$$;

create trigger trg_run_of_show_artist_same_org
  before insert or update on public.run_of_show_row_artists
  for each row execute function public.check_run_of_show_artist_same_org();

-- ── Sheet version and lock (trg_touch_sheet) ──────────────────────────────────
-- Every insert, update and delete of a row or a row artist link locks the parent sheet
-- (FOR NO KEY UPDATE) and bumps its updated_at, so the sheet's updated_at is the
-- version of the whole running order (share link ETag) and concurrent row inserts
-- serialize on the sheet (the 300-row bound below). The bump is skipped when this
-- transaction already bumped the sheet, so a 300-row copy writes one sheet version.
-- SECURITY DEFINER so a cascade or a writer without a sheet UPDATE policy still
-- versions the sheet; the trigger only runs for child writes that already passed RLS.
create or replace function public.run_of_show_rows_touch_sheet()
returns trigger language plpgsql security definer set search_path = public as $$
declare
  v_sheet uuid;
  v_count int;
begin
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

create trigger trg_touch_sheet
  before insert or update or delete on public.run_of_show_rows
  for each row execute function public.run_of_show_rows_touch_sheet();

create or replace function public.run_of_show_row_artists_touch_sheet()
returns trigger language plpgsql security definer set search_path = public as $$
declare
  v_sheet uuid;
begin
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
      update public.run_of_show_sheets set updated_at = now()
       where id = v_sheet and updated_at is distinct from now();
    end if;
  end if;

  if tg_op = 'DELETE' then return old; end if;
  return new;
end;
$$;

create trigger trg_touch_sheet
  before insert or update or delete on public.run_of_show_row_artists
  for each row execute function public.run_of_show_row_artists_touch_sheet();

revoke all on function public.run_of_show_rows_touch_sheet() from public, anon, authenticated;
revoke all on function public.run_of_show_row_artists_touch_sheet() from public, anon, authenticated;

-- ── updated_at maintenance ────────────────────────────────────────────────────
create trigger update_run_of_show_sheets_updated_at
  before update on public.run_of_show_sheets
  for each row execute function public.update_updated_at_column();

create trigger update_run_of_show_rows_updated_at
  before update on public.run_of_show_rows
  for each row execute function public.update_updated_at_column();

-- ── Show date delete guard ────────────────────────────────────────────────────
-- A date whose sheet has rows cannot be deleted (an empty sheet still cascades). Deleting
-- a show cascades to its dates, so this also stops deleting a show with a populated
-- sheet. The bulk deleters that remove an org's dates wholesale (delete_org,
-- wipe_demo_org) set the transaction-local switch showflow.bulk_delete and are let
-- through. The sheet is locked first so a row inserted concurrently either lands before
-- the check (and is seen) or waits for the delete.
create or replace function public.guard_show_date_run_of_show_delete()
returns trigger language plpgsql security definer set search_path = public as $$
declare
  v_sheet uuid;
begin
  if coalesce(current_setting('showflow.bulk_delete', true), '') = 'on' then
    return old;
  end if;
  select id into v_sheet from public.run_of_show_sheets where show_date_id = old.id for update;
  if v_sheet is not null
     and exists (select 1 from public.run_of_show_rows where sheet_id = v_sheet) then
    raise exception 'run_of_show_not_empty'
      using errcode = 'P0001',
            hint = 'This date has a run of show. Cancel the date instead, or clear its running order first.';
  end if;
  return old;
end;
$$;

revoke all on function public.guard_show_date_run_of_show_delete() from public, anon, authenticated;

create trigger trg_guard_run_of_show_delete
  before delete on public.show_dates
  for each row execute function public.guard_show_date_run_of_show_delete();

-- ── Entitlement and capability SQL twins ─────────────────────────────────────
-- Verbatim copy of 20260814091706_language_packages_entitlement.sql with the single
-- addition of the run_of_show branch (ships dark).
create or replace function public.is_feature_enabled(_org uuid, _feature text)
returns boolean
language sql stable security definer set search_path = public
as $$
  select coalesce(
    (select enabled from public.org_entitlements where org_id = _org and feature = _feature),
    case _feature
      when 'booking_flow' then true
      when 'hire_orders'  then false
      when 'language_packages' then false
      when 'run_of_show' then false
      else false
    end
  );
$$;

-- Verbatim copy of 20260811120200_manage_skills_capability.sql with the single addition
-- of producer_can_edit_run_of_show (default on). Unknown keys stay admin-only.
create or replace function public.capability_default(_capability text)
returns boolean language sql immutable set search_path = public as $$
  select case _capability
    when 'producer_can_invite' then true
    when 'producer_can_manage_invitations' then true
    when 'producer_can_manage_productions' then true
    when 'producer_can_archive_productions' then true
    when 'producer_can_reorder_productions' then true
    when 'producer_can_hard_delete_productions' then false
    when 'producer_can_manage_show_dates' then true
    when 'producer_can_hard_delete_show_dates' then false
    when 'producer_can_manage_casts' then true
    when 'producer_can_run_offer_engine' then true
    when 'producer_can_confirm_bookings' then true
    when 'producer_can_edit_booking_settings' then false
    when 'producer_can_add_artists' then true
    when 'producer_can_edit_artists' then true
    when 'producer_can_view_linked_accounts' then true
    when 'producer_can_generate_hire_orders' then true
    when 'producer_can_issue_hire_orders' then true
    when 'producer_can_void_hire_orders' then true
    when 'producer_can_manage_countersign' then true
    when 'producer_can_edit_hire_order_settings' then false
    when 'producer_can_rename_org' then false
    when 'producer_can_manage_ownership' then true
    when 'producer_can_manage_cities' then true
    when 'producer_can_manage_skills' then true
    when 'producer_can_edit_filter_settings' then false
    when 'producer_can_edit_scheduling' then true
    when 'producer_can_configure_airtable' then false
    when 'producer_can_trigger_sync' then false
    when 'producer_can_edit_email_templates' then false
    when 'producer_can_edit_run_of_show' then true
    else false
  end;
$$;

-- ── Booked-artist read helper ────────────────────────────────────────────────
-- True when p_uid's linked artist record (artists.user_id, same org as the booking) has
-- a soft_booked or confirmed booking on the date. SECURITY DEFINER so the policies can
-- read bookings and artists without RLS recursion; one cheap predicate for Realtime.
-- A signed-in caller can only ask about themself.
create or replace function public.is_booked_on_show_date(p_uid uuid, p_show_date uuid)
returns boolean
language sql
stable
security definer
set search_path = public
as $$
  select p_uid is not null
     and (auth.uid() is null or p_uid = auth.uid())
     and exists (
       select 1
         from public.bookings b
         join public.artists a on a.id = b.artist_id and a.org_id = b.org_id
        where b.show_date_id = p_show_date
          and a.user_id = p_uid
          and b.status in ('soft_booked', 'confirmed')
     );
$$;

revoke all on function public.is_booked_on_show_date(uuid, uuid) from public, anon;
grant execute on function public.is_booked_on_show_date(uuid, uuid) to authenticated, service_role;

-- ── RLS ──────────────────────────────────────────────────────────────────────
alter table public.run_of_show_sheets enable row level security;
alter table public.run_of_show_rows enable row level security;
alter table public.run_of_show_row_artists enable row level security;
alter table public.run_of_show_share_links enable row level security;

-- Sheets
create policy "Admins and producers read run of show sheets"
  on public.run_of_show_sheets for select to authenticated
  using (public.has_org_role(auth.uid(), org_id, 'admin')
      or public.has_org_role(auth.uid(), org_id, 'producer'));

create policy "Booked artists read run of show sheets"
  on public.run_of_show_sheets for select to authenticated
  using (public.is_feature_enabled(org_id, 'run_of_show')
     and public.is_booked_on_show_date(auth.uid(), show_date_id));

create policy "Editors insert run of show sheets"
  on public.run_of_show_sheets for insert to authenticated
  with check (
    public.is_feature_enabled(org_id, 'run_of_show')
    and (public.has_org_role(auth.uid(), org_id, 'admin')
         or (public.has_org_role(auth.uid(), org_id, 'producer')
             and public.is_capability_enabled(org_id, 'producer_can_edit_run_of_show')))
  );

create policy "Editors update run of show sheets"
  on public.run_of_show_sheets for update to authenticated
  using (
    public.is_feature_enabled(org_id, 'run_of_show')
    and (public.has_org_role(auth.uid(), org_id, 'admin')
         or (public.has_org_role(auth.uid(), org_id, 'producer')
             and public.is_capability_enabled(org_id, 'producer_can_edit_run_of_show')))
  )
  with check (
    public.is_feature_enabled(org_id, 'run_of_show')
    and (public.has_org_role(auth.uid(), org_id, 'admin')
         or (public.has_org_role(auth.uid(), org_id, 'producer')
             and public.is_capability_enabled(org_id, 'producer_can_edit_run_of_show')))
  );

create policy "Editors delete run of show sheets"
  on public.run_of_show_sheets for delete to authenticated
  using (
    public.is_feature_enabled(org_id, 'run_of_show')
    and (public.has_org_role(auth.uid(), org_id, 'admin')
         or (public.has_org_role(auth.uid(), org_id, 'producer')
             and public.is_capability_enabled(org_id, 'producer_can_edit_run_of_show')))
  );

-- Rows
create policy "Admins and producers read run of show rows"
  on public.run_of_show_rows for select to authenticated
  using (public.has_org_role(auth.uid(), org_id, 'admin')
      or public.has_org_role(auth.uid(), org_id, 'producer'));

create policy "Booked artists read run of show rows"
  on public.run_of_show_rows for select to authenticated
  using (public.is_feature_enabled(org_id, 'run_of_show')
     and public.is_booked_on_show_date(
           auth.uid(),
           (select s.show_date_id from public.run_of_show_sheets s
             where s.id = run_of_show_rows.sheet_id)));

create policy "Editors insert run of show rows"
  on public.run_of_show_rows for insert to authenticated
  with check (
    public.is_feature_enabled(org_id, 'run_of_show')
    and (public.has_org_role(auth.uid(), org_id, 'admin')
         or (public.has_org_role(auth.uid(), org_id, 'producer')
             and public.is_capability_enabled(org_id, 'producer_can_edit_run_of_show')))
  );

create policy "Editors update run of show rows"
  on public.run_of_show_rows for update to authenticated
  using (
    public.is_feature_enabled(org_id, 'run_of_show')
    and (public.has_org_role(auth.uid(), org_id, 'admin')
         or (public.has_org_role(auth.uid(), org_id, 'producer')
             and public.is_capability_enabled(org_id, 'producer_can_edit_run_of_show')))
  )
  with check (
    public.is_feature_enabled(org_id, 'run_of_show')
    and (public.has_org_role(auth.uid(), org_id, 'admin')
         or (public.has_org_role(auth.uid(), org_id, 'producer')
             and public.is_capability_enabled(org_id, 'producer_can_edit_run_of_show')))
  );

create policy "Editors delete run of show rows"
  on public.run_of_show_rows for delete to authenticated
  using (
    public.is_feature_enabled(org_id, 'run_of_show')
    and (public.has_org_role(auth.uid(), org_id, 'admin')
         or (public.has_org_role(auth.uid(), org_id, 'producer')
             and public.is_capability_enabled(org_id, 'producer_can_edit_run_of_show')))
  );

-- Row artists
create policy "Admins and producers read run of show row artists"
  on public.run_of_show_row_artists for select to authenticated
  using (public.has_org_role(auth.uid(), org_id, 'admin')
      or public.has_org_role(auth.uid(), org_id, 'producer'));

create policy "Booked artists read run of show row artists"
  on public.run_of_show_row_artists for select to authenticated
  using (public.is_feature_enabled(org_id, 'run_of_show')
     and public.is_booked_on_show_date(
           auth.uid(),
           (select s.show_date_id
              from public.run_of_show_rows r
              join public.run_of_show_sheets s on s.id = r.sheet_id
             where r.id = run_of_show_row_artists.row_id)));

create policy "Editors insert run of show row artists"
  on public.run_of_show_row_artists for insert to authenticated
  with check (
    public.is_feature_enabled(org_id, 'run_of_show')
    and (public.has_org_role(auth.uid(), org_id, 'admin')
         or (public.has_org_role(auth.uid(), org_id, 'producer')
             and public.is_capability_enabled(org_id, 'producer_can_edit_run_of_show')))
  );

create policy "Editors update run of show row artists"
  on public.run_of_show_row_artists for update to authenticated
  using (
    public.is_feature_enabled(org_id, 'run_of_show')
    and (public.has_org_role(auth.uid(), org_id, 'admin')
         or (public.has_org_role(auth.uid(), org_id, 'producer')
             and public.is_capability_enabled(org_id, 'producer_can_edit_run_of_show')))
  )
  with check (
    public.is_feature_enabled(org_id, 'run_of_show')
    and (public.has_org_role(auth.uid(), org_id, 'admin')
         or (public.has_org_role(auth.uid(), org_id, 'producer')
             and public.is_capability_enabled(org_id, 'producer_can_edit_run_of_show')))
  );

create policy "Editors delete run of show row artists"
  on public.run_of_show_row_artists for delete to authenticated
  using (
    public.is_feature_enabled(org_id, 'run_of_show')
    and (public.has_org_role(auth.uid(), org_id, 'admin')
         or (public.has_org_role(auth.uid(), org_id, 'producer')
             and public.is_capability_enabled(org_id, 'producer_can_edit_run_of_show')))
  );

-- Share links: they hold live tokens, so only the people who may share see them. No
-- authenticated write policy: the link functions write with the service role.
create policy "Editors read run of show share links"
  on public.run_of_show_share_links for select to authenticated
  using (public.has_org_role(auth.uid(), org_id, 'admin')
      or (public.has_org_role(auth.uid(), org_id, 'producer')
          and public.is_capability_enabled(org_id, 'producer_can_edit_run_of_show')));

revoke all on public.run_of_show_share_links from anon;

-- RESTRICTIVE cross-org isolation, same body as 20260603120200_org_isolation_rls.sql.
do $$
declare
  t text;
begin
  foreach t in array array['run_of_show_sheets','run_of_show_rows','run_of_show_row_artists','run_of_show_share_links'] loop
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
  foreach t in array array['run_of_show_sheets','run_of_show_rows','run_of_show_row_artists','run_of_show_share_links'] loop
    execute format('drop trigger if exists zz_sample_readonly_guard on public.%I', t);
    execute format(
      'create trigger zz_sample_readonly_guard
         before insert or update or delete on public.%I
         for each row execute function public.guard_sample_readonly()',
      t);
  end loop;
end $$;

-- ── RPCs (SECURITY INVOKER: RLS applies; lock order as in the header) ─────────
create or replace function public.set_run_of_show_row_kind(
  p_row uuid, p_kind text, p_duration_seconds int
)
returns void
language plpgsql
security invoker
set search_path = public
as $$
begin
  if p_kind is null or p_kind not in ('item', 'section', 'note') then
    raise exception 'run_of_show_bad_kind' using errcode = '22023';
  end if;
  if p_kind = 'item' and p_duration_seconds is null then
    raise exception 'run_of_show_duration_required' using errcode = '22023';
  end if;
  update public.run_of_show_rows
     set kind = p_kind,
         duration_seconds = case when p_kind = 'item' then p_duration_seconds end
   where id = p_row;
  if not found then
    raise exception 'run_of_show_forbidden' using errcode = '42501';
  end if;
end;
$$;

-- Last write wins per cell: concurrent edits of different keys of one row both survive
-- (they queue on the row lock, and each re-reads cells). The column key is checked
-- while holding the sheet lock, so an edit cannot re-add the key of a column that
-- set_run_of_show_columns is removing.
create or replace function public.set_run_of_show_cell(p_row uuid, p_key text, p_value text)
returns void
language plpgsql
security invoker
set search_path = public
as $$
declare
  v_sheet uuid;
  v_columns jsonb;
begin
  -- 1. the row (FOR NO KEY UPDATE applies the UPDATE policy, so a reader without
  --    write access finds nothing and gets a permission error, not a lock wait).
  select r.sheet_id into v_sheet
    from public.run_of_show_rows r
   where r.id = p_row
   for no key update;
  if v_sheet is null then
    raise exception 'run_of_show_forbidden' using errcode = '42501';
  end if;
  -- 2. the sheet.
  select s.columns into v_columns
    from public.run_of_show_sheets s
   where s.id = v_sheet
   for no key update;
  if v_columns is null then
    raise exception 'run_of_show_forbidden' using errcode = '42501';
  end if;
  if p_key is null
     or not exists (select 1 from jsonb_array_elements(v_columns) c where c->>'key' = p_key) then
    raise exception 'run_of_show_unknown_column' using errcode = '22023';
  end if;
  update public.run_of_show_rows
     set cells = case when p_value is null then cells - p_key
                      else cells || jsonb_build_object(p_key, p_value) end
   where id = p_row;
end;
$$;

-- Patch one column (label, width, visible) under the sheet lock, so concurrent edits to
-- different columns serialize instead of one overwriting the other's array.
create or replace function public.update_run_of_show_column(p_sheet uuid, p_key text, p_patch jsonb)
returns void
language plpgsql
security invoker
set search_path = public
as $$
declare
  v_columns jsonb;
  v_patch jsonb;
begin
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
  select coalesce(jsonb_object_agg(e.key, e.value), '{}'::jsonb) into v_patch
    from jsonb_each(coalesce(p_patch, '{}'::jsonb)) e
   where e.key in ('label', 'width', 'visible');
  update public.run_of_show_sheets s
     set columns = (
       select jsonb_agg(case when t.c->>'key' = p_key then t.c || v_patch else t.c end order by t.o)
         from jsonb_array_elements(v_columns) with ordinality t(c, o)
     )
   where s.id = p_sheet;
end;
$$;

-- Replace the column list (add, remove, reorder) and strip the cell keys of removed
-- columns from every row of the sheet, in one transaction.
create or replace function public.set_run_of_show_columns(p_sheet uuid, p_columns jsonb)
returns void
language plpgsql
security invoker
set search_path = public
as $$
declare
  v_old jsonb;
  v_removed text[];
begin
  if p_columns is null or jsonb_typeof(p_columns) <> 'array' then
    raise exception 'run_of_show_bad_columns' using errcode = '22023';
  end if;
  -- 1. every row of the sheet, ascending id.
  perform 1
     from public.run_of_show_rows r
    where r.sheet_id = p_sheet
    order by r.id
      for no key update;
  -- 2. the sheet.
  select s.columns into v_old
    from public.run_of_show_sheets s
   where s.id = p_sheet
   for no key update;
  if v_old is null then
    raise exception 'run_of_show_forbidden' using errcode = '42501';
  end if;
  select coalesce(array_agg(o->>'key'), '{}'::text[]) into v_removed
    from jsonb_array_elements(v_old) o
   where not exists (
     select 1 from jsonb_array_elements(p_columns) n where n->>'key' = o->>'key'
   );
  update public.run_of_show_sheets set columns = p_columns where id = p_sheet;
  if cardinality(v_removed) > 0 then
    update public.run_of_show_rows
       set cells = cells - v_removed
     where sheet_id = p_sheet
       and cells ?| v_removed;
  end if;
end;
$$;

-- Replace a row's artist links with exactly p_artist_ids.
create or replace function public.set_run_of_show_row_artists(p_row uuid, p_artist_ids uuid[])
returns void
language plpgsql
security invoker
set search_path = public
as $$
begin
  -- 1. the row, 2. its links, 3. the sheet (the link triggers take it).
  perform 1 from public.run_of_show_rows r where r.id = p_row for no key update;
  if not found then
    raise exception 'run_of_show_forbidden' using errcode = '42501';
  end if;
  delete from public.run_of_show_row_artists ra
   where ra.row_id = p_row
     and ra.artist_id <> all (coalesce(p_artist_ids, '{}'::uuid[]));
  insert into public.run_of_show_row_artists (row_id, artist_id)
  select p_row, x.artist_id
    from (select distinct u as artist_id from unnest(coalesce(p_artist_ids, '{}'::uuid[])) u) x
   where x.artist_id is not null
  on conflict (row_id, artist_id) do nothing;
end;
$$;

-- Insert a row after p_after_row (null: append at the end), shifting later rows in the
-- same transaction, so the client never picks a position. Duration is required for an
-- item and forced null otherwise, like set_run_of_show_row_kind.
create or replace function public.insert_run_of_show_row(
  p_sheet uuid, p_after_row uuid, p_kind text, p_duration_seconds int default null
)
returns uuid
language plpgsql
security invoker
set search_path = public
as $$
declare
  v_pos int;
  v_id uuid;
begin
  if p_kind is null or p_kind not in ('item', 'section', 'note') then
    raise exception 'run_of_show_bad_kind' using errcode = '22023';
  end if;
  if p_kind = 'item' and p_duration_seconds is null then
    raise exception 'run_of_show_duration_required' using errcode = '22023';
  end if;
  -- 1. every row of the sheet, ascending id.
  perform 1
     from public.run_of_show_rows r
    where r.sheet_id = p_sheet
    order by r.id
      for no key update;
  -- 2. the sheet.
  perform 1 from public.run_of_show_sheets s where s.id = p_sheet for no key update;
  if not found then
    raise exception 'run_of_show_forbidden' using errcode = '42501';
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
       set position = r.position + 1
     where r.sheet_id = p_sheet and r.position >= v_pos;
  end if;

  insert into public.run_of_show_rows (sheet_id, position, kind, duration_seconds)
  values (p_sheet, v_pos, p_kind, case when p_kind = 'item' then p_duration_seconds end)
  returning id into v_id;
  return v_id;
end;
$$;

-- Rewrite positions to the array order in one statement. p_row_ids must be exactly the
-- sheet's row ids. Admin and producer only (through the UPDATE policies).
create or replace function public.reorder_run_of_show_rows(p_sheet uuid, p_row_ids uuid[])
returns void
language plpgsql
security invoker
set search_path = public
as $$
begin
  -- 1. every row of the sheet, ascending id.
  perform 1
     from public.run_of_show_rows r
    where r.sheet_id = p_sheet
    order by r.id
      for no key update;
  -- 2. the sheet.
  perform 1 from public.run_of_show_sheets s where s.id = p_sheet for no key update;
  if not found then
    raise exception 'run_of_show_forbidden' using errcode = '42501';
  end if;
  if p_row_ids is null
     or cardinality(p_row_ids) <> (select count(distinct x) from unnest(p_row_ids) x)
     or (select array_agg(x order by x) from unnest(p_row_ids) x)
        is distinct from
        (select array_agg(r.id order by r.id) from public.run_of_show_rows r where r.sheet_id = p_sheet)
  then
    raise exception 'run_of_show_reorder_mismatch' using errcode = '22023';
  end if;
  update public.run_of_show_rows r
     set position = (t.o - 1)::int
    from unnest(p_row_ids) with ordinality t(id, o)
   where r.id = t.id
     and r.sheet_id = p_sheet
     and r.position is distinct from (t.o - 1)::int;
end;
$$;

-- Display names of the artists linked on a sheet, for whoever can read the sheet
-- (same predicate as the SELECT policies). Booked artists cannot read other artists
-- rows under the artists RLS, so this is how they see who shares the stage.
create or replace function public.run_of_show_artist_names(p_sheet uuid)
returns table (artist_id uuid, name text)
language sql
stable
security definer
set search_path = public
as $$
  select a.id, a.name
    from public.run_of_show_sheets s
    join public.run_of_show_rows r on r.sheet_id = s.id
    join public.run_of_show_row_artists ra on ra.row_id = r.id
    join public.artists a on a.id = ra.artist_id and a.org_id = s.org_id
   where s.id = p_sheet
     and public.is_org_member(auth.uid(), s.org_id)
     and (public.has_org_role(auth.uid(), s.org_id, 'admin')
          or public.has_org_role(auth.uid(), s.org_id, 'producer')
          or (public.is_feature_enabled(s.org_id, 'run_of_show')
              and public.is_booked_on_show_date(auth.uid(), s.show_date_id)))
   group by a.id, a.name
   order by a.name;
$$;

revoke all on function public.set_run_of_show_row_kind(uuid, text, int) from public, anon;
revoke all on function public.set_run_of_show_cell(uuid, text, text) from public, anon;
revoke all on function public.update_run_of_show_column(uuid, text, jsonb) from public, anon;
revoke all on function public.set_run_of_show_columns(uuid, jsonb) from public, anon;
revoke all on function public.set_run_of_show_row_artists(uuid, uuid[]) from public, anon;
revoke all on function public.insert_run_of_show_row(uuid, uuid, text, int) from public, anon;
revoke all on function public.reorder_run_of_show_rows(uuid, uuid[]) from public, anon;
revoke all on function public.run_of_show_artist_names(uuid) from public, anon;
grant execute on function public.set_run_of_show_row_kind(uuid, text, int) to authenticated, service_role;
grant execute on function public.set_run_of_show_cell(uuid, text, text) to authenticated, service_role;
grant execute on function public.update_run_of_show_column(uuid, text, jsonb) to authenticated, service_role;
grant execute on function public.set_run_of_show_columns(uuid, jsonb) to authenticated, service_role;
grant execute on function public.set_run_of_show_row_artists(uuid, uuid[]) to authenticated, service_role;
grant execute on function public.insert_run_of_show_row(uuid, uuid, text, int) to authenticated, service_role;
grant execute on function public.reorder_run_of_show_rows(uuid, uuid[]) to authenticated, service_role;
grant execute on function public.run_of_show_artist_names(uuid) to authenticated, service_role;

-- ── Bulk deleters: let them through the show date delete guard ────────────────
-- Verbatim copy of 20260622193255_delete_org.sql with the single addition of the
-- showflow.bulk_delete switch (set after the auth check, restored at the end).
create or replace function public.delete_org(p_org uuid)
returns void
language plpgsql security definer set search_path = public as $$
declare
  v_prev_bulk text := coalesce(current_setting('showflow.bulk_delete', true), 'off');
begin
  if not public.is_super_admin(auth.uid()) then
    raise exception 'Forbidden: super-admin only' using errcode = '42501';
  end if;
  perform set_config('showflow.bulk_delete', 'on', true);

  -- Delete leaf/child rows first (children of bookings, show_dates, artists, casts, chats)
  delete from public.booking_audit_log where org_id = p_org;
  delete from public.bookings where org_id = p_org;
  delete from public.show_date_offer_tiers where org_id = p_org;
  delete from public.show_date_change_log where org_id = p_org;
  delete from public.show_date_cast_eligibility where org_id = p_org;
  delete from public.show_cast_eligibility where org_id = p_org;
  delete from public.airtable_sync_record_log where org_id = p_org;
  delete from public.show_assignments where org_id = p_org;
  delete from public.blocked_dates where org_id = p_org;
  delete from public.artist_skills where org_id = p_org;
  delete from public.cast_members where org_id = p_org;
  delete from public.cast_city_priority where org_id = p_org;
  delete from public.chat_messages where org_id = p_org;
  delete from public.chats where org_id = p_org;
  delete from public.show_dates where org_id = p_org;
  delete from public.shows where org_id = p_org;
  delete from public.artists where org_id = p_org;
  delete from public.casts where org_id = p_org;
  delete from public.cities where org_id = p_org;
  delete from public.skills where org_id = p_org;
  delete from public.custom_field_definitions where org_id = p_org;
  delete from public.notifications where org_id = p_org;
  delete from public.org_invitations where org_id = p_org;
  delete from public.app_settings where org_id = p_org;
  delete from public.airtable_sync_log where org_id = p_org;
  delete from public.org_memberships where org_id = p_org;
  delete from public.organizations where id = p_org;

  perform set_config('showflow.bulk_delete', v_prev_bulk, true);
end;
$$;

revoke all on function public.delete_org(uuid) from public, anon;
grant execute on function public.delete_org(uuid) to authenticated;

-- Verbatim copy of the newest wipe_demo_org (20261203120100_sample_reseed.sql) with the
-- single addition of the showflow.bulk_delete switch. It is the one bulk deleter behind
-- the demo wipe, the demo reset (wipe then seed) and the sample reseed
-- (reseed_sample_org calls it).
create or replace function public.wipe_demo_org(p_org uuid)
returns void
language plpgsql
security definer
set search_path = public
as $$
declare
  v_prev_bulk text := coalesce(current_setting('showflow.bulk_delete', true), 'off');
begin
  if (select is_demo or sample_kind is not null from public.organizations where id = p_org) is not true then
    raise exception 'wipe_demo_org refused: % is not a demo org', p_org
      using errcode = 'raise_exception';
  end if;
  perform set_config('showflow.bulk_delete', 'on', true);

  -- FK-safe order. Only tenant DATA is removed; the org row, memberships,
  -- entitlements and app_settings (booking flow) are preserved.
  delete from public.demo_captured_sends where org_id = p_org;
  delete from public.hire_order_signatures where org_id = p_org;
  delete from public.hire_order_dates where org_id = p_org;
  delete from public.hire_orders where org_id = p_org;
  -- NOTE: issued/countersigned hire-order PDFs in the `hire-orders` storage bucket
  -- (under the `<org_id>/` prefix) are NOT deleted here: this Postgres version guards
  -- storage.objects with a protect_delete() trigger that forbids direct SQL deletes.
  -- The demo-ops edge function removes those via the Storage API after this RPC.
  delete from public.chat_messages where org_id = p_org;
  delete from public.chats where org_id = p_org;
  delete from public.show_date_offer_tiers where org_id = p_org;
  delete from public.blocked_dates where org_id = p_org;
  delete from public.notifications where org_id = p_org;
  delete from public.bookings where org_id = p_org;
  delete from public.show_dates where org_id = p_org;
  delete from public.cast_members where org_id = p_org;
  delete from public.artists where org_id = p_org;
  delete from public.casts where org_id = p_org;
  delete from public.cities where org_id = p_org;
  delete from public.shows where org_id = p_org;

  perform set_config('showflow.bulk_delete', v_prev_bulk, true);
end;
$$;

revoke all on function public.wipe_demo_org(uuid) from public, anon, authenticated;
grant execute on function public.wipe_demo_org(uuid) to service_role;

-- ── Realtime ─────────────────────────────────────────────────────────────────
alter publication supabase_realtime add table public.run_of_show_sheets;
alter publication supabase_realtime add table public.run_of_show_rows;
alter publication supabase_realtime add table public.run_of_show_row_artists;
alter publication supabase_realtime add table public.run_of_show_share_links;
