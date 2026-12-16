-- Run of show settings (plan docs/superpowers/plans/2026-12-16-run-of-show-settings.md).
-- Existing migrations are never edited; everything below adds or redefines.
--
-- Four org settings in public.app_settings, resolved by get_org_setting (org row, then
-- the platform default row with org_id null):
--   * run_of_show_columns        jsonb array, the starting columns of a new sheet
--                                (same shape as run_of_show_sheets.columns, 0 to 12).
--   * run_of_show_defaults       {"item_seconds": 0..86400,
--                                 "share_expiry": "day_after" | "week_after" | "show_day"}
--                                (client defaults; run-of-show-ops reads share_expiry).
--   * run_of_show_share_links    jsonb boolean, default true. Org policy, admin only.
--   * run_of_show_artist_access  jsonb boolean, default true. Org policy, admin only.
-- The first two map to producer_can_edit_run_of_show in app_setting_capability; the two
-- switches stay unmapped, so the existing fail-safe keeps them admin only.
--
-- Contents:
--   1. run_of_show_artists_allowed(p_org), run_of_show_share_links_allowed(p_org).
--   2. validate_run_of_show_setting: BEFORE INSERT OR UPDATE guard on app_settings for
--      the four keys (22023 run_of_show_setting_invalid). A jsonb null value is let
--      through: get_org_setting skips it, so it means "no override".
--   3. revoke_run_of_show_links_on_disable: AFTER INSERT OR UPDATE on app_settings.
--      Switching an org's share links to false revokes every live link of that org in
--      the same transaction. SECURITY DEFINER: share links have no authenticated write
--      policy.
--   4. app_setting_capability: the run of show keys.
--   5. ensure_run_of_show_sheet: starting columns from the setting.
--   6. The three "Booked artists read ..." policies and run_of_show_artist_names gain
--      run_of_show_artists_allowed(org_id).
--   7. revoke_run_of_show_share_links(p_org): the "Turn off all links" button.

-- ── 1. Setting helpers ────────────────────────────────────────────────────────
-- True unless the effective setting is exactly jsonb false (absent, null or any other
-- value means on). SECURITY DEFINER through get_org_setting, so a policy can use it.
-- A signed-in caller who is not a member of p_org always gets true, so the helpers
-- cannot be used to probe another org's settings. That opens nothing: every policy
-- that calls them also needs org membership (RESTRICTIVE org_isolation) and a booking.
-- With no JWT subject (service role, migrations, cron) the real value is returned.
create or replace function public.run_of_show_artists_allowed(p_org uuid)
returns boolean
language sql
stable
security definer
set search_path = public
as $$
  select case
    when auth.uid() is not null and not public.is_org_member(auth.uid(), p_org) then true
    else coalesce(public.get_org_setting(p_org, 'run_of_show_artist_access') <> 'false'::jsonb, true)
  end;
$$;

create or replace function public.run_of_show_share_links_allowed(p_org uuid)
returns boolean
language sql
stable
security definer
set search_path = public
as $$
  select case
    when auth.uid() is not null and not public.is_org_member(auth.uid(), p_org) then true
    else coalesce(public.get_org_setting(p_org, 'run_of_show_share_links') <> 'false'::jsonb, true)
  end;
$$;

revoke all on function public.run_of_show_artists_allowed(uuid) from public, anon;
revoke all on function public.run_of_show_share_links_allowed(uuid) from public, anon;
grant execute on function public.run_of_show_artists_allowed(uuid) to authenticated, service_role;
grant execute on function public.run_of_show_share_links_allowed(uuid) to authenticated, service_role;

-- ── 2. Value guard ────────────────────────────────────────────────────────────
-- Shape check for the four keys, at the database boundary, so a write that bypasses
-- the app (API, SQL editor) cannot store a value the readers would choke on. Other
-- keys pass untouched.
create or replace function public.validate_run_of_show_setting()
returns trigger
language plpgsql
set search_path = public
as $$
declare
  v jsonb := new.value;
  v_ok boolean;
