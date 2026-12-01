-- The demo fill_date cue goes through an accepted offer. It used to INSERT
-- bookings straight as 'confirmed', so the Today board's Done-for-you feed
-- (which reads suggested -> confirmed rows in booking_audit_log) never showed
-- who took the part. Now each new booking is inserted 'suggested' on the date's
-- open offer tier, then exactly those ids are updated to 'confirmed', so the
-- real audit trigger writes one suggested -> confirmed row per booking.
--
-- Only the fill_date branch changed. affected still counts bookings confirmed.
-- Suggested rows do not count toward fully_filled (compute_show_date_status
-- counts confirmed only), so dispatch_hire_order_drafts still fires once.

create or replace function public.run_demo_cue(
  p_org uuid,
  p_cue text,
  p_actor uuid default null,
  p_lang text default 'en'
)
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  v_target uuid;
  v_main_cap int;
  v_us_cap int;
  v_conf_main int;
  v_conf_us int;
  v_need_main int;
  v_need_us int;
  v_n int := 0;
  v_tier int;
  v_ids uuid[] := '{}';
  v_new uuid[];
  v_total int := 0;
  v_deadline timestamptz := (current_date + time '17:00') at time zone 'Europe/Berlin';
  v_de boolean := p_lang = 'de';
begin
  if (select is_demo from public.organizations where id = p_org) is not true then
    raise exception 'run_demo_cue refused: % is not a demo org', p_org
      using errcode = 'raise_exception';
  end if;

  if p_cue = 'artist_accepts_offer' then
    -- Promote the staged offer (cue_targets) while it is still suggested.
    update public.bookings b set status = 'soft_booked', offered_at = coalesce(offered_at, now())
    where b.id = (select nullif(cue_targets->>'artist_accepts_offer', '')::uuid
                    from public.demo_state where org_id = p_org)
      and b.org_id = p_org
      and b.status = 'suggested';
    get diagnostics v_n = row_count;
    return jsonb_build_object('affected', v_n);

  elsif p_cue = 'run_clock_to_1700' then
    -- Scripted expiry of the staged soft_booked holds (not the expire-offers cron).
    update public.bookings b set status = 'cancelled', cancelled_at = now(),
      cancellation_reason = 'Offer expired'
    from public.show_dates d
    where d.id = b.show_date_id and d.org_id = p_org
      and b.status = 'soft_booked' and b.offer_expires_at is not null
      and b.offer_expires_at <= v_deadline;
    get diagnostics v_n = row_count;
    update public.demo_state set sim_now = v_deadline, updated_at = now()
      where org_id = p_org;
    return jsonb_build_object('affected', v_n);

  elsif p_cue = 'drop_notifications' then
    if p_actor is not null then
      delete from public.notifications
        where user_id = p_actor and org_id = p_org and type = 'demo_cue';
      if v_de then
        insert into public.notifications (user_id, org_id, type, title, message, read) values
          (p_actor, p_org, 'demo_cue', 'Angebot angenommen', 'Yasmin Aydın hat zugesagt.', false),
          (p_actor, p_org, 'demo_cue', 'Frist läuft ab', 'Zwei Angebote laufen heute um 17:00 ab.', false),
          (p_actor, p_org, 'demo_cue', 'Vertrag bereit', 'Ein Engagementvertrag wartet auf Ausstellung.', false);
      else
        insert into public.notifications (user_id, org_id, type, title, message, read) values
          (p_actor, p_org, 'demo_cue', 'Offer accepted', 'Yasmin Aydın said yes.', false),
          (p_actor, p_org, 'demo_cue', 'Deadline today', 'Two offers lapse today at 17:00.', false),
          (p_actor, p_org, 'demo_cue', 'Contract ready', 'A hire order is ready to issue.', false);
      end if;
      get diagnostics v_n = row_count;
    end if;
    return jsonb_build_object('affected', v_n);

  elsif p_cue = 'fill_date' then
    -- Fill the staged date (cue_targets) while it is still partially_filled:
    -- confirm bookings up to the show's slot caps so it reaches fully_filled
    -- and fires the real dispatch_hire_order_drafts trigger.
    select d.id, s.main_cast_slots, coalesce(s.understudy_slots, 0)
      into v_target, v_main_cap, v_us_cap
    from public.show_dates d
    join public.shows s on s.id = d.show_id
    where d.org_id = p_org and d.status = 'partially_filled'
      and d.id = (select nullif(cue_targets->>'fill_date', '')::uuid
                    from public.demo_state where org_id = p_org);

    if v_target is not null then
      select
        count(*) filter (where status = 'confirmed' and not is_understudy),
        count(*) filter (where status = 'confirmed' and is_understudy)
        into v_conf_main, v_conf_us
      from public.bookings where show_date_id = v_target;

      v_need_main := greatest(v_main_cap - coalesce(v_conf_main, 0), 0);
      v_need_us := greatest(v_us_cap - coalesce(v_conf_us, 0), 0);

      -- The date's open offer tier (the seed opens tier 1 on every non-full date).
      select coalesce(
        (select min(t.tier) from public.show_date_offer_tiers t
          where t.show_date_id = v_target and t.closed_at is null), 1)
        into v_tier;

      if v_need_main > 0 then
        with ins as (
          insert into public.bookings
            (org_id, show_date_id, artist_id, status, is_understudy, offer_tier, offered_at)
          select p_org, v_target, a.id, 'suggested', false, v_tier, now()
          from public.artists a
          where a.org_id = p_org
            and not exists (
              select 1 from public.bookings b2
              where b2.show_date_id = v_target and b2.artist_id = a.id and b2.status <> 'cancelled'
            )
          order by a.name
          limit v_need_main
          returning id
        )
        select coalesce(array_agg(id), '{}') into v_new from ins;
        v_ids := v_ids || v_new;
      end if;

      if v_need_us > 0 then
        with ins as (
          insert into public.bookings
            (org_id, show_date_id, artist_id, status, is_understudy, offer_tier, offered_at)
          select p_org, v_target, a.id, 'suggested', true, v_tier, now()
          from public.artists a
          where a.org_id = p_org
            and not exists (
              select 1 from public.bookings b2
              where b2.show_date_id = v_target and b2.artist_id = a.id and b2.status <> 'cancelled'
            )
          order by a.name
          limit v_need_us
          returning id
        )
        select coalesce(array_agg(id), '{}') into v_new from ins;
        v_ids := v_ids || v_new;
      end if;

      -- Every artist says yes: confirm exactly the offers just made.
      if cardinality(v_ids) > 0 then
        update public.bookings set status = 'confirmed', confirmed_at = now()
        where id = any(v_ids) and status = 'suggested';
        get diagnostics v_total = row_count;
      end if;
    end if;
    return jsonb_build_object('affected', v_total);

  else
    raise exception 'run_demo_cue: unknown cue %', p_cue using errcode = 'raise_exception';
  end if;
end;
$$;

revoke all on function public.run_demo_cue(uuid, text, uuid, text) from public, anon, authenticated;
grant execute on function public.run_demo_cue(uuid, text, uuid, text) to service_role;
