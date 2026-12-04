# Demo seed: Cast 2 so the ask ladder can be shown

Status: approach picked by the owner (A, live click), doc awaiting approval.
Date: 2026-12-04. Size: a small change (one migration, one script line, tests).

## Intent

The presenter must be able to explain the ask ladder: who is asked first, and
who is asked next when the first cast cannot fill a date. Today the demo seed
creates one cast ("Ensemble") at priority 1 everywhere, so tier 2 never exists
and the ladder cannot be shown.

## Goals

- A second cast, "Cast 2", sits at priority 2 in every city and for every show.
- After the 17:00 cue, the at-risk cards for Elisa's and Marco's dates offer
  "Open it up to Cast 2" / "Cast 2 mit dazu holen" (the existing
  `onOpenNextCast` action on `AtRiskDateCard`), noting 4 free.
- One click runs the real `open-offer-tier` for tier 2: four tier 2 offers are
  created, a success toast names Cast 2, and the card stops offering it. With the default `offer_delivery`
  (digest) the emails wait for the evening digest, which the card's own note
  already says ("They would be asked tonight at 19:00"). No outbox send is
  promised.

## Non-goals and anti-goals

- No new cue, no new scene, no new UI.
- The seed's documented promises do not move: 24 dates, 16 fully filled,
  8 with tier 1 offers; Today at-risk count 3 after seeding, 5 after the 17:00
  cue, 4 after the fill cue; all `cue_targets`; names identical in EN and DE.

## Approaches

| | Approach | Verdict |
|---|---|---|
| A | Seed Cast 2 at priority 2, presenter clicks the real "Open it up to Cast 2" | **Picked**: real product, counts unchanged |
| B | Seed tier 2 already open with Cast 2 offers out | Rejected: nothing happens live, counts would shift |
| C | New cue for tier 2 in the run of show | Rejected: most work, copies what the real button does |

## Design

New migration that re-creates `seed_demo_org` (verbatim copy of the newest
definition in `20261203120100_sample_reseed.sql`) with these changes only:

1. Insert a second cast `('Cast 2', 'Demo second cast.')`.
2. Add `cast_city_priority` rows at priority 2 for Cast 2 in all four cities.
3. Add `show_cast_eligibility` rows at priority 2 for Cast 2, for every show
   and city. Required: show-scoped priorities win outright over the city list
   (`resolveTierLadder`, `fetchOfferTiers`), so without these rows Cast 2
   would never appear.
4. Seed 4 new artists in both volumes, members of Cast 2 only, with no
   bookings: `Clara Wendt`, `Felix Ortmann`, `Ida Brenner`, `Noah Petersen`
   (same in EN and DE), emails `artist-c2-<n>@demo.invalid`, status `active`.
   They are kept out of `v_artist_ids`, so the filled-date rotation and the
   artist index map are unchanged.
5. The tier 1 top-up query excludes Cast 2 members, so they stay free for
   tier 2 (otherwise the top-ups would give them tier 1 offers and the free
   count would drop).
6. `sample_seed_version()` returns 2, so the nightly reseed refreshes the
   shared production samples, which reuse this function.

Script (`src/lib/demo/scenes.ts`, scene `holds-expire`), one sentence added at
the end of the Say line:

- en: "And the ladder knows who is next: one click opens these dates up to Cast 2."
- de: "Und die Leiter weiß, wer als Nächstes dran ist: Ein Klick holt Cast 2 mit dazu."

## Tests

- pgTAP (`supabase/tests/demo_seed_cast_2.test.sql`): after `seed_demo_org`
  there are 2 casts; Cast 2 has priority 2 in all 4 cities and for every
  show/city pair; it has exactly 4 members; none of them has a booking; the
  existing counts (24 dates, 16 filled, tier 1 rows on 8) still hold.
- Existing pgTAP for the demo seed and sample reseed stay green.
- E2E (`e2e/demo-mode.spec.ts`, test 12): after the 17:00 cue an at-risk card
  shows "Open it up to Cast 2"; clicking it on one card shows the success
  toast and the card no longer offers Cast 2.

## Left to the builder

- Whether the e2e click needs a wait for the `open-offer-tier` round trip.
- Note (found while building, then changed): at first the click did not
  clear the card, because at risk was judged per tier. The owner then picked
  one at-risk rule for every surface
  (`2026-12-04-today-at-risk-aligned-design.md`): after the click Elisa's date
  turns into a calm "Waiting on answers" card and the Today count drops by one.
  The e2e check runs as its own last test so the walk keeps its numbers.
- Confirm in the local stack that `open-offer-tier` runs for a demo org
  (booking_flow is on in demo orgs) and that the click does not shift the
  Today counts the later cues and e2e tests expect.
