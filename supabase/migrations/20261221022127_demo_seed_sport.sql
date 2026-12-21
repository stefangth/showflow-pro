-- Sport demo seed: a sport demo org gets the sport season, not the theatre one.
-- Spec: docs/superpowers/specs/2026-12-21-sport-demo-seed-design.md
-- Plan: docs/superpowers/plans/2026-12-21-sport-demo-seed.md
--
-- Until now seed_demo_org never read org_kind, so a sport demo org (DEMO 2) was filled
-- with Carmen, Faust and Hamlet. The sport season lived only in seed_sport_sample, which
-- refuses every org but the two shared sport samples.
--
-- 1. seed_sport_season(p_org, p_lang, p_person_user, p_demo): the body of
--    seed_sport_sample (20261219120000_sport_samples.sql), verbatim, plus the demo story
--    when p_demo is true:
--      * game 4 (today+10) gets one more offer, sent last night, from contractor 6
--        (Aaliyah Price / Ben Schuster): the artist_accepts_offer cue target;
--      * game 5 (Rivalry night, today+13) has 2 of 3 main roles confirmed and no standby:
--        the fill_date cue target (its slot totals come from the named slots);
--      * the two offers lapsing at 17:00 (games 4 and 7) are the lapse_offers;
--      * contracts are HO-DEMO-000n, and the US date format is NOT written: a demo org
--        keeps its own time zone and date format (owner, 2026-12-21).
--    Returns the cue targets plus the sample person's artist id.
-- 2. seed_sport_sample keeps its guard and now calls seed_sport_season(..., false). Its
--    output is unchanged (seed_sport_sample.test.sql guards that).
-- 3. seed_demo_sport(p_org, p_volume, p_actor, p_lang): the season with p_demo, the rep
--    linked to the sample person (contractor 1) with the artist role, and demo_state with
--    the cue targets. There is no small sport volume: p_volume is only recorded.
-- 4. seed_demo_org: a verbatim copy of 20261215214500_demo_seed_run_of_show.sql with one
--    change: a sport demo org (is_demo, no sample_kind, org_kind sport) is handed to
--    seed_demo_sport. Theatre demos and the production samples seed exactly as before.
-- 5. run_demo_cue: a verbatim copy of 20261201101352_demo_polish.sql with one change:
--    drop_notifications names the person the accept cue targets (Yasmin in the theatre
--    seed, the fallback when there is no target) and, for sport, says contract / Vertrag.
--
-- wipe_demo_org needs no change: it already clears everything the sport season writes.

-- ── 1. seed_sport_season ────────────────────────────────────────────────────
create or replace function public.seed_sport_season(
  p_org uuid,
  p_lang text,
  p_person_user uuid,
  p_demo boolean
)
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  v_de boolean := p_lang = 'de';
  v_tz text;
  v_today date;
  v_lapse_deadline timestamptz;
  v_offer_expiry timestamptz;
  v_asked_at timestamptz;
  v_asked_expiry timestamptz;
  v_prev_seeding text := coalesce(current_setting('showflow.demo_seeding', true), 'off');
  v_sample_user uuid;
  v_city_id uuid;
  v_skill_ids uuid[] := array[]::uuid[];
  v_artist_ids uuid[] := array[]::uuid[];
  v_show_ids uuid[] := array[]::uuid[];
  -- Role index: 1 Anthem singer, 2 Half time act, 3 MC, 4 DJ, 5 Mascot, 6 Dance team.
  -- The German sample names the roles in German (owner, 2026-12-18), so a German demo reads
  -- German throughout. Slots take their name from this list by role index.
  v_skill_names text[] := case when v_de
    then array['Hymnengesang','Halbzeitshow','MC','DJ','Maskottchen','Tanzteam']
    else array['Anthem singer','Half time act','MC','DJ','Mascot','Dance team'] end;
  v_names text[];
  v_events text[];
  v_city text;
  v_venue text;
  v_currency text;
  v_fee numeric;
  -- Slots per event: name, count, kind, role index. 3 main + 1 standby, like the others.
  v_slots jsonb := '[
    [["Anthem singer",1,"main",1],["MC",1,"main",3],["Dance team",1,"main",6],["MC",1,"understudy",3]],
    [["Anthem singer",1,"main",1],["Half time act",1,"main",2],["DJ",1,"main",4],["Anthem singer",1,"understudy",1]],
    [["Anthem singer",1,"main",1],["Half time act",1,"main",2],["Mascot",1,"main",5],["Half time act",1,"understudy",2]],
    [["Mascot",1,"main",5],["MC",1,"main",3],["Dance team",1,"main",6],["Mascot",1,"understudy",5]]]';
  -- The 24 games in date order: event index and days from today. Regular season game 12,
  -- Theme night 6, Rivalry night 3, Family day 3.
  v_g_show int[] := array[1,2,4,1,3,1,2,1,4,1,2,1,3,1,2,1,4,1,2,1,3,1,2,1];
  v_g_off  int[] := array[3,6,8,10,13,17,20,24,27,31,34,38,41,45,48,52,55,59,62,66,69,73,76,80];
  v_times time[];
  v_columns jsonb;
  v_rows jsonb;
  v_main_cast uuid;
  v_guest_cast uuid;
  v_id uuid;
  v_date_id uuid;
  v_slot_id uuid;
  v_sheet uuid;
  v_row uuid;
  v_original uuid[] := array[null, null, null, null]::uuid[];
  v_link text;
  v_role text;
  v_filled int := 0;
  v_first_open uuid;
  v_story_date uuid;
  v_topup int;
  v_aid int;
  v_elig int[];
  v_crew int[] := array[]::int[];
  s jsonb;
  v_accept uuid;
  v_fill uuid;
  v_lapse_ids uuid[] := array[]::uuid[];
  i int;
  j int;
  k int;
  m int;
