-- Demo seed: run of show (run of show plan PR 7).
-- Spec: docs/superpowers/specs/2026-12-15-run-of-show-design.md (Phase 1, item 7).
--
-- 1. seed_demo_run_of_show(p_org, p_actor, p_lang): gives every date of a demo org a
--    run of show. Ten rows per sheet (sections, items, a note) whose items add up to the
--    seeded 90 minute plan; the default columns in the seed language (the same labels
--    ensure_run_of_show_sheet uses). Per show, the sheet of the earliest date is the
--    original and the show's later dates record it as copied_from_sheet_id, so the
--    editor's "Copied from" line has something to show. The opening scenes name the
--    main cast confirmed on that date, the finale everyone confirmed (understudies
--    included); a date with offers only gets no artist links, so no seeded row starts
--    with a "No longer booked" warning. Row titles and cue text follow p_lang, like the
--    seed's other sentences.
-- 2. seed_demo_org is re-created as a verbatim copy of its newest definition
--    (20261204171007_demo_seed_cast_2.sql) with one change: after the dates and bookings
--    it calls seed_demo_run_of_show, for demo orgs only. The shared production samples
--    reuse seed_demo_org and stay without a run of show (decided 2026-12-15), so
--    sample_seed_version() is unchanged.
-- 3. Existing demo orgs get the run_of_show entitlement, as flag_and_seed now grants it
--    to new ones. Their sheets arrive with the next reset.
--
-- wipe_demo_org needs no change: it deletes show_dates with showflow.bulk_delete on,
-- which lets the populated sheets cascade away.

create or replace function public.seed_demo_run_of_show(
  p_org uuid,
  p_actor uuid default null,
  p_lang text default 'en'
)
returns void
language plpgsql
security definer
set search_path = public
as $$
declare
  v_de boolean := p_lang = 'de';
  v_columns jsonb;
  v_rows jsonb;
  v_date record;
  v_prev_show uuid;
  v_original uuid;
  v_sheet uuid;
  v_row uuid;
  v_cast text;
  i int;
