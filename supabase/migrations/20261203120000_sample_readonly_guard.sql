-- Shared sample workspace, part 1: sample flags and the read-only guard.
--
-- A sample org is an ordinary organization with sample_kind set (one per workspace type
-- and language). Visitors get an ordinary admin seat in it (org_memberships.sample_until,
-- one day ahead), so every existing read rule works unchanged. What keeps the sample
-- unchanged is the trigger below: it refuses any change to a sample org's rows for every
-- caller (authenticated users, SECURITY DEFINER functions and the service key alike),
-- unless the transaction-local switch showflow.sample_write = 'on' is set. Only the sample
-- functions set it (nightly reseed, provisioning, opening and leaving a sample).
--
-- A trigger rather than a policy, because policies do not bind definer functions or the
-- service key. The trigger is named zz_ so it fires after the existing org_id derivation
-- triggers (same-timing triggers fire in name order) and sees the final org_id.
--
-- Ruling R2: one raise inside a set-wide statement aborts that statement for every org.
--   (a) Removing a visitor's seat (sample_until is not null) is never blocked when no end
--       user is behind the statement (FK cascade from deleting the account, pg_cron, the
--       service key) or for the visitor themself. Anyone else removing someone else's seat
--       is refused unless the switch is on.
--   (b) The set-wide SQL jobs that could touch sample rows skip sample orgs:
--       expire_soft_bookings(), prune_email_log() and the airtable record log prune.
--       Their bodies are verbatim copies of the newest definitions with the single
--       addition of the sample filter. See the task report for the full audit.

-- ── Flags ───────────────────────────────────────────────────────────────────
alter table public.organizations
  add column sample_kind text null
    constraint organizations_sample_kind_check check (sample_kind in ('production', 'staffing')),
  add column sample_lang text null
    constraint organizations_sample_lang_check check (sample_lang in ('en', 'de'));

create unique index organizations_sample_kind_lang_uniq
  on public.organizations (sample_kind, sample_lang)
  where sample_kind is not null;

alter table public.org_memberships
  add column sample_until timestamptz null;

comment on column public.organizations.sample_kind is
  'Set on the shared read-only sample orgs (one per workspace type and language). Null for every real org.';
comment on column public.organizations.sample_lang is
  'Content language of a sample org. Null for every real org.';
comment on column public.org_memberships.sample_until is
  'Set on a visitor''s seat in a sample org: when the seat expires. Null for every ordinary membership.';

-- ── Helpers ─────────────────────────────────────────────────────────────────
create or replace function public.is_sample_org(p_org uuid)
returns boolean
language sql
stable
security definer
set search_path = public
as $$
  select exists (
    select 1 from public.organizations where id = p_org and sample_kind is not null
  );
$$;

-- Every role that can write a row must be able to run the guard's helpers (the trigger
-- runs as the writer), so PUBLIC keeps EXECUTE. Neither exposes more than a boolean.
grant execute on function public.is_sample_org(uuid) to anon, authenticated, service_role;

create or replace function public.sample_write_allowed()
returns boolean
language sql
stable
set search_path = public
as $$
  select coalesce(current_setting('showflow.sample_write', true), '') = 'on';
$$;

-- Every role that can write a row must be able to run the guard's helpers (the trigger
-- runs as the writer), so PUBLIC keeps EXECUTE. Neither exposes more than a boolean.
grant execute on function public.sample_write_allowed() to anon, authenticated, service_role;

-- ── The guard ───────────────────────────────────────────────────────────────
create or replace function public.guard_sample_readonly()
returns trigger
language plpgsql
set search_path = public
as $$
declare
  v_hit boolean := false;
