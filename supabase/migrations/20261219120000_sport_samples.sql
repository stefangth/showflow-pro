-- Sport workspace type, PR 2: the two shared read-only sport sample workspaces.
-- Plan: docs/superpowers/plans/2026-12-18-sport-sample-workspaces.md
--
-- 1. organizations.sample_kind accepts 'sport'.
-- 2. provision_sample_org accepts 'sport'. The English sport sample is a US club
--    (owner, 2026-12-18: "make it US-focused"): Riverside Falcons Basketball, Columbus,
--    on America/New_York. The German one is Elbe Falcons Basketball, Hamburg, on
--    Europe/Berlin. Everything else is a verbatim copy of 20261203120500.
-- 3. seed_sport_sample(p_org, p_lang): one season (2026/27) of 24 home games over four
--    events, six roles, two rosters, 16 contractors, a game day rundown on every game. Same
--    story counts as the other samples: 16 games fully booked, 8 with tier 1 offers out,
--    2 offers lapsing at 17:00 local the day after tomorrow, the sample person with two
--    open offers and one confirmed game. The sample's day is the reseed's Berlin date (the
--    03:41 UTC run is still the previous evening in New York); every clock time and
--    deadline on that day uses the org's own zone, so 17:00 is 17:00 Eastern in the US. The US sample also gets
--    the month first, 12 hour workspace format and USD fees.
--    Sport behaves like production: no automatic Everyone team (that is staffing only), so
--    the seed creates its rosters itself. The German roster is named "Stammkader" directly
--    and no roster carries the starter catalog's "Default roster" description, so the
--    sport_starter_roster_de trigger (20261218130000) can never match a sample roster.
-- 4. reseed_sample_org: a sport branch. Everything else is a verbatim copy of
--    20261203120200. sample_seed_version() stays 1: the four existing samples are
--    unchanged, and the two new orgs are seeded on their first reseed (seeded_on is null).
--
-- wipe_demo_org needs no change: it removes everything this seed writes (rundowns go with
-- the games through the bulk-delete cascade; roles outlive a wipe and are reused by name).

-- ── 1. sample_kind ──────────────────────────────────────────────────────────
alter table public.organizations drop constraint organizations_sample_kind_check;
alter table public.organizations
  add constraint organizations_sample_kind_check check (sample_kind in ('production', 'staffing', 'sport'));

-- ── 2. provision_sample_org ─────────────────────────────────────────────────
create or replace function public.provision_sample_org(
  p_kind text,
  p_lang text,
  p_artist_user_id uuid,
  p_features text[] default '{}'
)
returns uuid
language plpgsql
security definer
set search_path = public
as $$
declare
  v_prev text := coalesce(current_setting('showflow.sample_write', true), 'off');
  v_org uuid;
  v_name text;
  v_artist text;
  v_tz text := 'Europe/Berlin';
  f text;
begin
  if p_kind not in ('production', 'staffing', 'sport') then
    raise exception 'provision_sample_org refused: unknown kind %', p_kind
      using errcode = 'raise_exception';
  end if;
  if p_lang not in ('en', 'de') then
    raise exception 'provision_sample_org refused: unknown lang %', p_lang
      using errcode = 'raise_exception';
  end if;
  if exists (select 1 from public.organizations where sample_kind = p_kind and sample_lang = p_lang) then
    raise exception 'provision_sample_org refused: a % % sample already exists', p_kind, p_lang
      using errcode = 'raise_exception';
  end if;

  v_name := case p_kind
    when 'production' then 'Theater am Ring'
    when 'staffing' then 'Crew & Co Event Staffing'
    else case p_lang when 'de' then 'Elbe Falcons Basketball' else 'Riverside Falcons Basketball' end
  end;
  v_artist := case p_kind
    when 'production' then 'Lena Hoffmann'
    when 'staffing' then 'Mila Schröder'
    else case p_lang when 'de' then 'Lina Berg' else 'Maya Brooks' end
  end;
  if p_kind = 'sport' and p_lang = 'en' then
    v_tz := 'America/New_York';
  end if;

  perform set_config('showflow.sample_write', 'on', true);

  insert into public.organizations (name, slug, status, org_kind, sample_kind, sample_lang, time_zone)
  values (v_name, 'sample-' || p_kind || '-' || p_lang, 'active', p_kind, p_kind, p_lang, v_tz)
  returning id into v_org;

  foreach f in array coalesce(p_features, '{}') loop
    insert into public.org_entitlements (org_id, feature, enabled)
    values (v_org, f, true)
    on conflict (org_id, feature) do update set enabled = true;
  end loop;

  insert into public.org_memberships (org_id, user_id, role)
  values (v_org, p_artist_user_id, 'artist');

  insert into public.sample_state (org_id, artist_user_id, artist_name)
  values (v_org, p_artist_user_id, v_artist);

  perform set_config('showflow.sample_write', v_prev, true);
  return v_org;
end;
$$;

revoke all on function public.provision_sample_org(text, text, uuid, text[]) from public, anon, authenticated;
grant execute on function public.provision_sample_org(text, text, uuid, text[]) to service_role;

-- ── 3. seed_sport_sample ────────────────────────────────────────────────────
create or replace function public.seed_sport_sample(p_org uuid, p_lang text default 'en')
returns void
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
  i int;
  j int;
  k int;
  m int;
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

  select artist_user_id into v_sample_user from public.sample_state where org_id = p_org;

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
      raise exception 'seed_sport_sample: event % has % eligible contractors, needs at least 4',
        i, coalesce(cardinality(v_elig), 0);
    end if;

    insert into public.show_dates (org_id, show_id, date, city_id, venue, status, session_1, duration_minutes)
    values (p_org, v_show_ids[i], v_today + v_g_off[k], v_city_id, v_venue, 'open', v_times[i], 120)
    returning id into v_date_id;

    v_role := case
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
      values (p_org, v_date_id, v_artist_ids[case when k = 4 then 3 else 4 end], 'suggested', 1, v_asked_at, v_lapse_deadline);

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
  select p_org, 'HO-SAMPLE-000' || n, 'issued',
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

  -- The US sample writes dates month first on a 12 hour clock.
  if not v_de then
    insert into public.app_settings (org_id, key, value)
    values (p_org, 'org_date_format', '{"date_order":"mdy","clock":"h12"}'::jsonb)
    on conflict (org_id, key) do update set value = excluded.value, updated_at = now();
  end if;
end;
$$;

revoke all on function public.seed_sport_sample(uuid, text) from public, anon, authenticated;
grant execute on function public.seed_sport_sample(uuid, text) to service_role;

-- ── 4. reseed_sample_org: the sport branch ──────────────────────────────────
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
  elsif v_kind = 'sport' then
    perform public.seed_sport_sample(p_org, v_lang);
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

revoke all on function public.reseed_sample_org(uuid) from public, anon, authenticated;
grant execute on function public.reseed_sample_org(uuid) to service_role;
