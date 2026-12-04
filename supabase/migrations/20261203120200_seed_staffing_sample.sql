-- Shared sample workspace, part 3: the staffing sample content.
--
-- seed_staffing_sample fills a staffing sample org ("Crew & Co Event Staffing"): four
-- clients with one event each, four skills, 16 artists, 24 shift dates. It mirrors the
-- shape of seed_demo_org (same story counts: 16 dates fully filled, 8 with tier-1 offers
-- out, 2 of those staged to lapse at 17:00 Berlin the day after tomorrow) and references
-- no real person: every artist has a null user_id (reseed_sample_org links the sample
-- artist afterwards), every email is @example.com.
--
-- The Everyone team is NOT created here. The artists insert trigger creates it because
-- the org's org_kind is 'staffing' (20261202011748_everyone_team.sql and later), so the
-- cities must exist before the first artist.
--
-- reseed_sample_org is re-created with ONE change: the staffing branch calls this
-- function instead of raising. Everything else is a verbatim copy of 20261203120100.

create or replace function public.seed_staffing_sample(p_org uuid, p_lang text default 'en')
returns void
language plpgsql
security definer
set search_path = public
as $$
declare
  v_today date := (now() at time zone 'Europe/Berlin')::date;
  v_de boolean := p_lang = 'de';
  v_lapse_deadline timestamptz := (v_today + 2 + time '17:00') at time zone 'Europe/Berlin';
  v_offer_expiry timestamptz := (v_today + 1 + time '23:00') at time zone 'Europe/Berlin';
  v_asked_at timestamptz := (v_today - 1 + time '19:00') at time zone 'Europe/Berlin';
  v_asked_expiry timestamptz := (v_today + 2 + time '23:00') at time zone 'Europe/Berlin';
  v_prev_seeding text := coalesce(current_setting('showflow.demo_seeding', true), 'off');
  v_sample_user uuid;
  v_city_ids uuid[] := array[]::uuid[];
  v_skill_ids uuid[] := array[]::uuid[];
  v_artist_ids uuid[] := array[]::uuid[];
  v_show_ids uuid[] := array[]::uuid[];
  v_skill_names text[] := array['Host','Bar staff','Promoter','Cloakroom'];
  v_names text[] := array['Mila Schröder','Jonas Albrecht','Selin Yıldız','Felix Brandt','Anja Kessler',
    'Tarek Nasser','Clara Fuchs','Lukas Engel','Maja Novak','Ole Hansen','Ines Costa','Pavel Horvat',
    'Greta Lang','Dario Conti','Lea Winter','Noah Berger'];
  v_emails text[] := array['mila.schroeder','jonas.albrecht','selin.yildiz','felix.brandt','anja.kessler',
    'tarek.nasser','clara.fuchs','lukas.engel','maja.novak','ole.hansen','ines.costa','pavel.horvat',
    'greta.lang','dario.conti','lea.winter','noah.berger'];
  v_clients text[] := array['Messe Berlin','Autohaus Nord','Stadtwerke','Kongresshaus'];
  v_events text[] := array['Trade fair','Car launch','Summer party','Medical congress'];
  v_venues text[] := array['Messe Halle 4','Showroom Nord','Stadtwerke Gelände','Kongresshaus Saal 1'];
  -- Slots per show: name, count, kind, skill index (1 Host, 2 Bar staff, 3 Promoter, 4 Cloakroom).
  -- Each show: 3 main + 1 understudy, like the demo.
  v_slots jsonb := '[
    [["Host",2,"main",1],["Promoter",1,"main",3],["Host",1,"understudy",1]],
    [["Host",1,"main",1],["Promoter",2,"main",3],["Promoter",1,"understudy",3]],
    [["Bar staff",2,"main",2],["Host",1,"main",1],["Bar staff",1,"understudy",2]],
    [["Host",2,"main",1],["Cloakroom",1,"main",4],["Cloakroom",1,"understudy",4]]]';
  -- Date offsets (days from today), six per show.
  v_off int[] := array[
    [3, 20, 34, 48, 62, 75],
    [9, 24, 38, 52, 66, 78],
    [6, 27, 41, 55, 69, 80],
    [12, 30, 45, 58, 72, 84]];
  v_cast_id uuid;
  v_id uuid;
  v_date_id uuid;
  v_slot_id uuid;
  v_role text;
  v_k int := 0;
  v_filled int := 0;
  v_first_open uuid;
  v_story_date uuid;
  v_topup int;
  v_aid int;
  v_elig int[];
  v_crew int[] := array[]::int[];
  s jsonb;
  i int;
  j int;
  m int;