begin
  if public.sample_write_allowed() then
    if tg_op = 'DELETE' then return old; end if;
    return new;
  end if;

  if tg_table_name = 'organizations' then
    -- The org row itself: judged by its own flag, before and after. This also stops
    -- creating a sample org, or flipping a real org into one (or back), without the switch.
    if tg_op <> 'INSERT' then
      v_hit := old.sample_kind is not null;
    end if;
    if not v_hit and tg_op <> 'DELETE' then
      v_hit := new.sample_kind is not null;
    end if;
  else
    -- R2(a): a visitor's seat can be removed when there is no end user behind the
    -- statement (auth.uid() is null: an FK cascade from deleting the account, pg_cron, the
    -- service key) or by the visitor themself. Everyone else needs the switch, which the
    -- sample functions and account anonymization set. Not current_user: inside any
    -- SECURITY DEFINER function that is the owner, so set_org_member_role could otherwise
    -- remove another visitor's seat.
    -- (Nested ifs: PL/pgSQL parses a statement when first reached, so a column that only
    -- org_memberships has must sit in a statement only org_memberships reaches.)
    if tg_table_name = 'org_memberships' and tg_op = 'DELETE' then
      if old.sample_until is not null
         and (auth.uid() is null or old.user_id = auth.uid()) then
        return old;
      end if;
    end if;

    if tg_op <> 'INSERT' then
      if old.org_id is not null and public.is_sample_org(old.org_id) then
        v_hit := true;
      end if;
    end if;
    if not v_hit and tg_op <> 'DELETE' then
      if new.org_id is not null and public.is_sample_org(new.org_id) then
        v_hit := true;
      end if;
    end if;
  end if;

  if v_hit then
    raise exception 'sample_read_only'
      using errcode = 'P0001',
            hint = 'This is a sample workspace. Changes are off.';
  end if;

  if tg_op = 'DELETE' then return old; end if;
  return new;
end;
$$;

revoke all on function public.guard_sample_readonly() from public, anon, authenticated;

-- Attach to every public base table with an org_id column. A table created later with an
-- org_id column must attach it in its own migration (pgTAP sample_readonly_guard asserts it).
do $$
declare
  r record;
begin
  for r in
    select c.table_name
      from information_schema.columns c
      join information_schema.tables t using (table_schema, table_name)
     where c.table_schema = 'public'
       and c.column_name = 'org_id'
       and t.table_type = 'BASE TABLE'
  loop
    execute format('drop trigger if exists zz_sample_readonly_guard on public.%I', r.table_name);
    execute format(
      'create trigger zz_sample_readonly_guard
         before insert or update or delete on public.%I
         for each row execute function public.guard_sample_readonly()',
      r.table_name);
  end loop;
end $$;

drop trigger if exists zz_sample_readonly_guard_org on public.organizations;
create trigger zz_sample_readonly_guard_org
  before insert or update or delete on public.organizations
  for each row execute function public.guard_sample_readonly();

-- ── R2(b): set-wide jobs skip sample orgs ──────────────────────────────────

-- Verbatim copy of 20260806151909_expire_offers_booking_flow_gate.sql with the single
-- addition of the sample filter. CREATE OR REPLACE keeps the existing grants.
CREATE OR REPLACE FUNCTION public.expire_soft_bookings()
RETURNS void
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
BEGIN
  -- Only expire untouched offers. Accepted holds (soft_booked) persist until a
  -- producer confirms or cancels them.
  UPDATE bookings
  SET status              = 'cancelled',
      cancelled_at        = now(),
      cancellation_reason = 'offer_expired'
  WHERE status = 'suggested'
    AND offer_expires_at IS NOT NULL
    AND offer_expires_at < now()
    -- Module gate: an unentitled org's pending offers are frozen, not drained.
    AND public.is_feature_enabled(org_id, 'booking_flow')
    -- Sample orgs are read-only and reseeded nightly; never expire their offers.
    AND NOT public.is_sample_org(org_id);
END;
$$;

-- Verbatim copy of 20260710233405_email_log_prune_and_anonymize.sql with the single
-- addition of the sample filter (org_id is nullable here: platform mail has none).
CREATE OR REPLACE FUNCTION public.prune_email_log()
RETURNS integer
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_days int := COALESCE((SELECT (value #>> '{}')::int FROM public.app_settings
                          WHERE org_id IS NULL AND key = 'email_log_retention_days'), 90);
  v_deleted int;
BEGIN
  DELETE FROM public.email_send_log
   WHERE created_at < now() - make_interval(days => v_days)
     AND (org_id IS NULL OR NOT public.is_sample_org(org_id));
  GET DIAGNOSTICS v_deleted = ROW_COUNT;
  RETURN v_deleted;
END;
$$;

-- Same job name and schedule as 20260901120000_prune_airtable_sync_record_log.sql;
-- cron.schedule with an existing name replaces the command in place.
SELECT cron.schedule(
  'prune-airtable-sync-record-log',
  '17 3 * * *',
  $$ DELETE FROM public.airtable_sync_record_log WHERE created_at < now() - interval '30 days' AND NOT public.is_sample_org(org_id) $$
);
