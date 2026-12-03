-- Shared sample workspace, part 2: sample_state, the production-sample content and the
-- reseed.
--
-- The production samples reuse the demo seed (same story, same 24 dates), so
-- wipe_demo_org and seed_demo_org are re-created below with ONE change each: their guard
-- line also accepts a sample org (wipe: any sample kind; seed: the production kind).
-- Every other line is a verbatim copy of the newest definition. The demo is unchanged.
--
-- reseed_sample_org flips the transaction-local write switch (showflow.sample_write) for
-- the guard from part 1, wipes, seeds, links the named artist to the sample artist login
-- and stamps sample_state. It runs inside the caller's transaction, so visitors never see
-- a half-seeded org. Seeding never references a real person: with p_actor null the only
-- artist link is sample_state.artist_user_id.

-- ── sample_state ────────────────────────────────────────────────────────────
create table public.sample_state (
  org_id uuid primary key references public.organizations (id) on delete cascade,
  artist_user_id uuid null references auth.users (id) on delete set null,
  artist_name text not null,
  seeded_on date null,
  seed_version int not null default 0
);

alter table public.sample_state enable row level security;

create policy sample_state_select on public.sample_state
  for select to authenticated
  using (public.is_org_member(auth.uid(), org_id));

grant select on public.sample_state to authenticated;
grant select, insert, update, delete on public.sample_state to service_role;

-- It has an org_id column, so it carries the read-only guard like every tenant table.
create trigger zz_sample_readonly_guard
  before insert or update or delete on public.sample_state
  for each row execute function public.guard_sample_readonly();

create or replace function public.sample_seed_version()
returns int
language sql
immutable
as $$ select 1 $$;

grant execute on function public.sample_seed_version() to anon, authenticated, service_role;

-- ── wipe_demo_org: guard also accepts a sample org ─────────────────────────
create or replace function public.wipe_demo_org(p_org uuid)
returns void
language plpgsql
security definer
set search_path = public
as $$
begin
  if (select is_demo or sample_kind is not null from public.organizations where id = p_org) is not true then
    raise exception 'wipe_demo_org refused: % is not a demo org', p_org
      using errcode = 'raise_exception';
  end if;

  -- FK-safe order. Only tenant DATA is removed; the org row, memberships,
  -- entitlements and app_settings (booking flow) are preserved.
  delete from public.demo_captured_sends where org_id = p_org;
  delete from public.hire_order_signatures where org_id = p_org;
  delete from public.hire_order_dates where org_id = p_org;
  delete from public.hire_orders where org_id = p_org;
  -- NOTE: issued/countersigned hire-order PDFs in the `hire-orders` storage bucket
  -- (under the `<org_id>/` prefix) are NOT deleted here: this Postgres version guards
  -- storage.objects with a protect_delete() trigger that forbids direct SQL deletes.
  -- The demo-ops edge function removes those via the Storage API after this RPC.
  delete from public.chat_messages where org_id = p_org;
  delete from public.chats where org_id = p_org;
  delete from public.show_date_offer_tiers where org_id = p_org;
  delete from public.blocked_dates where org_id = p_org;
  delete from public.notifications where org_id = p_org;
  delete from public.bookings where org_id = p_org;
  delete from public.show_dates where org_id = p_org;
  delete from public.cast_members where org_id = p_org;
  delete from public.artists where org_id = p_org;
  delete from public.casts where org_id = p_org;
  delete from public.cities where org_id = p_org;
  delete from public.shows where org_id = p_org;
end;
$$;

-- Only the service role (via the demo-ops edge function) may execute this; revoke
-- from anon/authenticated too so it can never be called directly through PostgREST,
-- bypassing the edge role gate, and grant service_role explicitly (not via Supabase's
-- implicit default-privileges) in the same migration, per the hardening precedent in
-- 20260703100321_harden_rpc_grants_service_role_only.sql.
revoke all on function public.wipe_demo_org(uuid) from public, anon, authenticated;
grant execute on function public.wipe_demo_org(uuid) to service_role;

-- ── seed_demo_org: guard also accepts a production sample org ─────────────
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
      (array['Hamlet','Carmen','Faust','Macbeth','La Bohème','Cabaret'])[i],
      '2026/27', 'Stage A', 'Demo show.', 'active', 3, 1, i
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
        (array['Odeon','Apollo','Capitol','Atelier'])[1 + ((i + j) % 4)],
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
          values (p_org, v_date_id, v_artist_ids[12], 'cancelled', 1, now(),
            case when v_de then 'Nicht verfügbar' else 'Artist unavailable' end);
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

-- ── The reseed ──────────────────────────────────────────────────────────────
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
  if v_kind = 'staffing' then
    raise exception 'reseed_sample_org: the staffing sample content is not installed yet'
      using errcode = 'raise_exception';
  end if;

  perform set_config('showflow.sample_write', 'on', true);

  perform public.wipe_demo_org(p_org);
  perform public.seed_demo_org(p_org, 'full', null, v_lang);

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

create or replace function public.reseed_sample_orgs(p_force boolean default false)
returns int
language plpgsql
security definer
set search_path = public
as $$
declare
  r record;
  v_count int := 0;
begin
  for r in
    select o.id
      from public.organizations o
      join public.sample_state s on s.org_id = o.id
     where o.sample_kind is not null
       and (p_force
            or s.seeded_on is distinct from (now() at time zone 'Europe/Berlin')::date
            or s.seed_version < public.sample_seed_version())
     order by o.sample_kind, o.sample_lang
  loop
    begin
      perform public.reseed_sample_org(r.id);
      v_count := v_count + 1;
    exception when others then
      -- One sample failing must not stop the others; the subtransaction rolls it back.
      raise warning 'reseed_sample_org % failed: %', r.id, sqlerrm;
    end;
  end loop;
  return v_count;
end;
$$;

revoke all on function public.reseed_sample_org(uuid) from public, anon, authenticated;
grant execute on function public.reseed_sample_org(uuid) to service_role;
revoke all on function public.reseed_sample_orgs(boolean) from public, anon, authenticated;
grant execute on function public.reseed_sample_orgs(boolean) to service_role;