begin
  if p_lang is null or p_lang not in ('en', 'de') then
    raise exception 'seed_staffing_sample: unknown language %', p_lang
      using errcode = 'raise_exception';
  end if;
  if (select sample_kind from public.organizations where id = p_org) is distinct from 'staffing'
     or not public.sample_write_allowed() then
    raise exception 'seed_staffing_sample refused: % is not a staffing sample org or writes are off', p_org
      using errcode = 'raise_exception';
  end if;

  select artist_user_id into v_sample_user from public.sample_state where org_id = p_org;

  -- Skills outlive a wipe (it does not touch them): reuse by name.
  for i in 1..4 loop
    insert into public.skills (org_id, name) values (p_org, v_skill_names[i])
    on conflict (org_id, name) do update set archived_at = null
    returning id into v_id;
    v_skill_ids := v_skill_ids || v_id;
  end loop;

  -- Cities first: the Everyone team ranks itself first choice in the cities that exist
  -- when the first artist is inserted.
  for i in 1..3 loop
    insert into public.cities (org_id, name)
    values (p_org, (array['Berlin','Hamburg','München'])[i]) returning id into v_id;
    v_city_ids := v_city_ids || v_id;
  end loop;

  -- Artists. No login (the sample artist is linked by the reseed); mixed skills: everyone
  -- has one primary skill, every third artist a second one. The trigger puts each into the
  -- Everyone team.
  for i in 1..16 loop
    insert into public.artists (org_id, name, email, status)
    values (p_org, v_names[i], v_emails[i] || '@example.com', 'active')
    returning id into v_id;
    v_artist_ids := v_artist_ids || v_id;
    insert into public.artist_skills (artist_id, skill_id) values (v_id, v_skill_ids[1 + ((i - 1) % 4)]);
    if i % 3 = 0 then
      insert into public.artist_skills (artist_id, skill_id) values (v_id, v_skill_ids[1 + (i % 4)]);
    end if;
  end loop;

  select id into v_cast_id from public.casts where org_id = p_org and auto_kind = 'everyone';
  if v_cast_id is null then
    raise exception 'seed_staffing_sample: % has no Everyone team (is org_kind staffing?)', p_org
      using errcode = 'raise_exception';
  end if;

  -- Shows: client = program, event = sub_program. The slot triggers derive the slot
  -- counts and show_required_skills.
  for i in 1..4 loop
    insert into public.shows (org_id, program, sub_program, category, description, status, sort_order)
    values (p_org, v_clients[i], v_events[i], 'Event', 'Sample client.', 'active', i)
    returning id into v_id;
    v_show_ids[i] := v_id;

    for j in 0..2 loop
      s := v_slots -> (i - 1) -> j;
      insert into public.show_slots (show_id, name, slot_count, kind, sort_order)
      values (v_id, s ->> 0, (s ->> 1)::smallint, s ->> 2, j)
      returning id into v_slot_id;
      insert into public.show_slot_required_skills (slot_id, skill_id)
      values (v_slot_id, v_skill_ids[(s ->> 3)::int]);
    end loop;

    for j in 1..3 loop
      insert into public.show_cast_eligibility (org_id, show_id, city_id, cast_id, priority)
      values (p_org, v_id, v_city_ids[j], v_cast_id, 1);
    end loop;
  end loop;

  -- No async hire-order drafts during the seed (same switch as the demo seed).
  perform set_config('showflow.demo_seeding', 'on', true);

  for i in 1..4 loop
    -- Who may work this client: artists (never Mila, index 1) holding at least one skill a
    -- slot of the show requires. Every booking below is drawn from this list, so no shift
    -- is staffed by someone without its skill.
    select array_agg(x.idx order by x.idx) into v_elig
      from generate_subscripts(v_artist_ids, 1) as x(idx)
     where x.idx <> 1
       and exists (
         select 1
           from public.artist_skills ask
           join public.show_slot_required_skills r on r.skill_id = ask.skill_id
           join public.show_slots sl on sl.id = r.slot_id
          where sl.show_id = v_show_ids[i] and ask.artist_id = v_artist_ids[x.idx]);

    for j in 0..5 loop
      v_k := v_k + 1;
      insert into public.show_dates (org_id, show_id, date, city_id, venue, status, session_1, duration_minutes)
      values (
        p_org, v_show_ids[i], v_today + v_off[i][j + 1],
        v_city_ids[1 + ((i + j) % 3)], v_venues[i], 'open',
        (array['09:00','14:00','17:00']::time[])[1 + (j % 3)], 360
      ) returning id into v_date_id;

      -- Staged dates; every other date is either one of the last four (offers out) or filled.
      v_role := case
        when i = 2 and j = 0 then 'lapse'          -- today+9, one offer lapses
        when i = 1 and j = 1 then 'lapse'          -- today+20, one offer lapses
        when i = 2 and j = 1 then 'mila_offer'     -- today+24
        when i = 3 and j = 1 then 'mila_offer'     -- today+27
        when v_k > 20 then 'offers'
        else 'filled'
      end;

      if v_role = 'filled' then
        -- 3 main + 1 understudy confirmed. The first date has Mila (a Host, her one
        -- confirmed booking); every later date rotates over the show's skilled artists,
        -- never Mila. Four consecutive picks from a list of eight or more are distinct.
        for m in 0..3 loop
          if v_k = 1 then
            v_aid := case when m = 0 then 1 else v_elig[m] end;
            v_crew := v_crew || v_aid;
          else
            v_aid := v_elig[1 + (((v_filled - 1) * 4 + m) % cardinality(v_elig))];
          end if;
          insert into public.bookings (org_id, show_date_id, artist_id, status, is_understudy, confirmed_at)
          values (p_org, v_date_id, v_artist_ids[v_aid], 'confirmed', m = 3, now());
        end loop;
        if v_k = 1 then
          v_story_date := v_date_id;
        end if;
        v_filled := v_filled + 1;

      elsif v_role = 'lapse' then
        -- One confirmed; one offer nobody answered, lapsing at 17:00 Berlin.
        insert into public.bookings (org_id, show_date_id, artist_id, status, is_understudy, offer_tier, confirmed_at)
        values (p_org, v_date_id, v_artist_ids[case when i = 2 then 7 else 11 end], 'confirmed', false, 1, now());
        insert into public.bookings (org_id, show_date_id, artist_id, status, offer_tier, offered_at, offer_expires_at)
        values (p_org, v_date_id, v_artist_ids[case when i = 2 then 3 else 15 end], 'suggested', 1, v_asked_at, v_lapse_deadline);

      elsif v_role = 'mila_offer' then
        insert into public.bookings (org_id, show_date_id, artist_id, status, is_understudy, offer_tier, confirmed_at)
        values (p_org, v_date_id, v_artist_ids[case when i = 2 then 9 else 10 end], 'confirmed', false, 1, now());
        insert into public.bookings (org_id, show_date_id, artist_id, status, offer_tier, offered_at, offer_expires_at)
        values (p_org, v_date_id, v_artist_ids[1], 'suggested', 1, now(), v_offer_expiry);

      else
        -- 'offers': one cancelled row stays on the first such date for history.
        if v_first_open is null then
          v_first_open := v_date_id;
          insert into public.bookings (org_id, show_date_id, artist_id, status, offer_tier, cancelled_at, cancellation_reason)
          values (p_org, v_date_id, v_artist_ids[12], 'cancelled', 1, now(),
            case when v_de then 'Nicht verfügbar' else 'Artist unavailable' end);
        end if;
      end if;

      -- Top-up offers so Autopilot fills the open dates on its own. Never Mila (her two
      -- open offers are staged above) and never an artist already active on the date.
      v_topup := case v_role when 'lapse' then 2 when 'mila_offer' then 2 when 'offers' then 4 else 0 end;
      if v_topup > 0 then
        insert into public.bookings
          (org_id, show_date_id, artist_id, status, is_understudy, offer_tier, offered_at, offer_expires_at)
        select p_org, v_date_id, a.id, 'suggested', false, 1, v_asked_at, v_asked_expiry
        from public.artists a
        where a.org_id = p_org and a.id <> v_artist_ids[1]
          and a.id = any (select v_artist_ids[e] from unnest(v_elig) as e)
          and not exists (
            select 1 from public.bookings b2
            where b2.show_date_id = v_date_id and b2.artist_id = a.id and b2.status <> 'cancelled')
        order by hashtext(a.id::text || v_date_id::text)
        limit v_topup;
      end if;

      if v_role <> 'filled' then
        insert into public.show_date_offer_tiers (org_id, show_date_id, tier)
        values (p_org, v_date_id, 1);
      end if;
    end loop;
  end loop;

  perform set_config('showflow.demo_seeding', v_prev_seeding, true);

  -- Three issued hire orders, unlinked (no PDFs); `data` carries the display payload.
  -- They name the three crew booked beside Mila on the first date.
  insert into public.hire_orders (org_id, order_no, status, data, fee_amount, fee_currency)
  values
    (p_org, 'HO-SAMPLE-0001', 'issued',
     jsonb_build_object('artist_name', v_names[v_crew[2]], 'show', v_clients[1], 'date', to_char(v_today + 3, 'YYYY-MM-DD')), 180.00, 'EUR'),
    (p_org, 'HO-SAMPLE-0002', 'issued',
     jsonb_build_object('artist_name', v_names[v_crew[3]], 'show', v_clients[1], 'date', to_char(v_today + 3, 'YYYY-MM-DD')), 160.00, 'EUR'),
    (p_org, 'HO-SAMPLE-0003', 'issued',
     jsonb_build_object('artist_name', v_names[v_crew[4]], 'show', v_clients[1], 'date', to_char(v_today + 3, 'YYYY-MM-DD')), 170.00, 'EUR');

  -- One chat thread, written by the sample artist login when there is one.
  if v_sample_user is not null then
    insert into public.chats (org_id, show_date_id, created_by)
    values (p_org, v_story_date, v_sample_user) returning id into v_id;
    insert into public.chat_messages (org_id, chat_id, user_id, body)
    values (p_org, v_id, v_sample_user,
      case when v_de then 'Willkommen. Alles bereit für den Einsatz.'
           else 'Welcome. Everything is ready for the shift.' end);
  end if;

  -- Three artists with one declared blocked date each. A blocked date may not sit on an
  -- active booking (enforce_blocked_date_no_active_booking), so each takes the preferred
  -- artist or, if they work that day, the next free one (never Mila).
  insert into public.blocked_dates (org_id, artist_id, date, reason)
  select p_org, v_artist_ids[c.idx], v_today + b.off, case when v_de then 'Urlaub' else 'Holiday' end
    from (values (5, 40), (9, 45), (14, 50)) as b(pref, off)
    cross join lateral (
      select 2 + ((b.pref - 2 + g) % 15) as idx
        from generate_series(0, 14) as g
       where not exists (
         select 1
           from public.bookings bk
           join public.show_dates sd on sd.id = bk.show_date_id
          where bk.artist_id = v_artist_ids[2 + ((b.pref - 2 + g) % 15)]
            and sd.date = v_today + b.off
            and bk.status <> 'cancelled')
       order by g
       limit 1) as c;

  -- Hire-order settings so the sample can issue an order out of the box.
  insert into public.app_settings (org_id, key, value) values
    (p_org, 'hire_order_letterhead', jsonb_build_object(
       'legal_name', 'Crew & Co Event Staffing GmbH',
       'address_lines', jsonb_build_array('Alsterufer 21', '20354 Hamburg'),
       'registration_line', 'HRB 90211 Amtsgericht Hamburg')),
    (p_org, 'hire_order_terms', jsonb_build_object(
       'templates', jsonb_build_array(jsonb_build_object(
         'id', 'standard',
         'name', 'Standard',
         'clauses', jsonb_build_array(
           jsonb_build_object('title', case when v_de then 'Einsatz' else 'Engagement' end,
             'body', case when v_de
               then 'Die Aushilfe wird für den genannten Einsatz gebucht.'
               else 'The staff member is booked for the shift named above.' end),
           jsonb_build_object('title', case when v_de then 'Vergütung' else 'Fee' end,
             'body', case when v_de
               then 'Die vereinbarte Vergütung ist am Einsatztag fällig.'
               else 'The agreed fee is due on the day of the shift.' end)))),
       'default_id', 'standard')),
    (p_org, 'hire_order_defaults', jsonb_build_object(
       'default_fee', 170,
       'currency', 'EUR',
       'default_fee_basis', 'per_date')),
    (p_org, 'hire_order_countersign', jsonb_build_object('mode', 'manual'))
  on conflict (org_id, key) do update set value = excluded.value, updated_at = now();
