# Today: one at-risk rule, a calm "Waiting on answers" card, and the rule written down

Status: owner decisions taken in chat (calm card B; align with the server;
understudy bookings count; adapt the demo story; document the rule where users
see it). Doc awaiting approval.
Date: 2026-12-04. Size: a small change.

## Intent

Today, the Dates board ("Needs you") and the hourly server alert
(`tier-at-risk-watcher`) each judged "at risk" differently. Today counted one
ask step at a time against main + understudy parts, so after "Open it up to
Cast 2" the card stayed red even with four new asks out. The owner wants one
rule everywhere, a calm card for dates that are only waiting on asks, and the
rule explained to users.

## The rule (one sentence for users, then exact)

A date is at risk when the people covering it are fewer than its main parts.

- Parts needed: `main_cast_slots`. Shows without it are skipped (as today).
- Covering: every non-cancelled booking on the date, from any ask step and
  booked by hand, main or understudy: booked (`confirmed`), said yes
  (`soft_booked`), or asked with the ask still running (`suggested` with no
  deadline or a deadline in the future). This is exactly the server's math
  (`_shared/tierFill.ts`), so the server does not change.
- Still flagged on Today: a date with an ask it needs due within 24 hours ("expires soon"; a spare ask on a covered date is not flagged),
  any step.
- Only dates with an open ask step on Today are judged (unchanged input:
  `fetchTierAttention`).

## The calm card

When a date is covered only because a later step's asks are out (covering
without the asks of steps above 1 would be short), Today shows it as
"Waiting on answers": violet accent, no action buttons, one "Open the date"
link. It does not count in "N things need a human" or the nav badge; it
counts in "filling on their own".

- en eyebrow: "Waiting on answers"; body: "{{count}} asks are out for
  {{parts}} open parts. Nothing to do until they are answered." (plural forms).
  Built without the cast name and the evening email note: the model has no
  reliable source for which cast a later ask came from or whether its email
  went out yet (builder's call).
- de eyebrow: "Wartet auf Antworten"; body in Du form, no dashes.

## Needs you (Dates board)

My call: `needsYou.ts` follows the same rule (understudy bookings count toward
main parts; lapsed asks do not), so all three surfaces agree.

## Writing the rule down (visible to users)

- Help glossary: two new entries, "At risk" and "Waiting on answers", EN and
  DE, using the vocabulary variables. These are the texts the coming inline
  term explainers will show on Today.
- Settings, Booking flow: the at-risk alert helper says the same rule
  ("main parts", "understudies count", "asks past their deadline do not").
- `docs/app-logic.md`: one paragraph with the exact rule.
- Help item P4.2 gets one sentence pointing at the rule.

## Demo story

Numbers stay: Today 3 after seeding, 5 after the 17:00 cue, 4 after the fill
cue. New: clicking "Open it up to Cast 2" on Elisa's date turns it into a
calm card and the count drops by one.

Seed changes (in `seed_demo_org`):
- Top-up asks match the main parts: 0 on Elisa's date, 1 on Marco's date,
  3 on each offer date (were 1, 2, 4).
- The fill target starts with 2 main bookings and no understudy (was 2 + 1),
  so it is short; the fill cue still fills it to 3 + 1.

My call: change the unpushed `20261204171007_demo_seed_cast_2.sql` in place
(never applied outside local stacks) instead of copying the function a
fourth time; `sample_seed_version()` stays 2.

## Not changing

Server functions and automation (no system map change). The ask ladder, the
digest, the alert switch.

## Tests

- Unit: the new rule in `computeTierAttention` (understudy counts, lapsed ask
  does not, any step counts, manual booking counts, expires soon); the calm
  card split in `computeToday`; `needsYou` understudy case.
- pgTAP: the SQL mirror of the Today rule in `demo_seed_full_season` follows
  the new rule; top-up count 0 + 1 + 9.
- E2E: test 12 expects the calm card and the count 4 after the Cast 2 click;
  the 3 / 5 / 4 walk is unchanged.

## Approaches considered

| | Approach | Verdict |
|---|---|---|
| A | Align all three to the server's math, calm card for later-step waits | Picked |
| B | Only hide Today's card after a later step opens | Rejected: three rules stay |
| C | Count main bookings only, fix the server too | Rejected by the owner: understudies count |