begin
  if p_lang is null or p_lang not in ('en', 'de') then
    raise exception 'seed_sport_season: unknown language %', p_lang
      using errcode = 'raise_exception';
  end if;
  -- A sport sample (sample writes on) or, with p_demo, a sport demo org. Never anything else.
  if p_demo is null
     or (not p_demo and ((select sample_kind from public.organizations where id = p_org) is distinct from 'sport'
                         or not public.sample_write_allowed()))
     or (p_demo and (select is_demo and sample_kind is null and org_kind = 'sport'
                       from public.organizations where id = p_org) is not true) then
    raise exception 'seed_sport_season refused: % is not a sport sample or sport demo org', p_org
      using errcode = 'raise_exception';
  end if;

  -- The sample's day is the reseed's own day, the Berlin date (as seeded_on and
  -- sample_stale_samples() use). The nightly reseed runs at 03:41 UTC, which is still the
  -- previous evening in New York: taking the New York date there would build the US sample
  -- for a day that ends 20 minutes later, so every US visitor the next morning would see it
  -- a day behind (first game 2 days away, the 17:00 lapse already inside the 24 hour
  -- "expires soon" window). Clock times and deadlines still use the org's own zone.
  v_tz := public.org_time_zone(p_org);
  v_today := (now() at time zone 'Europe/Berlin')::date;
  v_lapse_deadline := (v_today + 2 + time '17:00') at time zone v_tz;
  v_offer_expiry := (v_today + 1 + time '23:00') at time zone v_tz;
  v_asked_at := (v_today - 1 + time '19:00') at time zone v_tz;
  v_asked_expiry := (v_today + 2 + time '23:00') at time zone v_tz;

  if v_de then
    v_names := array['Lina Berg','Paul Krüger','Emma Vogel','Finn Hartmann','Leonie Busch','Ben Schuster',
      'Sara Ahmadi','Jan Petersen','Nele Graf','Tim Becker','Aylin Demir','Moritz Haas','Johanna Roth',
      'Erik Lindner','Pia Sommer','Luca Ferrari'];
    v_events := array['Ligaspiel','Mottoabend','Derbyabend','Familientag'];
    v_city := 'Hamburg';
    v_venue := 'Hafenarena';
    v_currency := 'EUR';
    v_fee := 220;
    v_times := array['19:00','19:30','19:30','15:00']::time[];
    v_columns := '[
      {"key":"pa","label":"PA","width":160,"visible":true},
      {"key":"lights","label":"Licht","width":160,"visible":true},
      {"key":"board","label":"Videowand","width":160,"visible":true}
    ]'::jsonb;
  else
    v_names := array['Maya Brooks','Jordan Reyes','Tyler Morgan','Destiny Carter','Marcus Bell','Aaliyah Price',
      'Caleb Turner','Brianna Hayes','Andre Coleman','Sofia Ramirez','Ethan Walsh','Kayla Jenkins',
      'Devon Mitchell','Hannah Cooper','Isaiah Ward','Olivia Grant'];
    v_events := array['Regular season game','Theme night','Rivalry night','Family day'];
    v_city := 'Columbus';
    v_venue := 'Riverside Arena';
    v_currency := 'USD';
    v_fee := 250;
    v_times := array['19:00','19:30','19:30','13:00']::time[];
    v_columns := '[
      {"key":"pa","label":"PA","width":160,"visible":true},
      {"key":"lights","label":"Lights","width":160,"visible":true},
      {"key":"board","label":"Videoboard","width":160,"visible":true}
    ]'::jsonb;
  end if;

  -- The game day rundown: 11 rows, 120 minutes. `link` names who the row is for: the
  -- contractor confirmed on the game whose role fits (anthem, mc, mascot) or everyone (all).
  v_rows := jsonb_build_array(
    jsonb_build_object('kind', 'section', 'title', case when v_de then 'Vor dem Spiel' else 'Pregame' end),
    jsonb_build_object('kind', 'item', 'duration', 900,
      'title', case when v_de then 'Einlass, Warm-up-Musik' else 'Doors open, warm up music' end,
      'cells', jsonb_build_object(
        'pa', case when v_de then 'Warm-up-Playlist' else 'Warm up playlist' end,
        'lights', case when v_de then 'Hallenlicht voll' else 'Arena lights full' end)),
    jsonb_build_object('kind', 'item', 'duration', 180, 'link', 'anthem',
      'title', case when v_de then 'Hymne' else 'National anthem' end,
      'cells', jsonb_build_object(
        'pa', case when v_de then 'Hymnenmikro offen' else 'Anthem mic live' end,
        'lights', case when v_de then 'Spot auf den Mittelkreis' else 'Spot on center court' end,
        'board', case when v_de then 'Flaggengrafik' else 'Flag graphic' end)),
    jsonb_build_object('kind', 'section', 'title', case when v_de then 'Vorstellung' else 'Intros' end),
    jsonb_build_object('kind', 'item', 'duration', 300, 'link', 'mc',
      'title', case when v_de then 'Vorstellung der Teams' else 'Starting lineups' end,
      'cells', jsonb_build_object(
        'pa', case when v_de then 'MC auf Handmikro 1' else 'MC on handheld 1' end,
        'lights', case when v_de then 'Blackout, dann Spots' else 'Blackout, then spots' end,
        'board', case when v_de then 'Spielerkarten' else 'Player cards' end)),
    jsonb_build_object('kind', 'item', 'duration', 120, 'link', 'mascot',
      'title', case when v_de then 'Auftritt Maskottchen' else 'Mascot entrance' end,
      'cells', jsonb_build_object(
        'pa', case when v_de then 'Maskottchen-Jingle' else 'Mascot theme' end,
        'board', case when v_de then 'Maskottchen-Kamera' else 'Mascot cam' end)),
    jsonb_build_object('kind', 'section', 'title', case when v_de then 'Spiel' else 'Game' end),
    jsonb_build_object('kind', 'item', 'duration', 2400,
      'title', case when v_de then 'Erste Halbzeit, Sprungball' else 'First half, tip off' end,
      'cells', jsonb_build_object(
        'pa', case when v_de then 'Spielsounds' else 'Game sounds' end,
        'board', case when v_de then 'Spielstand und Uhr' else 'Score and clock' end)),
    jsonb_build_object('kind', 'note',
      'title', case when v_de then 'Auszeiten: Einspieler auf der Videowand' else 'Timeouts: cues on the videoboard' end),
    jsonb_build_object('kind', 'item', 'duration', 900, 'link', 'all',
      'title', case when v_de then 'Halbzeitshow' else 'Halftime show' end,
      'cells', jsonb_build_object(
        'pa', case when v_de then 'Showtrack' else 'Show track' end,
        'lights', case when v_de then 'Showlicht' else 'Show lights' end,
        'board', case when v_de then 'Sponsorenschleife' else 'Sponsor loop' end)),
    jsonb_build_object('kind', 'item', 'duration', 2400,
      'title', case when v_de then 'Zweite Halbzeit, Schlusssirene' else 'Second half, final buzzer' end,
      'cells', jsonb_build_object(
        'board', case when v_de then 'Endstand, Dankeschön' else 'Final score, thank you' end))
  );

  v_sample_user := p_person_user;

  -- Roles outlive a wipe (it does not touch them): reuse by name.
  for i in 1..6 loop
    insert into public.skills (org_id, name) values (p_org, v_skill_names[i])
    on conflict (org_id, name) do update set archived_at = null
    returning id into v_id;
    v_skill_ids := v_skill_ids || v_id;
  end loop;

  insert into public.cities (org_id, name) values (p_org, v_city) returning id into v_city_id;

  -- Rosters. Neither carries the starter catalog's "Default roster" description.
  insert into public.casts (org_id, name, description)
  values (p_org, case when v_de then 'Stammkader' else 'Main roster' end,
                 case when v_de then 'Feste Spieltagscrew.' else 'Core game day crew.' end)
  returning id into v_main_cast;
  insert into public.casts (org_id, name, description)
  values (p_org, case when v_de then 'Gastkader' else 'Guest roster' end,
                 case when v_de then 'Gastauftritte.' else 'Guest performers.' end)
  returning id into v_guest_cast;
  insert into public.cast_city_priority (org_id, cast_id, city_id, priority) values
    (p_org, v_main_cast, v_city_id, 1),
    (p_org, v_guest_cast, v_city_id, 2);

  -- Contractors. No login (the reseed links the sample person); one main role each, every
  -- third a second one. 1..12 on the main roster, 13..16 on the guest roster.
  for i in 1..16 loop
    insert into public.artists (org_id, name, email, status)
    values (p_org, v_names[i],
      replace(replace(replace(replace(lower(v_names[i]), 'ü', 'ue'), 'ö', 'oe'), 'ä', 'ae'), ' ', '.') || '@example.com',
      'active')
    returning id into v_id;
    v_artist_ids := v_artist_ids || v_id;
    insert into public.artist_skills (artist_id, skill_id) values (v_id, v_skill_ids[1 + ((i - 1) % 6)]);
    if i % 3 = 0 then
      insert into public.artist_skills (artist_id, skill_id) values (v_id, v_skill_ids[1 + (i % 6)]);
    end if;
    insert into public.cast_members (org_id, cast_id, artist_id)
    values (p_org, case when i <= 12 then v_main_cast else v_guest_cast end, v_id);
  end loop;

  -- Events: event = program, season = sub_program. The slot triggers derive the slot
  -- counts and show_required_skills.
  for i in 1..4 loop
    insert into public.shows (org_id, program, sub_program, category, description, status, sort_order)
    values (p_org, v_events[i], '2026/27',
      case when v_de then 'Heimspiel' else 'Home game' end,
      case when v_de then 'Beispiel.' else 'Sample event.' end, 'active', i)
    returning id into v_id;
    v_show_ids[i] := v_id;

    for j in 0..3 loop
      s := v_slots -> (i - 1) -> j;
      insert into public.show_slots (show_id, name, slot_count, kind, sort_order)
      values (v_id, v_skill_names[(s ->> 3)::int], (s ->> 1)::smallint, s ->> 2, j)
      returning id into v_slot_id;
      insert into public.show_slot_required_skills (slot_id, skill_id)
      values (v_slot_id, v_skill_ids[(s ->> 3)::int]);
    end loop;

    insert into public.show_cast_eligibility (org_id, show_id, city_id, cast_id, priority) values
      (p_org, v_id, v_city_id, v_main_cast, 1),
      (p_org, v_id, v_city_id, v_guest_cast, 2);
  end loop;

  -- No async hire-order drafts during the seed (same switch as the other seeds).
  perform set_config('showflow.demo_seeding', 'on', true);

  for k in 1..24 loop
    i := v_g_show[k];

    -- Who may work this event: contractors (never the sample person, index 1) holding a
    -- role one of its slots needs. Every booking below is drawn from this list.
    select array_agg(x.idx order by x.idx) into v_elig
      from generate_subscripts(v_artist_ids, 1) as x(idx)
     where x.idx <> 1
       and exists (
         select 1
           from public.artist_skills ask
           join public.show_slot_required_skills r on r.skill_id = ask.skill_id
           join public.show_slots sl on sl.id = r.slot_id
          where sl.show_id = v_show_ids[i] and ask.artist_id = v_artist_ids[x.idx]);
    -- A filled game takes 4 consecutive people from this list (rotating), so they are
    -- distinct only while the list holds at least 4. Fewer would hit the one active
    -- booking per person and date index and fail the nightly reseed, so say so plainly.
    if coalesce(cardinality(v_elig), 0) < 4 then
      raise exception 'seed_sport_season: event % has % eligible contractors, needs at least 4',
        i, coalesce(cardinality(v_elig), 0);
    end if;

    insert into public.show_dates (org_id, show_id, date, city_id, venue, status, session_1, duration_minutes)
    values (p_org, v_show_ids[i], v_today + v_g_off[k], v_city_id, v_venue, 'open', v_times[i], 120)
    returning id into v_date_id;

    v_role := case
      when p_demo and k = 5 then 'fill'  -- demo: today+13, 2 of 3 main, the fill_date target
      when k = 4 then 'lapse'            -- today+10, one offer lapses
      when k = 7 then 'lapse'            -- today+20, one offer lapses
      when k = 11 then 'person_offer'    -- today+34
      when k = 13 then 'person_offer'    -- today+41
      when k > 20 then 'offers'
      else 'filled'
    end;

    if v_role = 'filled' then
      -- 3 main + 1 standby confirmed. The first game has the sample person (an Anthem
      -- singer, her one confirmed game); later games rotate over the event's list.
      for m in 0..3 loop
        if k = 1 then
          v_aid := case when m = 0 then 1 else v_elig[m] end;
          v_crew := v_crew || v_aid;
        else
          v_aid := v_elig[1 + (((v_filled - 1) * 4 + m) % cardinality(v_elig))];
        end if;
        insert into public.bookings (org_id, show_date_id, artist_id, status, is_understudy, confirmed_at)
        values (p_org, v_date_id, v_artist_ids[v_aid], 'confirmed', m = 3, now());
      end loop;
      if k = 1 then
        v_story_date := v_date_id;
      end if;
      v_filled := v_filled + 1;

    elsif v_role = 'lapse' then
      -- One confirmed; one offer nobody answered, lapsing at 17:00 local.
      insert into public.bookings (org_id, show_date_id, artist_id, status, is_understudy, offer_tier, confirmed_at)
      values (p_org, v_date_id, v_artist_ids[case when k = 4 then 7 else 2 end], 'confirmed', false, 1, now());
      insert into public.bookings (org_id, show_date_id, artist_id, status, offer_tier, offered_at, offer_expires_at)
      values (p_org, v_date_id, v_artist_ids[case when k = 4 then 3 else 4 end], 'suggested', 1, v_asked_at, v_lapse_deadline)
      returning id into v_id;
      v_lapse_ids := v_lapse_ids || v_id;
      -- Demo: contractor 6 was asked last night on game 4; the accept cue promotes it.
      if p_demo and k = 4 then
        insert into public.bookings (org_id, show_date_id, artist_id, status, offer_tier, offered_at, offer_expires_at)
        values (p_org, v_date_id, v_artist_ids[6], 'suggested', 1, v_asked_at, v_asked_expiry)
        returning id into v_accept;
      end if;

    elsif v_role = 'fill' then
      -- Demo: two main roles confirmed, the third and the standby open.
      v_fill := v_date_id;
      insert into public.bookings (org_id, show_date_id, artist_id, status, is_understudy, offer_tier, confirmed_at)
      values (p_org, v_date_id, v_artist_ids[v_elig[1]], 'confirmed', false, 1, now()),
             (p_org, v_date_id, v_artist_ids[v_elig[2]], 'confirmed', false, 1, now());

    elsif v_role = 'person_offer' then
      insert into public.bookings (org_id, show_date_id, artist_id, status, is_understudy, offer_tier, confirmed_at)
      values (p_org, v_date_id, v_artist_ids[case when k = 11 then 8 else 5 end], 'confirmed', false, 1, now());
      insert into public.bookings (org_id, show_date_id, artist_id, status, offer_tier, offered_at, offer_expires_at)
      values (p_org, v_date_id, v_artist_ids[1], 'suggested', 1, now(), v_offer_expiry);

    else
      -- 'offers': one cancelled row stays on the first such game for history.
      if v_first_open is null then
        v_first_open := v_date_id;
        insert into public.bookings (org_id, show_date_id, artist_id, status, offer_tier, cancelled_at, cancellation_reason)
        values (p_org, v_date_id, v_artist_ids[12], 'cancelled', 1, now(),
          case when v_de then 'Nicht verfügbar' else 'Contractor unavailable' end);
      end if;
    end if;

    -- Top-up offers so Autopilot fills the open games on its own. Never the sample person
    -- (her two open offers are staged above) and never someone already active on the game.
    v_topup := case v_role when 'lapse' then 2 when 'person_offer' then 2 when 'offers' then 4 else 0 end;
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

    -- The game day rundown. Per event, the first game's sheet is the original and the
    -- later games record it as copied_from_sheet_id.
    insert into public.run_of_show_sheets (org_id, show_date_id, columns, copied_from_sheet_id, created_by)
    values (p_org, v_date_id, v_columns, v_original[i], null)
    returning id into v_sheet;
    if v_original[i] is null then
      v_original[i] := v_sheet;
    end if;

    for j in 0 .. jsonb_array_length(v_rows) - 1 loop
      insert into public.run_of_show_rows (org_id, sheet_id, position, kind, title, duration_seconds, cells)
      values (p_org, v_sheet, j, v_rows->j->>'kind', v_rows->j->>'title',
              (v_rows->j->>'duration')::int, coalesce(v_rows->j->'cells', '{}'::jsonb))
      returning id into v_row;

      -- 'all' links everyone confirmed; a role row links one person holding that role: the
      -- sample person when she is booked (so the contractor view finds her in the rundown),
      -- else the first confirmed main contractor, then standby.
      v_link := v_rows->j->>'link';
      if v_link = 'all' then
        insert into public.run_of_show_row_artists (org_id, row_id, artist_id)
        select p_org, v_row, b.artist_id
          from public.bookings b
         where b.show_date_id = v_date_id and b.status = 'confirmed';
      elsif v_link is not null then
        insert into public.run_of_show_row_artists (org_id, row_id, artist_id)
        select p_org, v_row, b.artist_id
          from public.bookings b
          join public.artists a on a.id = b.artist_id
         where b.show_date_id = v_date_id
           and b.status = 'confirmed'
           and exists (
             select 1 from public.artist_skills ask
              where ask.artist_id = b.artist_id
                and ask.skill_id = v_skill_ids[case v_link when 'anthem' then 1 when 'mc' then 3 else 5 end])
         order by b.artist_id = v_artist_ids[1] desc, b.is_understudy, a.name
         limit 1;
      end if;
    end loop;
  end loop;

  perform set_config('showflow.demo_seeding', v_prev_seeding, true);

  -- Three issued contracts, unlinked (no PDFs); `data` carries the display payload.
  -- They name the three contractors booked beside the sample person on the first game.
  insert into public.hire_orders (org_id, order_no, status, data, fee_amount, fee_currency)
  select p_org, case when p_demo then 'HO-DEMO-000' else 'HO-SAMPLE-000' end || n, 'issued',
         jsonb_build_object('artist_name', v_names[v_crew[n + 1]], 'show', v_events[v_g_show[1]],
                            'date', to_char(v_today + v_g_off[1], 'YYYY-MM-DD')),
         v_fee + (n - 1) * 25, v_currency
    from generate_series(1, 3) as n;

  -- One chat thread, written by the sample person's login when there is one.
  if v_sample_user is not null then
    insert into public.chats (org_id, show_date_id, created_by)
    values (p_org, v_story_date, v_sample_user) returning id into v_id;
    insert into public.chat_messages (org_id, chat_id, user_id, body)
    values (p_org, v_id, v_sample_user,
      case when v_de then 'Willkommen. Alles bereit für den Spieltag.'
           else 'Welcome. Everything is ready for game day.' end);
  end if;

  -- Three contractors with one "can't make it" day each. A blocked date may not sit on an
  -- active booking, so each takes the preferred contractor or, if they work that day, the
  -- next free one (never the sample person).
  insert into public.blocked_dates (org_id, artist_id, date, reason)
  select p_org, v_artist_ids[c.idx], v_today + b.off, case when v_de then 'Urlaub' else 'Vacation' end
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

  -- Contract settings so the sample can issue a contract out of the box.
  insert into public.app_settings (org_id, key, value) values
    (p_org, 'hire_order_letterhead', case when v_de
      then jsonb_build_object(
        'legal_name', 'Elbe Falcons Basketball GmbH',
        'address_lines', jsonb_build_array('Hafenstraße 5', '20457 Hamburg'),
        'registration_line', 'HRB 90212 Amtsgericht Hamburg')
      else jsonb_build_object(
        'legal_name', 'Riverside Falcons Basketball LLC',
        'address_lines', jsonb_build_array('200 Riverside Plaza', 'Columbus, OH 43215'),
        'registration_line', 'Registered in Ohio')
      end),
    (p_org, 'hire_order_terms', jsonb_build_object(
       'templates', jsonb_build_array(jsonb_build_object(
         'id', 'standard',
         'name', 'Standard',
         'clauses', jsonb_build_array(
           jsonb_build_object('title', case when v_de then 'Einsatz' else 'Engagement' end,
             'body', case when v_de
               then 'Der Auftragnehmer wird für das genannte Spiel gebucht.'
               else 'The contractor is booked for the game named above.' end),
           jsonb_build_object('title', case when v_de then 'Vergütung' else 'Fee' end,
             'body', case when v_de
               then 'Die vereinbarte Vergütung ist am Spieltag fällig.'
               else 'The agreed fee is due on game day.' end)))),
       'default_id', 'standard')),
    (p_org, 'hire_order_defaults', jsonb_build_object(
       'default_fee', v_fee,
       'currency', v_currency,
       'default_fee_basis', 'per_date')),
    (p_org, 'hire_order_countersign', jsonb_build_object('mode', 'manual'))
  on conflict (org_id, key) do update set value = excluded.value, updated_at = now();

  -- The US sample writes dates month first on a 12 hour clock. A demo org keeps its own.
  if not v_de and not p_demo then
    insert into public.app_settings (org_id, key, value)
    values (p_org, 'org_date_format', '{"date_order":"mdy","clock":"h12"}'::jsonb)
    on conflict (org_id, key) do update set value = excluded.value, updated_at = now();
  end if;

  return jsonb_build_object(
    'artist_accepts_offer', v_accept,
    'fill_date', v_fill,
    'lapse_offers', to_jsonb(v_lapse_ids),
    'lapse_deadline', v_lapse_deadline,
    'person_artist_id', v_artist_ids[1]);