begin
  if p_lang is null or p_lang not in ('en', 'de') then
    raise exception 'seed_demo_run_of_show: unknown language %', p_lang
      using errcode = 'raise_exception';
  end if;

  if (select is_demo and sample_kind is null from public.organizations where id = p_org) is not true then
    raise exception 'seed_demo_run_of_show refused: % is not a demo org', p_org
      using errcode = 'raise_exception';
  end if;

  if v_de then
    v_columns := '[
      {"key":"audio","label":"Ton","width":160,"visible":true},
      {"key":"light","label":"Licht","width":160,"visible":true},
      {"key":"video","label":"Video","width":160,"visible":true},
      {"key":"notes","label":"Notizen","width":160,"visible":true}
    ]'::jsonb;
  else
    v_columns := '[
      {"key":"audio","label":"Audio","width":160,"visible":true},
      {"key":"light","label":"Light","width":160,"visible":true},
      {"key":"video","label":"Video","width":160,"visible":true},
      {"key":"notes","label":"Notes","width":160,"visible":true}
    ]'::jsonb;
  end if;

  -- The running order. duration is seconds (null for sections and notes); cast is
  -- 'main' (confirmed main cast), 'all' (everyone confirmed) or null (no links).
  v_rows := jsonb_build_array(
    jsonb_build_object('kind', 'section', 'title', case when v_de then '1. Akt' else 'Act 1' end,
      'cells', '{}'::jsonb),
    jsonb_build_object('kind', 'item', 'duration', 120,
      'title', case when v_de then 'Begrüßung, Saallicht aus' else 'Welcome, house lights down' end,
      'cells', jsonb_build_object(
        'audio', case when v_de then 'Einlassmusik ausblenden' else 'Walk-in music fades' end,
        'light', case when v_de then 'Saal auf halb, dann aus' else 'House to half, then out' end)),
    jsonb_build_object('kind', 'item', 'duration', 1080, 'cast', 'main',
      'title', case when v_de then 'Eröffnungsszene' else 'Opening scene' end,
      'cells', jsonb_build_object(
        'audio', case when v_de then 'Mikros 1 bis 3 offen' else 'Mics 1 to 3 live' end,
        'light', case when v_de then 'LX 1 bis 12' else 'LX 1 to 12' end,
        'video', case when v_de then 'Hintergrund Loop A' else 'Backdrop loop A' end)),
    jsonb_build_object('kind', 'note',
      'title', case when v_de then 'Schnellumzug Hauptrolle, links hinter der Bühne'
                    else 'Quick change for the lead, stage left' end,
      'cells', '{}'::jsonb),
    jsonb_build_object('kind', 'item', 'duration', 1200, 'cast', 'main',
      'title', case when v_de then '2. Szene' else 'Scene 2' end,
      'cells', jsonb_build_object(
        'light', case when v_de then 'LX 13 bis 24' else 'LX 13 to 24' end)),
    jsonb_build_object('kind', 'section', 'title', case when v_de then 'Pause' else 'Interval' end,
      'cells', '{}'::jsonb),
    jsonb_build_object('kind', 'item', 'duration', 1200,
      'title', case when v_de then 'Pause' else 'Interval' end,
      'cells', jsonb_build_object(
        'light', case when v_de then 'Saallicht an' else 'House lights up' end,
        'notes', case when v_de then 'Bar offen, Klingel nach 15 Minuten'
                      else 'Bar open, bell at 15 minutes' end)),
    jsonb_build_object('kind', 'section', 'title', case when v_de then '2. Akt' else 'Act 2' end,
      'cells', '{}'::jsonb),
    jsonb_build_object('kind', 'item', 'duration', 1500, 'cast', 'main',
      'title', case when v_de then '3. Szene' else 'Scene 3' end,
      'cells', jsonb_build_object(
        'video', case when v_de then 'Hintergrund Loop B' else 'Backdrop loop B' end)),
    jsonb_build_object('kind', 'item', 'duration', 300, 'cast', 'all',
      'title', case when v_de then 'Finale und Verbeugung' else 'Finale and bows' end,
      'cells', jsonb_build_object(
        'audio', case when v_de then 'Auslassmusik' else 'Exit music' end,
        'light', case when v_de then 'Verbeugungslicht, dann Saallicht an'
                      else 'Bow state, then house lights up' end))
  );

  for v_date in
    select d.id, d.show_id
      from public.show_dates d
      join public.shows s on s.id = d.show_id
     where d.org_id = p_org
     order by s.sort_order, s.id, d.date, d.session_1, d.id
  loop
    if v_date.show_id is distinct from v_prev_show then
      v_prev_show := v_date.show_id;
      v_original := null;
    end if;

    insert into public.run_of_show_sheets (org_id, show_date_id, columns, copied_from_sheet_id, created_by)
    values (p_org, v_date.id, v_columns, v_original, p_actor)
    returning id into v_sheet;
    if v_original is null then
      v_original := v_sheet;
    end if;

    for i in 0 .. jsonb_array_length(v_rows) - 1 loop
      insert into public.run_of_show_rows (org_id, sheet_id, position, kind, title, duration_seconds, cells)
      values (
        p_org, v_sheet, i,
        v_rows->i->>'kind',
        v_rows->i->>'title',
        (v_rows->i->>'duration')::int,
        v_rows->i->'cells')
      returning id into v_row;

      v_cast := v_rows->i->>'cast';
      if v_cast is not null then
        insert into public.run_of_show_row_artists (org_id, row_id, artist_id)
        select p_org, v_row, b.artist_id
          from public.bookings b
         where b.show_date_id = v_date.id
           and b.status = 'confirmed'
           and (v_cast = 'all' or not b.is_understudy);
      end if;
    end loop;
  end loop;
end;
$$;

revoke all on function public.seed_demo_run_of_show(uuid, uuid, text) from public, anon, authenticated;
grant execute on function public.seed_demo_run_of_show(uuid, uuid, text) to service_role;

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

-- Service-role-only (mirrors the original): block direct anon/authenticated
-- calls and grant service_role explicitly in the same file.
revoke all on function public.seed_demo_org(uuid, text, uuid, text) from public, anon, authenticated;
grant execute on function public.seed_demo_org(uuid, text, uuid, text) to service_role;

-- ── 3. Existing demo orgs get the module ──────────────────────────────────────
insert into public.org_entitlements (org_id, feature, enabled)
select o.id, 'run_of_show', true
  from public.organizations o
 where o.is_demo and o.sample_kind is null
on conflict (org_id, feature) do update set enabled = true;
