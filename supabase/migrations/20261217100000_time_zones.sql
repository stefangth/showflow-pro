-- Time zones (plan: docs/superpowers/plans/2026-12-17-time-zones.md).
--
-- One rule: venue things (show times, which day is today, the run of show
-- clock, live calling, share link expiry, daily send hours) use the date's
-- zone: the city's zone when set, else the workspace zone. Personal things
-- (answer by, chat, notifications) use the person's zone, else the zone their
-- device last reported. show_dates.date and session_1..3 stay zone-less wall
-- clock, so changing a zone never rewrites a stored time.

-- 1. Validation. A CHECK cannot call a stable function, so each table gets a
--    BEFORE trigger that rejects unknown IANA names.
create or replace function public.is_time_zone(p text)
returns boolean
language sql stable set search_path = pg_catalog as $$
  select p is not null and exists (select 1 from pg_catalog.pg_timezone_names where name = p);
$$;
grant execute on function public.is_time_zone(text) to authenticated, anon, service_role;

create or replace function public.time_zone_guard()
returns trigger
language plpgsql set search_path = public as $$
declare
  v_col text := tg_argv[0];
  v_val text := to_jsonb(new) ->> v_col;
begin
  if v_val is not null and not public.is_time_zone(v_val) then
    raise exception 'invalid_time_zone' using errcode = '22023', detail = v_val;
  end if;
  return new;
end;
$$;

-- 2. Columns.
alter table public.organizations add column time_zone text not null default 'Europe/Berlin';
alter table public.cities add column time_zone text;
alter table public.profiles add column time_zone text;
alter table public.profiles add column detected_time_zone text;

comment on column public.organizations.time_zone is 'Workspace IANA time zone. Venue times of dates without a city zone, daily send hours.';
comment on column public.cities.time_zone is 'IANA time zone for dates in this city (touring). Null: the workspace zone.';
comment on column public.profiles.time_zone is 'Chosen IANA time zone. Null: Automatic (detected_time_zone).';
comment on column public.profiles.detected_time_zone is 'IANA time zone the person''s device last reported at sign-in.';

create trigger organizations_time_zone_guard before insert or update of time_zone on public.organizations
  for each row execute function public.time_zone_guard('time_zone');
create trigger cities_time_zone_guard before insert or update of time_zone on public.cities
  for each row execute function public.time_zone_guard('time_zone');
create trigger profiles_time_zone_guard before insert or update of time_zone on public.profiles
  for each row execute function public.time_zone_guard('time_zone');
create trigger profiles_detected_time_zone_guard before insert or update of detected_time_zone on public.profiles
  for each row execute function public.time_zone_guard('detected_time_zone');

-- 3. Lookups.
create or replace function public.org_time_zone(p_org uuid)
returns text
language sql stable security definer set search_path = public as $$
  select coalesce((select o.time_zone from public.organizations o where o.id = p_org), 'Europe/Berlin');
$$;

create or replace function public.show_date_time_zone(p_show_date uuid)
returns text
language sql stable security definer set search_path = public as $$
  select coalesce(c.time_zone, o.time_zone, 'Europe/Berlin')
    from public.show_dates sd
    join public.organizations o on o.id = sd.org_id
    left join public.cities c on c.id = sd.city_id
   where sd.id = p_show_date;
$$;

-- The zone a person's own moments (deadlines, emails) are shown in.
create or replace function public.user_time_zone(p_user uuid, p_org uuid)
returns text
language sql stable security definer set search_path = public as $$
  select coalesce(
    (select coalesce(p.time_zone, p.detected_time_zone) from public.profiles p where p.user_id = p_user),
    public.org_time_zone(p_org));
$$;

-- Definer lookups that skip org isolation, so only server callers get them: the edge
-- functions (service role) and other definer functions. The app reads zones through
-- RLS on organizations / cities instead.
revoke all on function public.org_time_zone(uuid) from public, anon, authenticated;
revoke all on function public.show_date_time_zone(uuid) from public, anon, authenticated;
revoke all on function public.user_time_zone(uuid, uuid) from public, anon, authenticated;
grant execute on function public.org_time_zone(uuid) to service_role;
grant execute on function public.show_date_time_zone(uuid) to service_role;
grant execute on function public.user_time_zone(uuid, uuid) to service_role;

-- 4. Setter for the workspace zone (admin only, audited like other settings).
create or replace function public.set_org_time_zone(p_org uuid, p_zone text)
returns void
language plpgsql security definer set search_path = public as $$
declare
  v_caller uuid := auth.uid();
  v_old text;
begin
  if not public.has_org_role(v_caller, p_org, 'admin') then
    raise exception 'Forbidden: org admin only' using errcode = '42501';
  end if;
  if not public.is_time_zone(p_zone) then
    raise exception 'invalid_time_zone' using errcode = '22023', detail = p_zone;
  end if;
  select o.time_zone into v_old from public.organizations o where o.id = p_org for update;
  if v_old is distinct from p_zone then
    update public.organizations set time_zone = p_zone where id = p_org;
    insert into public.settings_audit_log (org_id, key, actor, old_value, new_value)
    values (p_org, 'time_zone', v_caller, to_jsonb(v_old), to_jsonb(p_zone));
  end if;
end;
$$;
revoke all on function public.set_org_time_zone(uuid, text) from public, anon;
grant execute on function public.set_org_time_zone(uuid, text) to authenticated, service_role;

-- 5. Live calling: "today" and the planned start in the date's zone, not
--    Berlin. Body as in 20261217010000_run_of_show_live.sql otherwise.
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
  v_zone text;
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
  select public.show_date_time_zone(s.show_date_id) into v_zone
    from public.run_of_show_sheets s where s.id = p_sheet;
  if v_date = (now() at time zone v_zone)::date and v_time is not null then
    v_planned := (v_date + v_time) at time zone v_zone;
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

-- Daily sends follow each workspace's own zone, so the digest crons must fire every hour:
-- the old UTC windows (16-19, 17-20) only reached 19:00/20:00 local for zones near Berlin.
-- Each function still sends once a day per org, in the hour its workspace zone matches.
SELECT cron.schedule('offer-digest','3 * * * *', $$
  WITH r AS (SELECT net.http_post(url:=private.functions_base_url() || '/functions/v1/send-offer-digest',
    headers:=jsonb_build_object('Content-Type','application/json','X-Cron-Secret', private.cron_secret()), body:='{}'::jsonb, timeout_milliseconds:=90000) AS request_id)
  INSERT INTO public.cron_health_dispatch (job_name, request_id) SELECT 'offer-digest', request_id FROM r;
$$);

SELECT cron.schedule('confirmation-digest','4 * * * *', $$
  WITH r AS (SELECT net.http_post(url:=private.functions_base_url() || '/functions/v1/send-confirmation-digest',
    headers:=jsonb_build_object('Content-Type','application/json','X-Cron-Secret', private.cron_secret()), body:='{}'::jsonb, timeout_milliseconds:=90000) AS request_id)
  INSERT INTO public.cron_health_dispatch (job_name, request_id) SELECT 'confirmation-digest', request_id FROM r;
$$);
