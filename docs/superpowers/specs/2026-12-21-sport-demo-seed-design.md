# Sport demo seed: design

Approved by the owner on 2026-12-21.

## Why

A demo org whose workspace type is sport (DEMO 2 in production) is seeded with the
theatre season: Carmen, Faust, Hamlet, Aachen, Yasmin. `seed_demo_org` never reads
`org_kind`. The sport season exists, but only inside `seed_sport_sample`, which refuses
any org that is not one of the two shared sport samples. A rep who demos sport to a
club shows them an opera house.

## Goals

- Reset demo (and flag and seed) on a sport demo org fills it with the sport season:
  4 events, 24 home games, 6 roles, a main and a guest roster, 16 contractors, a game day
  rundown on every game.
- Every guided step works on it: Artist accepts, Run clock to 17:00, Drop notifications,
  Fill the date, Issue contract.
- The script rail reads in sport words: contractors, games, guest roster, Vertrag.

## Non-goals

- Staffing demo orgs keep the theatre season (out of scope, follow-up).
- The `small` volume has no sport variant: a sport demo is always the full season.
- No change to the two sport samples' content.

## Anti-goals

- The shared sport samples and the sport demo must not drift apart: one season, one body.
- Theatre demo orgs and the production samples must seed exactly as today.

## Decisions (owner approved)

1. One shared sport season, used by the sport samples and the sport demo.
2. The seed checks `org_kind`: sport gets the sport season, every other kind the theatre season.
3. Language picks the club. English: Riverside Falcons, Columbus, fees in USD. German:
   Elbe Falcons, Hamburg, fees in EUR. The demo org's own time zone and date format are
   not touched (the sample's `org_date_format` write is skipped for demos).
4. All guided steps work for sport.
5. Staffing stays out of scope.

## Approaches considered

- **A. Extract the season into one function both callers use (picked).** No drift; the
  existing sample test guards that the samples stay byte for byte the same.
- B. A second copy of the season inside the demo seed. Faster to write, drifts on the
  first edit.
- C. Branch in the demo-ops edge function. Leaves `seed_demo_org` seeding theatre on a
  sport org for any other caller.

## Shape

- `seed_sport_season(p_org, p_lang, p_person_user, p_demo) returns jsonb`: the body of
  today's `seed_sport_sample`. With `p_demo` it also stages the demo story and returns the
  cue targets:
  - game 4 (a Regular season game, today+10) gets one more offer, sent last night, from
    contractor 6 (Aaliyah Price / Ben Schuster): the `artist_accepts_offer` target;
  - game 5 (Rivalry night, today+13) has 2 of 3 main roles confirmed and no standby: the
    `fill_date` target;
  - the two offers lapsing at 17:00 (games 4 and 7) are the `lapse_offers`;
  - contracts are numbered `HO-DEMO-000n`, not `HO-SAMPLE-000n`;
  - no `org_date_format` write.
- `seed_sport_sample` keeps its guard and calls the season with `p_demo = false`.
- `seed_demo_sport(p_org, p_volume, p_actor, p_lang)`: season with `p_demo = true`, links the
  rep to contractor 1 (Maya Brooks / Lina Berg, two open offers and one confirmed game) and
  gives them the artist role, writes `demo_state` with the cue targets.
- `seed_demo_org` hands sport demo orgs (`is_demo`, no `sample_kind`, `org_kind = 'sport'`)
  to `seed_demo_sport`; everything else is unchanged.
- `run_demo_cue` `drop_notifications` names the person the accept cue promoted (looked up
  from the cue target, so theatre still reads Yasmin Aydın) and, for sport, calls the
  contract a Vertrag / contract instead of Engagementvertrag / hire order.
- Frontend: `scriptFor(orgKind)` returns the sport script (sport words in the holds,
  artist side and contract scenes) and `cueLabel` takes the kind (Contractor accepts,
  Vertrag ausstellen).

## Left to the builder

Exact pgTAP assertions, migration timestamp, test file names.
