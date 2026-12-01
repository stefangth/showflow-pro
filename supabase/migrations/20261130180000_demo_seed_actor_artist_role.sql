-- Demo seed: give the rep the artist role in their demo org.
--
-- Scene 4 sends the rep to /availability as the artist persona, but
-- ProtectedRoute checks real roles, so an org admin who is not a super-admin
-- was bounced to /today. org_memberships is unique on (org_id, user_id, role),
-- so the actor can hold admin and artist together. Body copied from
-- 20261130171243_demo_seed_story_counts.sql plus the membership insert.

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
  v_hold_expiry timestamptz := (current_date + time '17:00') at time zone 'Europe/Berlin';
  v_offer_expiry timestamptz := (current_date + time '23:00') at time zone 'Europe/Berlin';
  -- Autopilot's overnight asks: sent yesterday 19:00, answer due in two days.
  v_asked_at timestamptz := (current_date - 1 + time '19:00') at time zone 'Europe/Berlin';
  v_asked_expiry timestamptz := (current_date + 2 + time '23:00') at time zone 'Europe/Berlin';
  v_topup int;
  v_lena_expiry timestamptz := (current_date + 2 + time '17:00') at time zone 'Europe/Berlin';
  v_lena_offer_expiry timestamptz := (current_date + 2 + time '23:00') at time zone 'Europe/Berlin';
  i int;
  j int;
  m int;
begin
  if (select is_demo from public.organizations where id = p_org) is not true then
    raise exception 'seed_demo_org refused: % is not a demo org', p_org
      using errcode = 'raise_exception';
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
        current_date + v_offset,
        v_city_ids[1 + ((i + j) % 4)],
        (array['Grand Theatre','Riverside Hall','Lakeside Arena','Werkstatt'])[1 + ((i + j) % 4)],
        'open', (array['19:30','15:00','20:00']::time[])[1 + (j % 3)], 90
      ) returning id into v_date_id;

      -- Staged dates. Every other date is either one of the last three (offers
      -- out) or fully filled.
      v_role := case
        when i = 1 and j = 0 then 'accept'      -- Yasmin's offer, today+3
        when i = 2 and j = 0 then 'holds'       -- Elisa + Lena holds, today+9
        when i = 1 and j = 1 then 'hold'        -- Marco's hold, today+25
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
        insert into public.bookings (org_id, show_date_id, artist_id, status, offer_tier, offered_at, offer_expires_at)
        values (p_org, v_date_id, v_artist_ids[2], 'soft_booked', 1, now(), v_hold_expiry);
        -- Lena's own hold expires later, so the 17:00 cue never touches it.
        insert into public.bookings (org_id, show_date_id, artist_id, status, offer_tier, offered_at, offer_expires_at)
        values (p_org, v_date_id, v_artist_ids[5], 'soft_booked', 1, now(), v_lena_expiry);

      elsif v_role = 'hold' then
        insert into public.bookings (org_id, show_date_id, artist_id, status, is_understudy, offer_tier, confirmed_at)
        values (p_org, v_date_id, v_artist_ids[7], 'confirmed', false, 1, now());
        insert into public.bookings (org_id, show_date_id, artist_id, status, offer_tier, offered_at, offer_expires_at)
        values (p_org, v_date_id, v_artist_ids[3], 'soft_booked', 1, now(), v_hold_expiry);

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
      -- unique index).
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
     jsonb_build_object('artist_name','Yasmin Aydın','show','Hamlet','date', to_char(current_date + 20,'DD.MM.YYYY')), 450.00, 'EUR'),
    (p_org, 'HO-DEMO-0002', 'issued',
     jsonb_build_object('artist_name','Elisa Brandt','show','Die Zauberflöte','date', to_char(current_date + 27,'DD.MM.YYYY')), 520.00, 'EUR'),
    (p_org, 'HO-DEMO-0003', 'countersigned',
     jsonb_build_object('artist_name','Marco Reinsdorf','show','Faust','date', to_char(current_date + 34,'DD.MM.YYYY')), 480.00, 'EUR');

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
  values (p_org, v_artist_ids[5], current_date + 40, 'Urlaub');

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
  values (p_org, p_volume, current_date, jsonb_build_object(
    'artist_accepts_offer', v_accept_target,
    'fill_date', v_fill_target))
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
