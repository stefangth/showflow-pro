-- Shared sample workspace, final review fixes.
--
--  1. sample_available(kind, lang): lets the app hide the "see a finished example" card
--     until a seeded sample exists for the caller's workspace type and language (the first
--     deploy has none until sample-ops first runs). Same lookup as open_sample.
--  2. sample_stale_samples(): the samples whose content is not from today's Berlin date or
--     the current seed version. reseed_sample_orgs swallows a per-org failure (one broken
--     sample must not stop the others), so sample-ops asks this after the reseed and
--     answers 500 when any sample is left stale, which the cron health capture records.
--  3. org_memberships.sample_until can only be set by the sample functions (the write
--     switch), so an admin of a real org cannot create a hidden member.
--  4. Only the German samples carry language_packages (English samples must not flip a
--     German browser to German UI over English content).

-- ── 1. sample_available ─────────────────────────────────────────────────────
create or replace function public.sample_available(p_kind text, p_lang text)
returns boolean
language sql
stable
security definer
set search_path = public
as $$
  select exists (
    select 1
      from public.organizations o
      join public.sample_state s on s.org_id = o.id
     where o.sample_kind = p_kind
       and o.sample_lang in (coalesce(p_lang, 'en'), 'en')
       and s.seeded_on is not null
  );
$$;

revoke all on function public.sample_available(text, text) from public, anon;
grant execute on function public.sample_available(text, text) to authenticated, service_role;

-- ── 2. sample_stale_samples ─────────────────────────────────────────────────
create or replace function public.sample_stale_samples()
returns text[]
language sql
stable
security definer
set search_path = public
as $$
  select coalesce(array_agg(o.sample_kind || '/' || o.sample_lang order by o.sample_kind, o.sample_lang), '{}')
    from public.organizations o
    left join public.sample_state s on s.org_id = o.id
   where o.sample_kind is not null
     and (s.org_id is null
          or s.seeded_on is distinct from (now() at time zone 'Europe/Berlin')::date
          or s.seed_version < public.sample_seed_version());
$$;

revoke all on function public.sample_stale_samples() from public, anon, authenticated;
grant execute on function public.sample_stale_samples() to service_role;

-- ── 3. sample_until only through the sample functions ───────────────────────
create or replace function public.guard_sample_until()
returns trigger
language plpgsql
set search_path = public
as $$
begin
  if new.sample_until is not null
     and (tg_op = 'INSERT' or new.sample_until is distinct from old.sample_until)
     and not public.sample_write_allowed() then
    raise exception 'sample_until is set by the sample functions only'
      using errcode = 'P0001';
  end if;
  return new;
end;
$$;

revoke all on function public.guard_sample_until() from public, anon, authenticated;

drop trigger if exists org_memberships_guard_sample_until on public.org_memberships;
create trigger org_memberships_guard_sample_until
  before insert or update on public.org_memberships
  for each row execute function public.guard_sample_until();

-- ── 4. language_packages only on the German samples ─────────────────────────
do $$
declare
  v_prev text := coalesce(current_setting('showflow.sample_write', true), 'off');
begin
  perform set_config('showflow.sample_write', 'on', true);
  update public.org_entitlements e
     set enabled = false
    from public.organizations o
   where o.id = e.org_id
     and o.sample_kind is not null
     and o.sample_lang = 'en'
     and e.feature = 'language_packages'
     and e.enabled;
  perform set_config('showflow.sample_write', v_prev, true);
end $$;
