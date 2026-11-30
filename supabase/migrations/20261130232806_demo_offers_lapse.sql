-- Scene 3 tells the truth: unanswered offers lapse, holds do not.
--
-- In the product an accepted hold (soft_booked) never expires. Only an
-- unanswered offer (suggested) does: the hourly expire-offers cron runs
-- expire_soft_bookings() (latest body: 20260806151909), which sets
-- status = 'cancelled', cancelled_at = now(), cancellation_reason =
-- 'offer_expired'. The demo used to stage two 17:00 HOLDS and lapse them, which
-- showed prospects behaviour the product does not have (owner decision
-- 2026-12-01, plan decision 1b).
--
-- 1. seed_demo_org stages two unanswered tier-1 OFFERS instead (Elisa on the
--    today+9 date, Marco on the today+25 date), asked yesterday 19:00 Berlin.
--    Their deadline is the next 17:00 Europe/Berlin that is MORE than 24 hours
--    away: the Today board flags a tier "expires soon" when a suggested offer
--    in it is due within 24 hours, which would put both dates on the board at
--    the opening frame and spoil the "two new cards arrive" moment. The ids go
--    to cue_targets.lapse_offers, the deadline to cue_targets.lapse_deadline.
--    Lena's own accepted hold stays (scene 4). Pending offers count toward a
--    tier exactly as the holds did, so the at-risk story is still 3 / 5 / 4.
-- 2. run_demo_cue('run_clock_to_1700') cancels exactly those targets while they
--    are still suggested, writing the same columns as the sweep, and moves the
--    sim clock to the deadline. The drop_notifications text follows.
-- 3. Demo orgs seeded before this migration (production rows got seeded_on =
--    the deploy day from the column default and empty cue_targets) are stamped
--    stale, so the demo bar tells the rep to Reset instead of running dead cues.

create or replace function public.seed_demo_org(
  p_org uuid,
  p_volume text default 'full',
  p_actor uuid default null
)
returns void
language plpgsql
security definer
set search_path = public
as $$
declare
  v_show_count int := case when p_volume = 'small' then 3 else 6 end;
  v_artist_count int := case when p_volume = 'small' then 12 else 16 end;
  v_total int := v_show_count * 4;
  -- Date offsets (days from today), one row per show, four dates each.
  v_off int[] := array[
    [3, 25, 46, 63],
    [9, 30, 49, 66],
    [6, 28, 44, 60],
    [12, 33, 52, 68],
    [15, 36, 55, 70],
    [18, 39, 57, 69]];
  -- The show whose first date is the fill_date target (today+12).
  v_fill_show int := case when p_volume = 'small' then 3 else 4 end;
  v_city_ids uuid[] := array[]::uuid[];
  v_cast_id uuid;
  v_artist_ids uuid[] := array[]::uuid[];
  v_show_ids uuid[] := array[]::uuid[];
  v_id uuid;
  v_date_id uuid;
  v_offset int;
  v_role text;
  v_k int := 0;
  v_filled int := 0;
  v_first_open uuid;
  v_actor_date uuid;
  v_accept_target uuid;
  v_fill_target uuid;
  v_today date := (now() at time zone 'Europe/Berlin')::date;
  -- Scene 3's two unanswered offers: due at the next 17:00 Berlin that is more
  -- than 24 hours away (set below), so Today does not flag them "expires soon".
  v_lapse_deadline timestamptz := (v_today + 1 + time '17:00') at time zone 'Europe/Berlin';
  v_lapse_ids uuid[] := array[]::uuid[];
  v_offer_expiry timestamptz := ((v_today + 1 + time '23:00') at time zone 'Europe/Berlin');
  -- Autopilot's overnight asks: sent yesterday 19:00, answer due in two days.
  v_asked_at timestamptz := (v_today - 1 + time '19:00') at time zone 'Europe/Berlin';
  v_asked_expiry timestamptz := (v_today + 2 + time '23:00') at time zone 'Europe/Berlin';
  v_topup int;
  v_lena_expiry timestamptz := (v_today + 2 + time '17:00') at time zone 'Europe/Berlin';
  v_lena_offer_expiry timestamptz := (v_today + 2 + time '23:00') at time zone 'Europe/Berlin';
  i int;
  j int;
  m int;