end;
$$;

revoke all on function public.seed_staffing_sample(uuid, text) from public, anon, authenticated;
grant execute on function public.seed_staffing_sample(uuid, text) to service_role;

create or replace function public.reseed_sample_org(p_org uuid)
returns void
language plpgsql
security definer
set search_path = public
as $$
declare
  v_kind text;
  v_lang text;
  v_state public.sample_state%rowtype;
  v_prev text := coalesce(current_setting('showflow.sample_write', true), 'off');
begin
  select sample_kind, sample_lang into v_kind, v_lang
    from public.organizations where id = p_org;
  if v_kind is null then
    raise exception 'reseed_sample_org refused: % is not a sample org', p_org
      using errcode = 'raise_exception';
  end if;
  select * into v_state from public.sample_state where org_id = p_org;
  if not found then
    raise exception 'reseed_sample_org: % has no sample_state row', p_org
      using errcode = 'raise_exception';
  end if;
  perform set_config('showflow.sample_write', 'on', true);

  perform public.wipe_demo_org(p_org);
  if v_kind = 'staffing' then
    perform public.seed_staffing_sample(p_org, v_lang);
  else
    perform public.seed_demo_org(p_org, 'full', null, v_lang);
  end if;

  if v_state.artist_user_id is not null then
    update public.artists set user_id = v_state.artist_user_id
     where org_id = p_org and name = v_state.artist_name;
  end if;

  update public.sample_state
     set seeded_on = (now() at time zone 'Europe/Berlin')::date,
         seed_version = public.sample_seed_version()
   where org_id = p_org;

  perform set_config('showflow.sample_write', v_prev, true);
end;
$$;