end;
$$;

revoke all on function public.seed_sport_season(uuid, text, uuid, boolean) from public, anon, authenticated;
grant execute on function public.seed_sport_season(uuid, text, uuid, boolean) to service_role;

-- ── 2. seed_sport_sample ────────────────────────────────────────────────────
create or replace function public.seed_sport_sample(p_org uuid, p_lang text default 'en')
returns void
language plpgsql
security definer
set search_path = public
as $$
begin
  if p_lang is null or p_lang not in ('en', 'de') then
    raise exception 'seed_sport_sample: unknown language %', p_lang
      using errcode = 'raise_exception';
  end if;
  if (select sample_kind from public.organizations where id = p_org) is distinct from 'sport'
     or not public.sample_write_allowed() then
    raise exception 'seed_sport_sample refused: % is not a sport sample org or writes are off', p_org
      using errcode = 'raise_exception';
  end if;
  perform public.seed_sport_season(
    p_org, p_lang, (select artist_user_id from public.sample_state where org_id = p_org), false);
end;
$$;
revoke all on function public.seed_sport_sample(uuid, text) from public, anon, authenticated;
grant execute on function public.seed_sport_sample(uuid, text) to service_role;

-- ── 3. seed_demo_sport ──────────────────────────────────────────────────────
create or replace function public.seed_demo_sport(
  p_org uuid,
  p_volume text default 'full',
  p_actor uuid default null,
  p_lang text default 'en'
)
returns void
language plpgsql
security definer
set search_path = public
as $$
declare
  v_targets jsonb;
  v_person uuid;