begin
  if (select is_demo from public.organizations where id = p_org) is not true then
    raise exception 'seed_demo_org refused: % is not a demo org', p_org
      using errcode = 'raise_exception';
  end if;

  -- Seeding at or after 17:00 makes tomorrow's 17:00 24 hours away or less, so
  -- the offers run to the day after. Examples: 10:00 on day D -> D+1 17:00
  -- (31h away); 18:00 on day D -> D+2 17:00 (47h away).
  if v_lapse_deadline <= now() + interval '24 hours' then
    v_lapse_deadline := (v_today + 2 + time '17:00') at time zone 'Europe/Berlin';
  end if;

  -- Cities (4 for a multi-venue feel). Plain city names; venue names live on
  -- show_dates.venue below.
  for i in 1..4 loop
    insert into public.cities (org_id, name)
    values (p_org, (array['Köln','Bonn','Düsseldorf','Aachen'])[i])
    returning id into v_id;
    v_city_ids := v_city_ids || v_id;
  end loop;

  -- One cast bucket.
  insert into public.casts (org_id, name, description)
  values (p_org, 'Ensemble', 'Demo ensemble.') returning id into v_cast_id;

  -- Ladder: the one cast is first choice in every city.
  for i in 1..4 loop
    insert into public.cast_city_priority (org_id, cast_id, city_id, priority)
    values (p_org, v_cast_id, v_city_ids[i], 1);
  end loop;

  -- Artists. Index map used below: 1 Yasmin, 2 Elisa, 3 Marco, 4 Jonas, 5 Lena
  -- (the rep's linked artist, linked at the very end), 6 Amir ... 12 Ben.
  -- No login except Lena's; emails are non-routable.
  for i in 1..v_artist_count loop
    insert into public.artists (org_id, name, email, status, cast_role)
    values (
      p_org,
      (array['Yasmin Aydın','Elisa Brandt','Marco Reinsdorf','Jonas Vogt','Lena Hoffmann','Amir Kaya',
             'Sophie Neumann','Tobias Frank','Nora Baumann','Paul Richter','Mila Sanchez','Ben Kraus',
             'Hana Lindqvist','Omar Said','Frida Moll','Leon Weiss'])[i],
      'artist-' || i || '@demo.invalid',
      'active',
      (array['Performer','Vocalist','Dancer','Musician'])[1 + (i % 4)]
    ) returning id into v_id;
    v_artist_ids := v_artist_ids || v_id;
    insert into public.cast_members (org_id, cast_id, artist_id) values (p_org, v_cast_id, v_id);
  end loop;

  -- Shows. PL/pgSQL cannot `RETURNING ... INTO arr[i]`: capture into v_id first.
  for i in 1..v_show_count loop
    insert into public.shows (org_id, program, sub_program, category, description, status, main_cast_slots, understudy_slots, sort_order)
    values (
      p_org,
      (array['Hamlet','Die Zauberflöte','Faust','Der Sturm','La Bohème','Kabarett Nacht'])[i],
      'Spielzeit 26/27', 'Hauptbühne', 'Demo show.', 'active', 3, 1, i
    ) returning id into v_id;
    v_show_ids[i] := v_id;

    -- Eligibility: this show is open to the cast in every city, as first choice.
    for j in 1..4 loop
      insert into public.show_cast_eligibility (org_id, show_id, city_id, cast_id, priority)
      values (p_org, v_id, v_city_ids[j], v_cast_id, 1);
    end loop;
  end loop;

  -- See the header: no async hire-order drafts during the seed.
  perform set_config('showflow.demo_seeding', 'on', true);

  for i in 1..v_show_count loop
    for j in 0..3 loop
      v_k := v_k + 1;
      v_offset := v_off[i][j + 1];
      if i = v_fill_show and j = 0 then
        v_offset := 12;
      end if;

      insert into public.show_dates (org_id, show_id, date, city_id, venue, status, session_1, duration_minutes)
      values (
        p_org, v_show_ids[i],
        v_today + v_offset,
        v_city_ids[1 + ((i + j) % 4)],
        (array['Grand Theatre','Riverside Hall','Lakeside Arena','Werkstatt'])[1 + ((i + j) % 4)],
        'open', (array['19:30','15:00','20:00']::time[])[1 + (j % 3)], 90
      ) returning id into v_date_id;

      -- Staged dates. Every other date is either one of the last three (offers
      -- out) or fully filled.
      v_role := case
        when i = 1 and j = 0 then 'accept'      -- Yasmin's offer, today+3
        when i = 2 and j = 0 then 'holds'       -- Elisa's lapsing offer + Lena's hold, today+9
        when i = 1 and j = 1 then 'hold'        -- Marco's lapsing offer, today+25
        when i = v_fill_show and j = 0 then 'fill'  -- 2 of 3 main + understudy, today+12
        when i = 2 and j = 1 then 'lena_offer'  -- Lena's offer, today+30
        when v_k > v_total - 3 then 'offers'
        else 'filled'
      end;

      if v_role = 'accept' then
        v_actor_date := v_date_id;
        insert into public.bookings (org_id, show_date_id, artist_id, status, is_understudy, offer_tier, confirmed_at)
        values (p_org, v_date_id, v_artist_ids[4], 'confirmed', false, 1, now());
        insert into public.bookings (org_id, show_date_id, artist_id, status, offer_tier, offered_at, offer_expires_at)
        values (p_org, v_date_id, v_artist_ids[1], 'suggested', 1, now(), v_offer_expiry)
        returning id into v_accept_target;

      elsif v_role = 'holds' then
        insert into public.bookings (org_id, show_date_id, artist_id, status, is_understudy, offer_tier, confirmed_at)
        values (p_org, v_date_id, v_artist_ids[6], 'confirmed', false, 1, now());
        -- Elisa never answered: her offer lapses at the 17:00 cue.
        insert into public.bookings (org_id, show_date_id, artist_id, status, offer_tier, offered_at, offer_expires_at)
        values (p_org, v_date_id, v_artist_ids[2], 'suggested', 1, v_asked_at, v_lapse_deadline)
        returning id into v_id;
        v_lapse_ids := v_lapse_ids || v_id;
        -- Lena said yes: an accepted hold, which never expires.
        insert into public.bookings (org_id, show_date_id, artist_id, status, offer_tier, offered_at, offer_expires_at)
        values (p_org, v_date_id, v_artist_ids[5], 'soft_booked', 1, now(), v_lena_expiry);

      elsif v_role = 'hold' then
        insert into public.bookings (org_id, show_date_id, artist_id, status, is_understudy, offer_tier, confirmed_at)
        values (p_org, v_date_id, v_artist_ids[7], 'confirmed', false, 1, now());
        -- Marco never answered either: his offer lapses at the 17:00 cue.
        insert into public.bookings (org_id, show_date_id, artist_id, status, offer_tier, offered_at, offer_expires_at)
        values (p_org, v_date_id, v_artist_ids[3], 'suggested', 1, v_asked_at, v_lapse_deadline)
        returning id into v_id;
        v_lapse_ids := v_lapse_ids || v_id;

      elsif v_role = 'fill' then
        v_fill_target := v_date_id;
        insert into public.bookings (org_id, show_date_id, artist_id, status, is_understudy, offer_tier, confirmed_at)
        values (p_org, v_date_id, v_artist_ids[8], 'confirmed', false, 1, now()),
               (p_org, v_date_id, v_artist_ids[9], 'confirmed', false, 1, now()),
               (p_org, v_date_id, v_artist_ids[10], 'confirmed', true, 1, now());

      elsif v_role = 'lena_offer' then
        insert into public.bookings (org_id, show_date_id, artist_id, status, is_understudy, offer_tier, confirmed_at)
        values (p_org, v_date_id, v_artist_ids[11], 'confirmed', false, 1, now());
        insert into public.bookings (org_id, show_date_id, artist_id, status, offer_tier, offered_at, offer_expires_at)
        values (p_org, v_date_id, v_artist_ids[5], 'suggested', 1, now(), v_lena_offer_expiry);

      elsif v_role = 'filled' then
        -- 3 main + 1 understudy confirmed, four distinct artists rotating over the roster.
        for m in 0..3 loop
          insert into public.bookings (org_id, show_date_id, artist_id, status, is_understudy, confirmed_at)
          values (p_org, v_date_id, v_artist_ids[1 + ((v_filled * 4 + m) % v_artist_count)], 'confirmed', m = 3, now());
        end loop;
        v_filled := v_filled + 1;

      elsif v_role = 'offers' then
        -- Autopilot already has four offers out: nothing is waiting on a human.
        -- One cancelled row stays on the first such date for history.
        if v_first_open is null then
          v_first_open := v_date_id;
          insert into public.bookings (org_id, show_date_id, artist_id, status, offer_tier, cancelled_at, cancellation_reason)
          values (p_org, v_date_id, v_artist_ids[12], 'cancelled', 1, now(), 'Artist unavailable');
        end if;
      end if;

      -- Top-up offers so Autopilot fills these dates on its own: pending +
      -- accepted in tier 1 reaches the slot total (3 main + 1 understudy). Never
      -- Lena or Yasmin (their staged offers are the only suggested rows the
      -- scenes name), and never an artist already active on the date (the
      -- unique index, which also keeps Elisa and Marco off their own dates).
      v_topup := case v_role when 'holds' then 1 when 'hold' then 2 when 'offers' then 4 else 0 end;
      if v_topup > 0 then
        insert into public.bookings
          (org_id, show_date_id, artist_id, status, is_understudy, offer_tier, offered_at, offer_expires_at)
        select p_org, v_date_id, a.id, 'suggested', false, 1, v_asked_at, v_asked_expiry
        from public.artists a
        where a.org_id = p_org and a.id <> all (array[v_artist_ids[1], v_artist_ids[5]])
          and not exists (
            select 1 from public.bookings b2
            where b2.show_date_id = v_date_id and b2.artist_id = a.id and b2.status <> 'cancelled')
        order by hashtext(a.id::text || v_date_id::text)
        limit v_topup;
      end if;

      -- The "at risk" surface reads from tiers: every non-full date has tier 1.
      if v_role <> 'filled' then
        insert into public.show_date_offer_tiers (org_id, show_date_id, tier)
        values (p_org, v_date_id, 1);
      end if;
    end loop;
  end loop;

  perform set_config('showflow.demo_seeding', 'off', true);

  -- Hire orders: one of each of draft / issued / countersigned. Left UNLINKED
  -- (artist_id/show_date_id null) to skip the active-artist-date dedup and the
  -- org-derive cross-check; `data` carries the display payload.
  insert into public.hire_orders (org_id, order_no, status, data, fee_amount, fee_currency)
  values
    (p_org, 'HO-DEMO-0001', 'draft',
     jsonb_build_object('artist_name','Yasmin Aydın','show','Hamlet','date', to_char(v_today + 20,'DD.MM.YYYY')), 450.00, 'EUR'),
    (p_org, 'HO-DEMO-0002', 'issued',
     jsonb_build_object('artist_name','Elisa Brandt','show','Die Zauberflöte','date', to_char(v_today + 27,'DD.MM.YYYY')), 520.00, 'EUR'),
    (p_org, 'HO-DEMO-0003', 'countersigned',
     jsonb_build_object('artist_name','Marco Reinsdorf','show','Faust','date', to_char(v_today + 34,'DD.MM.YYYY')), 480.00, 'EUR');

  -- A chat thread with one message (from the actor, when known). No
  -- notifications are seeded: the scripted cues drop their own, and seeding the
  -- same messages here duplicated them.
  if p_actor is not null then
    insert into public.chats (org_id, show_date_id, created_by)
    values (p_org, v_actor_date, p_actor) returning id into v_id;
    insert into public.chat_messages (org_id, chat_id, user_id, body)
    values (p_org, v_id, p_actor, 'Willkommen. Alles bereit für die Vorstellung.');
  end if;

  -- Lena Hoffmann: one declared blocked date (a hold and an offer are staged above).
  insert into public.blocked_dates (org_id, artist_id, date, reason)
  values (p_org, v_artist_ids[5], v_today + 40, 'Urlaub');

  -- Link Lena to the rep's login last, so the confirmed-booking inserts above
  -- never notify the actor. wipe_demo_org deletes the artist rows, so the link
  -- goes with them.
  if p_actor is not null then
    update public.artists set user_id = p_actor where id = v_artist_ids[5];
    -- Also give the rep the artist role in this org (a user may hold several
    -- roles per org). The demo's "view as artist" persona is client-side only
    -- and ProtectedRoute checks REAL roles, so without this /availability
    -- bounces an org admin back to /today. wipe_demo_org keeps memberships.
    insert into public.org_memberships (org_id, user_id, role)
    values (p_org, p_actor, 'artist')
    on conflict do nothing;
  end if;

  -- Hire-order org settings so a fresh demo org can ISSUE a hire order out of the
  -- box (letterhead legal_name, a terms clause, a fee) plus an explicit countersign
  -- choice, which the Get running model reads as a presence check. Upserted so a
  -- re-seed refreshes them (wipe preserves app_settings).
  insert into public.app_settings (org_id, key, value) values
    (p_org, 'hire_order_letterhead', jsonb_build_object(
       'legal_name', 'Rheinbühne Köln GmbH',
       'address_lines', jsonb_build_array('Rheinuferstraße 12', '50667 Köln'),
       'registration_line', 'HRB 90210 Amtsgericht Köln')),
    (p_org, 'hire_order_terms', jsonb_build_object(
       'templates', jsonb_build_array(jsonb_build_object(
         'id', 'standard',
         'name', 'Standard',
         'clauses', jsonb_build_array(
           jsonb_build_object('title', 'Engagement',
             'body', 'Die Künstlerin oder der Künstler wird für die genannte Vorstellung engagiert.'),
           jsonb_build_object('title', 'Vergütung',
             'body', 'Die vereinbarte Vergütung ist am Vorstellungstag fällig.')))),
       'default_id', 'standard')),
    (p_org, 'hire_order_defaults', jsonb_build_object(
       'default_fee', 450,
       'currency', 'EUR',
       'default_fee_basis', 'per_date')),
    (p_org, 'hire_order_countersign', jsonb_build_object('mode', 'manual'))
  on conflict (org_id, key) do update set value = excluded.value, updated_at = now();

  -- Record the volume, the seed day and the exact rows the cues should hit
  -- (earliest-row selectors are ambiguous now the season has many matches).
  insert into public.demo_state (org_id, volume, seeded_on, cue_targets)
  values (p_org, p_volume, v_today, jsonb_build_object(
    'artist_accepts_offer', v_accept_target,
    'fill_date', v_fill_target,
    'lapse_offers', to_jsonb(v_lapse_ids),
    'lapse_deadline', v_lapse_deadline))
  on conflict (org_id) do update set
    volume = excluded.volume,
    seeded_on = excluded.seeded_on,
    cue_targets = excluded.cue_targets,
    updated_at = now();
end;
$$;

-- Service-role-only (mirrors the original): block direct anon/authenticated
-- calls and grant service_role explicitly in the same file.
revoke all on function public.seed_demo_org(uuid, text, uuid) from public, anon, authenticated;
grant execute on function public.seed_demo_org(uuid, text, uuid) to service_role;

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
  v_lapse_ids uuid[];
  v_deadline timestamptz;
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
    -- Lapse the two staged unanswered offers (cue_targets.lapse_offers) exactly
    -- the way the hourly expire_soft_bookings() sweep lapses an offer: same
    -- status, cancelled_at and cancellation_reason. Only rows still suggested,
    -- so a second click affects 0. Accepted holds are never touched.
    select coalesce(array(select jsonb_array_elements_text(
             case when jsonb_typeof(cue_targets->'lapse_offers') = 'array'
                  then cue_targets->'lapse_offers' else '[]'::jsonb end)::uuid), '{}'),
           nullif(cue_targets->>'lapse_deadline', '')::timestamptz
      into v_lapse_ids, v_deadline
    from public.demo_state where org_id = p_org;

    update public.bookings b
    set status              = 'cancelled',
        cancelled_at        = now(),
        cancellation_reason = 'offer_expired'
    where b.id = any(coalesce(v_lapse_ids, '{}'))
      and b.org_id = p_org
      and b.status = 'suggested';
    get diagnostics v_n = row_count;

    if v_deadline is not null then
      update public.demo_state set sim_now = v_deadline, updated_at = now()
        where org_id = p_org;
    end if;
    return jsonb_build_object('affected', v_n);

  elsif p_cue = 'drop_notifications' then
    if p_actor is not null then
      delete from public.notifications
        where user_id = p_actor and org_id = p_org and type = 'demo_cue';
      if v_de then
        insert into public.notifications (user_id, org_id, type, title, message, read) values
          (p_actor, p_org, 'demo_cue', 'Angebot angenommen', 'Yasmin Aydın hat zugesagt.', false),
          (p_actor, p_org, 'demo_cue', 'Frist läuft ab', 'Zwei Anfragen sind um 17:00 verfallen.', false),
          (p_actor, p_org, 'demo_cue', 'Vertrag bereit', 'Ein Engagementvertrag wartet auf Ausstellung.', false);
      else
        insert into public.notifications (user_id, org_id, type, title, message, read) values
          (p_actor, p_org, 'demo_cue', 'Offer accepted', 'Yasmin Aydın said yes.', false),
          (p_actor, p_org, 'demo_cue', 'Deadline today', 'Two offers lapsed at 17:00.', false),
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

-- 3. Stamp demo orgs seeded before this migration stale (see the header). A
-- current seed always records lapse_offers; a row without it (production rows
-- with the default empty cue_targets, or a build before this one) has a dead
-- 17:00 cue. Kept verbatim in supabase/tests/demo_state_stale_backfill.test.sql.
update public.demo_state set seeded_on = date '2000-01-01'
where not (cue_targets ? 'lapse_offers');
