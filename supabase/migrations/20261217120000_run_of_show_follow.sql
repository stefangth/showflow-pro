-- Run of show follow view, B2 (plan docs/superpowers/plans/2026-12-17-run-of-show-follow-and-timer.md,
-- Task 2, Decision 8). On top of 20261217010000_run_of_show_live.sql (B1) and
-- 20261217100000_time_zones.sql.
--
-- run_of_show_follow_state(p_sheet): the live state for people who follow a show without
-- calling it. Admins and producers (run_of_show_live_can_read) and booked artists on the
-- date, when the entitlement and the org's artist access setting are on.
--
-- Why a narrowed SECURITY DEFINER read and not an artist SELECT policy on run_of_show_live:
-- a policy would hand a booked artist the whole row and put it in realtime, which carries
-- the caller's id (caller_user_id), the run id, the step sequence and keep_times. Those are
-- call-desk internals. RLS on run_of_show_live and run_of_show_live_log stays admin and
-- producer only; this function projects the row down to what a follower may see and the
-- client polls it (5 s while live or paused, 30 s otherwise). It never inserts: a sheet that
-- never went live answers the idle default of run_of_show_live_json.
--
-- Artists must also still be org members: this function is SECURITY DEFINER, so the
-- RESTRICTIVE org_isolation policy does not apply and a removed member with a stale
-- confirmed booking would otherwise pass. The state is built key by key, so the narrowing
-- holds by construction.
--
-- Answer: { "state": { sheet_id, state, current_row_id, current_started_at, paused_at,
-- paused_seconds, show_started_at, planned_start_at, ended_at, session, last_activity_at,
-- updated_at }, "server_now": timestamptz }. Never caller_user_id, caller_name, run_id,
-- step_seq, keep_times or org_id. The log (actual times per row) is not part of it.

create or replace function public.run_of_show_follow_state(p_sheet uuid)
returns jsonb
language plpgsql
stable
security definer
set search_path = public
as $$
declare
  v_org uuid;
  v_date uuid;
  v_live jsonb;
begin
  select s.org_id, s.show_date_id into v_org, v_date
    from public.run_of_show_sheets s
   where s.id = p_sheet;
  if v_org is null
     or auth.uid() is null
     or not (
       public.run_of_show_live_can_read(v_org)
       or (
         public.is_org_member(auth.uid(), v_org)
         and public.is_feature_enabled(v_org, 'run_of_show')
         and public.run_of_show_artists_allowed(v_org)
         and public.is_booked_on_show_date(auth.uid(), v_date)
       )
     ) then
    raise exception 'run_of_show_forbidden' using errcode = '42501';
  end if;
  v_live := public.run_of_show_live_json(p_sheet);
  return jsonb_build_object(
    'state', jsonb_build_object(
      'sheet_id', v_live->'sheet_id',
      'state', v_live->'state',
      'current_row_id', v_live->'current_row_id',
      'current_started_at', v_live->'current_started_at',
      'paused_at', v_live->'paused_at',
      'paused_seconds', v_live->'paused_seconds',
      'show_started_at', v_live->'show_started_at',
      'planned_start_at', v_live->'planned_start_at',
      'ended_at', v_live->'ended_at',
      'session', v_live->'session',
      'last_activity_at', v_live->'last_activity_at',
      'updated_at', v_live->'updated_at'
    ),
    'server_now', now()
  );
end;
$$;

revoke all on function public.run_of_show_follow_state(uuid) from public, anon;
grant execute on function public.run_of_show_follow_state(uuid) to authenticated;