begin
  if new.key not in ('run_of_show_columns', 'run_of_show_defaults',
                     'run_of_show_share_links', 'run_of_show_artist_access') then
    return new;
  end if;
  if v is null or v = 'null'::jsonb then
    return new;
  end if;

  if new.key = 'run_of_show_columns' then
    v_ok := jsonb_typeof(v) = 'array';
    if v_ok then
      v_ok := jsonb_array_length(v) <= 12 and public.run_of_show_columns_valid(v);
    end if;
    if v_ok then
      v_ok := not exists (
        select 1 from jsonb_array_elements(v) c where btrim(c->>'label') = ''
      );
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

drop trigger if exists validate_run_of_show_setting on public.app_settings;
create trigger validate_run_of_show_setting
  before insert or update on public.app_settings
  for each row execute function public.validate_run_of_show_setting();

-- ── 3. Share links off: revoke the org's live links ───────────────────────────
-- Fires only for an org row (a platform default row has no links of its own; the
-- public view refuses on the effective setting instead) and only on the switch into
-- false, so saving false again does not restamp anything.
create or replace function public.revoke_run_of_show_links_on_disable()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
begin
  if new.org_id is not null
     and new.value = 'false'::jsonb
     and (tg_op = 'INSERT' or old.value is distinct from 'false'::jsonb) then
    update public.run_of_show_share_links
       set revoked_at = now()
     where org_id = new.org_id
       and revoked_at is null
       and expires_at > now();
  end if;
  return null;
end;
$$;

revoke all on function public.revoke_run_of_show_links_on_disable() from public, anon, authenticated;

drop trigger if exists revoke_run_of_show_links_on_disable on public.app_settings;
create trigger revoke_run_of_show_links_on_disable
  after insert or update on public.app_settings
  for each row
  when (new.key = 'run_of_show_share_links')
  execute function public.revoke_run_of_show_links_on_disable();

-- ── 4. app_setting_capability ─────────────────────────────────────────────────
-- Verbatim copy of 20260813222522_booking_flow_template_capability.sql with the single
-- addition of the run of show branch. run_of_show_share_links and
-- run_of_show_artist_access stay unmapped (admin only).
create or replace function public.app_setting_capability(_key text)
returns text language sql immutable set search_path = public as $$
  select case
    when _key in ('offer_response_window_hours','offer_digest_hour_berlin','confirmation_digest_hour_berlin',
                  'email_template_overrides','resend_from_address','booking_flow','booking_flow_template')
      then 'producer_can_edit_booking_settings'
    when _key in ('hire_order_defaults','hire_order_letterhead','hire_order_terms','hire_order_countersign',
                  'hire_order_numbering','hire_order_terms_variants','hire_order_copy','hire_order_theme')
      then 'producer_can_edit_hire_order_settings'
    when _key in ('filter_mappings','filters_visibility','notifications_enabled')
      then 'producer_can_edit_filter_settings'
    when _key in ('airtable_base_id','airtable_table_name','airtable_field_map','airtable_view',
                  'airtable_sync_enabled','airtable_poll_interval_minutes')
      then 'producer_can_configure_airtable'
    when _key in ('email_copy','email_theme')
      then 'producer_can_edit_email_templates'
    when _key in ('run_of_show_columns','run_of_show_defaults')
      then 'producer_can_edit_run_of_show'
    else null
  end;
$$;

-- ── 5. ensure_run_of_show_sheet: starting columns from the setting ────────────
-- Redefined from 20261215154053_run_of_show_editor.sql. The only change: the effective
-- run_of_show_columns is used when it is a valid array of at most 12 columns (an empty
-- array is valid and means no department columns); anything else falls back to the
-- localized defaults. Labels are stored as typed and do not follow p_lang.
create or replace function public.ensure_run_of_show_sheet(p_show_date uuid, p_lang text default 'en')
returns uuid
language plpgsql
security invoker
set search_path = public
as $$
declare
  v_org uuid;
  v_setting jsonb;
  v_columns jsonb;
  v_sheet uuid;