begin
  if (select is_demo and sample_kind is null and org_kind = 'sport'
        from public.organizations where id = p_org) is not true then
    raise exception 'seed_demo_sport refused: % is not a sport demo org', p_org
      using errcode = 'raise_exception';
  end if;

  v_targets := public.seed_sport_season(p_org, p_lang, p_actor, true);
  v_person := (v_targets ->> 'person_artist_id')::uuid;

  -- The rep plays the sample person on the contractor side (two open offers, one
  -- confirmed game), and needs the real artist role for /availability, as the theatre seed.
  if p_actor is not null then
    update public.artists set user_id = p_actor where id = v_person and org_id = p_org;
    insert into public.org_memberships (org_id, user_id, role)
    values (p_org, p_actor, 'artist')
    on conflict do nothing;
  end if;

  insert into public.demo_state (org_id, volume, seeded_on, cue_targets)
  values (p_org, p_volume, (now() at time zone 'Europe/Berlin')::date, v_targets - 'person_artist_id')
  on conflict (org_id) do update set
    volume = excluded.volume,
    seeded_on = excluded.seeded_on,
    cue_targets = excluded.cue_targets,
    updated_at = now();
end;
$$;
revoke all on function public.seed_demo_sport(uuid, text, uuid, text) from public, anon, authenticated;
grant execute on function public.seed_demo_sport(uuid, text, uuid, text) to service_role;

