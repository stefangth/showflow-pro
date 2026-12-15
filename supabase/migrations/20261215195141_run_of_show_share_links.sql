-- Run of show share links: per-IP throttle for the public run-of-show-view function.
--
-- run-of-show-view is a public GET (verify_jwt = false) that anyone with a share link
-- polls every 30 seconds. It throttles each caller IP to a fixed number of requests
-- per window through claim_public_link_slot below, then resolves the token.
--
-- * The IP is never stored. The bucket key is an HMAC-SHA-256 of the IP computed at
--   the edge, keyed by a subkey derived from SUPABASE_SERVICE_ROLE_KEY, so this table
--   only ever sees an opaque hash (no new secret to set; rotating that key only resets
--   the counters). A keyed IP hash is still pseudonymous personal data, so the privacy
--   policy and the Trust Center retention table name it.
-- * The throttle fails open: when the RPC errors, the function logs and serves. It
--   protects availability and is not an access check (the token, revoked/expired
--   checks and the entitlement are the access checks).
-- * Rows live at most about 90 minutes after an IP's last request, inside the two
--   hours the privacy policy states: a window lasts a minute, and the hourly
--   prune-public-link-throttle job deletes every row whose window started over 30
--   minutes ago (a row can wait up to an hour past that for the next run).
--
-- Platform infrastructure keyed by an IP hash, NOT org-scoped and NOT tenant data:
-- there is no org_id, so no RESTRICTIVE org_isolation policy and no
-- zz_sample_readonly_guard (the same reasoning as auth_link_throttle in
-- 20260809170000_auth_link_throttle.sql).

create table public.public_link_throttle (
  bucket       text        primary key,
  window_start timestamptz not null default now(),
  hits         int         not null default 1
);

alter table public.public_link_throttle enable row level security;
-- No policies for anon/authenticated: written and read ONLY by the service-role edge
-- function (bypasses RLS) via the RPC below. RLS enabled + zero policies = deny-all.

-- Explicit grants: newer Supabase CLI strips implicit table grants on fresh local stacks.
revoke all on public.public_link_throttle from anon, authenticated;
grant all on public.public_link_throttle to service_role;

-- Index the prune predicate so the hourly delete stays index-backed.
create index public_link_throttle_window_start_idx on public.public_link_throttle (window_start);

-- Atomic fixed-window claim. One statement: a new bucket starts at hits 1; a bucket
-- whose window is older than p_window_seconds restarts at hits 1 from now; otherwise
-- hits goes up by one. Returns true while hits is within p_limit.
create or replace function public.claim_public_link_slot(
  p_bucket text,
  p_limit int,
  p_window_seconds int
) returns boolean
language sql
security definer
set search_path = public
as $$
  insert into public.public_link_throttle as t (bucket, window_start, hits)
  values (p_bucket, now(), 1)
  on conflict (bucket) do update
    set window_start = case
          when t.window_start < now() - make_interval(secs => p_window_seconds) then now()
          else t.window_start
        end,
        hits = case
          when t.window_start < now() - make_interval(secs => p_window_seconds) then 1
          else t.hits + 1
        end
  returning hits <= p_limit;
$$;

-- Revoke from PUBLIC (functions grant EXECUTE to PUBLIC by default; revoking from
-- anon/authenticated alone would leave that inherited grant intact). Only the service
-- role may call it (run-of-show-view uses deps.admin).
revoke all on function public.claim_public_link_slot(text, int, int) from public, anon, authenticated;
grant execute on function public.claim_public_link_slot(text, int, int) to service_role;

-- Idempotent: drop any prior instance of this job first (mirrors
-- 20260901120000_prune_airtable_sync_record_log.sql).
DO $$
BEGIN
  PERFORM cron.unschedule(jobname)
  FROM cron.job
  WHERE jobname = 'prune-public-link-throttle';
EXCEPTION WHEN OTHERS THEN NULL;
END $$;

-- Hourly at minute 47 (no overlap with the on-the-hour jobs).
SELECT cron.schedule(
  'prune-public-link-throttle',
  '47 * * * *',
  $$ delete from public.public_link_throttle where window_start < now() - interval '30 minutes' $$
);