begin
  select sd.org_id into v_org from public.show_dates sd where sd.id = p_show_date;
  if v_org is null or not public.can_edit_run_of_show(v_org) then
    raise exception 'run_of_show_forbidden' using errcode = '42501';
  end if;

  v_setting := public.get_org_setting(v_org, 'run_of_show_columns');
  if v_setting is not null and jsonb_typeof(v_setting) = 'array' then
    if jsonb_array_length(v_setting) <= 12 and public.run_of_show_columns_valid(v_setting) then
      v_columns := v_setting;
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

-- ── 6. Artist read: the run_of_show_artist_access switch ──────────────────────
-- Same bodies as 20261215132624_run_of_show_schema.sql plus
-- run_of_show_artists_allowed(org_id). Admin and producer reads are untouched.
drop policy if exists "Booked artists read run of show sheets" on public.run_of_show_sheets;
create policy "Booked artists read run of show sheets"
  on public.run_of_show_sheets for select to authenticated
  using (public.is_feature_enabled(org_id, 'run_of_show')
     and public.run_of_show_artists_allowed(org_id)
     and public.is_booked_on_show_date(auth.uid(), show_date_id));

drop policy if exists "Booked artists read run of show rows" on public.run_of_show_rows;
create policy "Booked artists read run of show rows"
  on public.run_of_show_rows for select to authenticated
  using (public.is_feature_enabled(org_id, 'run_of_show')
     and public.run_of_show_artists_allowed(org_id)
     and public.is_booked_on_show_date(
           auth.uid(),
           (select s.show_date_id from public.run_of_show_sheets s
             where s.id = run_of_show_rows.sheet_id)));

drop policy if exists "Booked artists read run of show row artists" on public.run_of_show_row_artists;
create policy "Booked artists read run of show row artists"
  on public.run_of_show_row_artists for select to authenticated
  using (public.is_feature_enabled(org_id, 'run_of_show')
     and public.run_of_show_artists_allowed(org_id)
     and public.is_booked_on_show_date(
           auth.uid(),
           (select s.show_date_id
              from public.run_of_show_rows r
              join public.run_of_show_sheets s on s.id = r.sheet_id
             where r.id = run_of_show_row_artists.row_id)));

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
              and public.run_of_show_artists_allowed(s.org_id)
              and public.is_booked_on_show_date(auth.uid(), s.show_date_id)))
   group by a.id, a.name
   order by a.name;
$$;

revoke all on function public.run_of_show_artist_names(uuid) from public, anon;
grant execute on function public.run_of_show_artist_names(uuid) to authenticated, service_role;

-- ── 7. Turn off all links ─────────────────────────────────────────────────────
-- Revokes every live (unrevoked, unexpired) share link of p_org and returns how many.
-- SECURITY DEFINER because share links have no authenticated write policy; the
-- caller must pass can_edit_run_of_show(p_org) (entitlement on, admin or producer with
-- producer_can_edit_run_of_show), the same people who may create a link.
-- Wider than the share links switch (admin only) on purpose: revoking only ever closes
-- access, and editors can already revoke each link one by one in the share dialog.
create or replace function public.revoke_run_of_show_share_links(p_org uuid)
returns int
language plpgsql
security definer
set search_path = public
as $$
declare
  v_count int;
begin
  if p_org is null or not public.can_edit_run_of_show(p_org) then
    raise exception 'run_of_show_forbidden' using errcode = '42501';
  end if;
  update public.run_of_show_share_links
     set revoked_at = now()
   where org_id = p_org
     and revoked_at is null
     and expires_at > now();
  get diagnostics v_count = row_count;
  return v_count;
end;
$$;

revoke all on function public.revoke_run_of_show_share_links(uuid) from public, anon;
grant execute on function public.revoke_run_of_show_share_links(uuid) to authenticated, service_role;
