-- Sport game day rundown gets a Script column: the announcer's words for each cue.
--
-- Stefan (2026-12-22) asked for a "Script" column on the sports demo rundown. One script
-- serves every game, so it lives in the shared row list of seed_sport_season.
--
-- 1. seed_sport_season: a verbatim copy of 20261221022127_demo_seed_sport.sql, section 1,
--    with three changes: a "script" department column first (Script / Skript, 320 px),
--    placed right after Title via column_order, picked as the column shown while calling
--    (live_notes_column), and a script line on the seven announced rows. The note row and
--    the sections stay without one. Sport samples and sport demos both get it.
-- 2. Backfill: sport demo and sport sample sheets seeded before this migration get the
--    same column and lines, matched by row title. A sheet that already has a column
--    labelled Script / Skript gets its empty cells filled there instead; a cell someone
--    wrote is never overwritten.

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
      {"key":"script","label":"Skript","width":320,"visible":true},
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
      {"key":"script","label":"Script","width":320,"visible":true},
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
        'script', case when v_de then 'Hallo und herzlich willkommen in der ' || v_venue || '. In rund 25 Minuten geht es los. Sucht euch eure Plätze.' else 'Hello and welcome to ' || v_venue || '. Tip off is in about 25 minutes. Grab your seats and get ready.' end,
        'pa', case when v_de then 'Warm-up-Playlist' else 'Warm up playlist' end,
        'lights', case when v_de then 'Hallenlicht voll' else 'Arena lights full' end)),
    jsonb_build_object('kind', 'item', 'duration', 180, 'link', 'anthem',
      'title', case when v_de then 'Hymne' else 'National anthem' end,
      'cells', jsonb_build_object(
        'script', case when v_de then 'Meine Damen und Herren, bitte erhebt euch für die Hymne.' else 'Ladies and gentlemen, please rise and welcome today''s anthem singer.' end,
        'pa', case when v_de then 'Hymnenmikro offen' else 'Anthem mic live' end,
        'lights', case when v_de then 'Spot auf den Mittelkreis' else 'Spot on center court' end,
        'board', case when v_de then 'Flaggengrafik' else 'Flag graphic' end)),
    jsonb_build_object('kind', 'section', 'title', case when v_de then 'Vorstellung' else 'Intros' end),
    jsonb_build_object('kind', 'item', 'duration', 300, 'link', 'mc',
      'title', case when v_de then 'Vorstellung der Teams' else 'Starting lineups' end,
      'cells', jsonb_build_object(
        'script', case when v_de then 'Und jetzt die Starting Five. Zuerst die Gäste. Und jetzt unser Team. Macht Lärm.' else 'And now, the starting lineups. First, your visitors. And now, your home team. Make some noise.' end,
        'pa', case when v_de then 'MC auf Handmikro 1' else 'MC on handheld 1' end,
        'lights', case when v_de then 'Blackout, dann Spots' else 'Blackout, then spots' end,
        'board', case when v_de then 'Spielerkarten' else 'Player cards' end)),
    jsonb_build_object('kind', 'item', 'duration', 120, 'link', 'mascot',
      'title', case when v_de then 'Auftritt Maskottchen' else 'Mascot entrance' end,
      'cells', jsonb_build_object(
        'script', case when v_de then 'Hier kommt der größte Fan in der Halle. Applaus für unser Maskottchen.' else 'Here comes the biggest fan in the building. Give it up for our mascot.' end,
        'pa', case when v_de then 'Maskottchen-Jingle' else 'Mascot theme' end,
        'board', case when v_de then 'Maskottchen-Kamera' else 'Mascot cam' end)),
    jsonb_build_object('kind', 'section', 'title', case when v_de then 'Spiel' else 'Game' end),
    jsonb_build_object('kind', 'item', 'duration', 2400,
      'title', case when v_de then 'Erste Halbzeit, Sprungball' else 'First half, tip off' end,
      'cells', jsonb_build_object(
        'script', case when v_de then 'Schiedsrichter zum Mittelkreis. Los geht es. Sprungball.' else 'Referees to center court. Here we go. Tip off.' end,
        'pa', case when v_de then 'Spielsounds' else 'Game sounds' end,
        'board', case when v_de then 'Spielstand und Uhr' else 'Score and clock' end)),
    jsonb_build_object('kind', 'note',
      'title', case when v_de then 'Auszeiten: Einspieler auf der Videowand' else 'Timeouts: cues on the videoboard' end),
    jsonb_build_object('kind', 'item', 'duration', 900, 'link', 'all',
      'title', case when v_de then 'Halbzeitshow' else 'Halftime show' end,
      'cells', jsonb_build_object(
        'script', case when v_de then 'Halbzeit. Bleibt auf euren Plätzen: die Halbzeitshow beginnt jetzt.' else 'That is the half. Stay in your seats: the halftime show starts now.' end,
        'pa', case when v_de then 'Showtrack' else 'Show track' end,
        'lights', case when v_de then 'Showlicht' else 'Show lights' end,
        'board', case when v_de then 'Sponsorenschleife' else 'Sponsor loop' end)),
    jsonb_build_object('kind', 'item', 'duration', 2400,
      'title', case when v_de then 'Zweite Halbzeit, Schlusssirene' else 'Second half, final buzzer' end,
      'cells', jsonb_build_object(
        'script', case when v_de then 'Das ist die Schlusssirene. Danke, dass ihr da wart. Kommt gut nach Hause, wir sehen uns beim nächsten Spiel.' else 'That is the final buzzer. Thank you for coming out today. Get home safe and see you at the next game.' end,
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
    insert into public.run_of_show_sheets
      (org_id, show_date_id, columns, column_order, live_notes_column, copied_from_sheet_id, created_by)
    values (p_org, v_date_id, v_columns, '["time","duration","title","script","artists"]'::jsonb, 'script',
            v_original[i], null)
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


-- ── 2. Backfill sheets seeded before this migration ─────────────────────────
-- Same words as above, keyed by the seeded row title (EN and DE). {venue} is the game's
-- venue. Only sport demo orgs and sport sample orgs are touched.
do $$
declare
  v_lines constant jsonb := jsonb_build_object(
    'Doors open, warm up music', 'Hello and welcome to {venue}. Tip off is in about 25 minutes. Grab your seats and get ready.',
    'National anthem', 'Ladies and gentlemen, please rise and welcome today''s anthem singer.',
    'Starting lineups', 'And now, the starting lineups. First, your visitors. And now, your home team. Make some noise.',
    'Mascot entrance', 'Here comes the biggest fan in the building. Give it up for our mascot.',
    'First half, tip off', 'Referees to center court. Here we go. Tip off.',
    'Halftime show', 'That is the half. Stay in your seats: the halftime show starts now.',
    'Second half, final buzzer', 'That is the final buzzer. Thank you for coming out today. Get home safe and see you at the next game.',
    'Einlass, Warm-up-Musik', 'Hallo und herzlich willkommen in der {venue}. In rund 25 Minuten geht es los. Sucht euch eure Plätze.',
    'Hymne', 'Meine Damen und Herren, bitte erhebt euch für die Hymne.',
    'Vorstellung der Teams', 'Und jetzt die Starting Five. Zuerst die Gäste. Und jetzt unser Team. Macht Lärm.',
    'Auftritt Maskottchen', 'Hier kommt der größte Fan in der Halle. Applaus für unser Maskottchen.',
    'Erste Halbzeit, Sprungball', 'Schiedsrichter zum Mittelkreis. Los geht es. Sprungball.',
    'Halbzeitshow', 'Halbzeit. Bleibt auf euren Plätzen: die Halbzeitshow beginnt jetzt.',
    'Zweite Halbzeit, Schlusssirene', 'Das ist die Schlusssirene. Danke, dass ihr da wart. Kommt gut nach Hause, wir sehen uns beim nächsten Spiel.');
  v_prev_sample text := coalesce(current_setting('showflow.sample_write', true), '');
  v_prev_seeding text := coalesce(current_setting('showflow.demo_seeding', true), 'off');
  r record;
  v_key text;
  v_de boolean;
begin
  perform set_config('showflow.sample_write', 'on', true);
  perform set_config('showflow.demo_seeding', 'on', true);

  for r in
    select s.id, s.columns, s.column_order, s.live_notes_column, d.venue
      from public.run_of_show_sheets s
      join public.organizations o on o.id = s.org_id
      join public.show_dates d on d.id = s.show_date_id
     where o.org_kind = 'sport'
       and (o.sample_kind = 'sport' or (o.is_demo and o.sample_kind is null))
       -- only the seeded rundown: it still has the game day rows
       and exists (select 1 from public.run_of_show_rows x
                    where x.sheet_id = s.id and x.title in ('National anthem', 'Hymne'))
  loop
    v_de := exists (select 1 from public.run_of_show_rows x where x.sheet_id = r.id and x.title = 'Hymne');

    select c->>'key' into v_key
      from jsonb_array_elements(r.columns) c
     where lower(c->>'label') in ('script', 'skript')
     limit 1;

    if v_key is null then
      v_key := 'script';
      if not exists (select 1 from jsonb_array_elements(r.columns) c where c->>'key' = 'script') then
        update public.run_of_show_sheets
           set columns = jsonb_build_array(jsonb_build_object(
                 'key', 'script', 'label', case when v_de then 'Skript' else 'Script' end,
                 'width', 320, 'visible', true)) || columns,
               column_order = case when column_order = '[]'::jsonb
                                   then '["time","duration","title","script","artists"]'::jsonb
                                   else column_order end,
               live_notes_column = coalesce(live_notes_column, 'script')
         where id = r.id;
      end if;
    end if;

    update public.run_of_show_rows x
       set cells = coalesce(x.cells, '{}'::jsonb)
                   || jsonb_build_object(v_key, replace(v_lines->>x.title, '{venue}', coalesce(r.venue, '')))
     where x.sheet_id = r.id
       and x.kind = 'item'
       and v_lines ? x.title
       and coalesce(x.cells->>v_key, '') = '';
  end loop;

  perform set_config('showflow.demo_seeding', v_prev_seeding, true);
  perform set_config('showflow.sample_write', v_prev_sample, true);
end;
$$;