-- ── 4. seed_demo_org ────────────────────────────────────────────────────────
create or replace function public.seed_demo_org(
  p_org uuid,
  p_volume text default 'full',
  p_actor uuid default null,
  p_lang text default 'en'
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
  v_cast2_id uuid;
  v_cast2_ids uuid[] := array[]::uuid[];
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
  -- Scene 3's two unanswered offers: always due at 17:00 Berlin on the Berlin
  -- day after tomorrow. Today flags a tier "expires soon" once an offer is due
  -- within 24 hours, so this can first happen at 17:00 the day after seeding,
  -- never on the seed day itself.
  v_lapse_deadline timestamptz := (v_today + 2 + time '17:00') at time zone 'Europe/Berlin';
  v_lapse_ids uuid[] := array[]::uuid[];
  v_offer_expiry timestamptz := ((v_today + 1 + time '23:00') at time zone 'Europe/Berlin');
  -- Autopilot's overnight asks: sent yesterday 19:00, answer due in two days.
  v_asked_at timestamptz := (v_today - 1 + time '19:00') at time zone 'Europe/Berlin';
  v_asked_expiry timestamptz := (v_today + 2 + time '23:00') at time zone 'Europe/Berlin';
  v_topup int;
  v_lena_expiry timestamptz := (v_today + 2 + time '17:00') at time zone 'Europe/Berlin';
  v_lena_offer_expiry timestamptz := (v_today + 2 + time '23:00') at time zone 'Europe/Berlin';
  v_de boolean := p_lang = 'de';
  i int;
  j int;
  m int;
begin
  if p_lang is null or p_lang not in ('en', 'de') then
    raise exception 'seed_demo_org: unknown language %', p_lang
      using errcode = 'raise_exception';
  end if;

  if (select is_demo or sample_kind = 'production' from public.organizations where id = p_org) is not true then
    raise exception 'seed_demo_org refused: % is not a demo org', p_org
      using errcode = 'raise_exception';
  end if;

  -- A sport demo org gets the sport season (20261221022127_demo_seed_sport.sql).
  if (select is_demo and sample_kind is null and org_kind = 'sport'
        from public.organizations where id = p_org) then
    perform public.seed_demo_sport(p_org, p_volume, p_actor, p_lang);
    return;
  end if;

  -- Cities (4 for a multi-venue feel). Plain city names; venue names live on
  -- show_dates.venue below.
  for i in 1..4 loop
    insert into public.cities (org_id, name)
    values (p_org, (array['Hamburg','Bonn','Düsseldorf','Aachen'])[i])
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

  -- Cast 2: the next rung of the ladder, priority 2 in every city. Its four
  -- artists (below) stay free, so after the 17:00 cue the at-risk cards offer
  -- "Open it up to Cast 2".
  insert into public.casts (org_id, name, description)
  values (p_org, 'Cast 2', 'Demo second cast.') returning id into v_cast2_id;
  for i in 1..4 loop
    insert into public.cast_city_priority (org_id, cast_id, city_id, priority)
    values (p_org, v_cast2_id, v_city_ids[i], 2);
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

  -- Cast 2's artists, in both volumes. Kept out of v_artist_ids so the index
  -- map above and the filled-date rotation are unchanged; no bookings.
  for i in 1..4 loop
    insert into public.artists (org_id, name, email, status, cast_role)
    values (
      p_org,
      (array['Clara Wendt','Felix Ortmann','Ida Brenner','Noah Petersen'])[i],
      'artist-c2-' || i || '@demo.invalid',
      'active',
      'Performer'
    ) returning id into v_id;
    v_cast2_ids := v_cast2_ids || v_id;
    insert into public.cast_members (org_id, cast_id, artist_id) values (p_org, v_cast2_id, v_id);
  end loop;

  -- Shows. PL/pgSQL cannot `RETURNING ... INTO arr[i]`: capture into v_id first.
  for i in 1..v_show_count loop
    insert into public.shows (org_id, program, sub_program, category, description, status, main_cast_slots, understudy_slots, sort_order)
    values (
      p_org,
      (array['Hamlet','Carmen','Faust','Macbeth','La Bohème','Cabaret'])[i],
      '2026/27', 'Stage A', 'Demo show.', 'active', 3, 1, i
    ) returning id into v_id;
    v_show_ids[i] := v_id;

    -- Eligibility: this show is open to the cast in every city, as first choice.
    for j in 1..4 loop
      insert into public.show_cast_eligibility (org_id, show_id, city_id, cast_id, priority)
      values (p_org, v_id, v_city_ids[j], v_cast_id, 1);
      -- Show-scoped priorities win outright over the city list, so Cast 2
      -- needs its own row here too or the ladder would never reach it.
      insert into public.show_cast_eligibility (org_id, show_id, city_id, cast_id, priority)
      values (p_org, v_id, v_city_ids[j], v_cast2_id, 2);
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
        (array['Odeon','Apollo','Capitol','Atelier'])[1 + ((i + j) % 4)],
        'open', (array['19:30','15:00','20:00']::time[])[1 + (j % 3)], 90
      ) returning id into v_date_id;

      -- Staged dates. Every other date is either one of the last three (offers
      -- out) or fully filled.
      v_role := case
        when i = 1 and j = 0 then 'accept'      -- Yasmin's offer, today+3
        when i = 2 and j = 0 then 'holds'       -- Elisa's lapsing offer + Lena's hold, today+9
        when i = 1 and j = 1 then 'hold'        -- Marco's lapsing offer, today+25
        when i = v_fill_show and j = 0 then 'fill'  -- 2 of 3 main, no understudy, today+12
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
               (p_org, v_date_id, v_artist_ids[9], 'confirmed', false, 1, now());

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
          values (p_org, v_date_id, v_artist_ids[12], 'cancelled', 1, now(),
            case when v_de then 'Nicht verfügbar' else 'Artist unavailable' end);
        end if;
      end if;

      -- Top-up offers so Autopilot fills these dates on its own: everyone
      -- covering the date reaches the 3 main parts (the at-risk rule). Never
      -- Lena or Yasmin (their staged offers are the only suggested rows the
      -- scenes name), and never an artist already active on the date (the
      -- unique index, which also keeps Elisa and Marco off their own dates).
      v_topup := case v_role when 'holds' then 0 when 'hold' then 1 when 'offers' then 3 else 0 end;
      if v_topup > 0 then
        insert into public.bookings
          (org_id, show_date_id, artist_id, status, is_understudy, offer_tier, offered_at, offer_expires_at)
        select p_org, v_date_id, a.id, 'suggested', false, 1, v_asked_at, v_asked_expiry
        from public.artists a
        where a.org_id = p_org and a.id <> all (array[v_artist_ids[1], v_artist_ids[5]])
          and a.id <> all (v_cast2_ids)  -- Cast 2 stays free for tier 2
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

  -- Run of show for every date (demo orgs only; the shared production samples
  -- reuse this seed and stay without one). See seed_demo_run_of_show above.
  if (select is_demo and sample_kind is null from public.organizations where id = p_org) then
    perform public.seed_demo_run_of_show(p_org, p_actor, p_lang);
  end if;

  -- Hire orders: one of each of draft / issued / countersigned. Left UNLINKED
  -- (artist_id/show_date_id null) to skip the active-artist-date dedup and the
  -- org-derive cross-check; `data` carries the display payload.
  insert into public.hire_orders (org_id, order_no, status, data, fee_amount, fee_currency)
  values
    (p_org, 'HO-DEMO-0001', 'draft',
     jsonb_build_object('artist_name','Yasmin Aydın','show','Hamlet','date', to_char(v_today + 20,'YYYY-MM-DD')), 450.00, 'EUR'),
    (p_org, 'HO-DEMO-0002', 'issued',
     jsonb_build_object('artist_name','Elisa Brandt','show','Carmen','date', to_char(v_today + 27,'YYYY-MM-DD')), 520.00, 'EUR'),
    (p_org, 'HO-DEMO-0003', 'countersigned',
     jsonb_build_object('artist_name','Marco Reinsdorf','show','Faust','date', to_char(v_today + 34,'YYYY-MM-DD')), 480.00, 'EUR');

  -- A chat thread with one message (from the actor, when known). No
  -- notifications are seeded: the scripted cues drop their own, and seeding the
  -- same messages here duplicated them.
  if p_actor is not null then
    insert into public.chats (org_id, show_date_id, created_by)
    values (p_org, v_actor_date, p_actor) returning id into v_id;
    insert into public.chat_messages (org_id, chat_id, user_id, body)
    values (p_org, v_id, p_actor,
      case when v_de then 'Willkommen. Alles bereit für die Vorstellung.'
           else 'Welcome. Everything is ready for the show.' end);
  end if;

  -- Lena Hoffmann: one declared blocked date (a hold and an offer are staged above).
  insert into public.blocked_dates (org_id, artist_id, date, reason)
  values (p_org, v_artist_ids[5], v_today + 40, case when v_de then 'Urlaub' else 'Holiday' end);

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
       'legal_name', 'Rheinbühne Hamburg GmbH',
       'address_lines', jsonb_build_array('Elbchaussee 12', '22765 Hamburg'),
       'registration_line', 'HRB 90210 Amtsgericht Hamburg')),
    (p_org, 'hire_order_terms', jsonb_build_object(
       'templates', jsonb_build_array(jsonb_build_object(
         'id', 'standard',
         'name', 'Standard',
         'clauses', jsonb_build_array(
           jsonb_build_object('title', 'Engagement',
             'body', case when v_de
               then 'Die Künstlerin oder der Künstler wird für die genannte Vorstellung engagiert.'
               else 'The artist is engaged for the performance named above.' end),
           jsonb_build_object('title', case when v_de then 'Vergütung' else 'Fee' end,
             'body', case when v_de
               then 'Die vereinbarte Vergütung ist am Vorstellungstag fällig.'
               else 'The agreed fee is due on the day of the performance.' end)))),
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


-- ── 5. run_demo_cue ─────────────────────────────────────────────────────────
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
  v_name text;
  v_sport boolean;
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
      -- Name whoever the accept cue promotes (Yasmin in the theatre seed).
      v_name := coalesce(
        (select a.name from public.bookings b join public.artists a on a.id = b.artist_id
          where b.org_id = p_org
            and b.id = (select nullif(cue_targets->>'artist_accepts_offer', '')::uuid
                          from public.demo_state where org_id = p_org)),
        'Yasmin Aydın');
      v_sport := (select org_kind = 'sport' from public.organizations where id = p_org);
      if v_de then
        insert into public.notifications (user_id, org_id, type, title, message, read) values
          (p_actor, p_org, 'demo_cue', 'Angebot angenommen', v_name || ' hat zugesagt.', false),
          (p_actor, p_org, 'demo_cue', 'Anfragen verfallen', 'Zwei Anfragen sind um 17:00 verfallen.', false),
          (p_actor, p_org, 'demo_cue', 'Vertrag bereit', case when v_sport then 'Ein Vertrag wartet auf Ausstellung.' else 'Ein Engagementvertrag wartet auf Ausstellung.' end, false);
      else
        insert into public.notifications (user_id, org_id, type, title, message, read) values
          (p_actor, p_org, 'demo_cue', 'Offer accepted', v_name || ' said yes.', false),
          (p_actor, p_org, 'demo_cue', 'Offers lapsed', 'Two offers lapsed at 17:00.', false),
          (p_actor, p_org, 'demo_cue', 'Contract ready', case when v_sport then 'A contract is ready to issue.' else 'A hire order is ready to issue.' end, false);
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

