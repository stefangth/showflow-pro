# Quick start per workspace type: design

**Date:** 2026-12-02 · **Status:** draft, awaiting owner approval
**Surface:** `/get-running` (v3 board), new "Quick start" card on top · **Audience:** org admins
and production team members who can manage dates

## Intent

Get running has 17 steps in three phases. Only a few of them stop the first ask from going
out, but a new org meets all of them at once, phrased for theatre productions. Showflow is now
sold to staffing agencies as well, where casts, a ranked city ladder and understudies are
foreign concepts.

The owner wants a **short route to the first ask, chosen by workspace type** (`org_kind`), so a
new org reaches its first real result fast and everything else is asked for later. This round
ships it for **both** workspace types that exist today, `production` and `staffing`. The
onboarding funnel (spec `2026-12-02-onboarding-funnel-by-workspace-type-design.md`) will show
whether it works per type.

## Goals

- A new org can send its first ask in 5 steps (staffing) or 6 steps (production).
- A staffing agency never has to understand casts or the city ladder to send its first ask.
- Everything the quick start creates is ordinary data, so the full board, the booking engine,
  the funnel and every other screen treat it like data entered anywhere else.
- Adding a third workspace type later means filling in a registry entry, not new code paths.

## Non-goals

- No change to the 17-step board model (`src/lib/getRunning/steps.ts`), its counters or its
  completion rules. The board stays below the card, unchanged.
- No change to how offers are sent, held, confirmed, expired or escalated.
- No import step in the quick start (Sheet/Airtable stay on the full board).
- No per-type sample workspace (a later step).

## Anti-goals

- **Must not claim a step is done when it is not.** Each quick start step is done only when the
  thing it names exists (same rule as the Get running audit, 2026-08-24).
- **Must not describe the booking flow wrongly.** People who accept are held, not booked; the
  team confirms. Offers go out with the evening digest; the answer window starts then. All
  wording about what happens after an ask comes from the existing booking-flow narration
  (`src/lib/bookingFlow.ts`, `inPracticeRows` / `describeTonight*`), so it stays true under every
  flow preset, including direct booking.
- **The automatic "Everyone" team must never override what an agency set up by hand.**

## Approaches considered

| | Approach | Trade-off |
|---|---|---|
| **A (chosen)** | A "Quick start" card above the existing board, opening the same inline wizard frame (`WizardShell`), with a step list per workspace type. | One new card and a few new steps; the audited 17-step model is untouched. |
| B | Reshape the existing board per type: reorder, hide non-essentials until the first ask. | No new surface, but rewrites the model, counters and many recently fixed tests. |
| C | A separate first-run page before Get running. | Clean, but reintroduces a third onboarding surface that earlier work merged away. |

The owner picked A, "for now".

## Decisions (owner)

1. Quick start ships for **staffing and production** in this round.
2. **Staffing: an automatic default team "Everyone"** that holds every staff member and is
   ranked first in every city, kept in sync automatically. Refined after the builder check
   (owner chose "split the sync in two"): **people** sync always (new staff join Everyone until
   the agency deletes it or switches it to manual); **cities** sync only for new cities (a city
   with no ranking yet gets Everyone first). Existing rankings are never touched, so the sync
   never overrides anything the agency set by hand, and nobody added later falls through.
3. "Everyone" must be **clearly explained** where it appears, including that it is ranked first
   in every city, and the UI must **encourage setting up additional teams**.
4. **Production: one named main cast**, chosen on the quick start: the admin names it
   (pre-filled "Main cast") and ticks members from the artists just added. It is ranked first in
   every city. Members are **never** added automatically.
5. Layout and copy as in the approved mockups (`.superpowers/brainstorm/90223-1796172961/content/
   quickstart.html`, local): card with step chips and Continue, the "Everyone" note on Add staff,
   the Main cast step, and the "Send first ask" summary with "Send the ask" and "Not yet". The
   last screen's draft wording ("first 2 to say yes get it", "48 hours") is replaced per the
   anti-goal above.

## The routes

Step lists live in the workspace-type registry (`src/lib/orgKind.ts`, a new
`QUICK_START: Record<OrgKind, QuickStartStepKey[]>` block next to `VOCABULARY`), so a third kind
adds an entry. Labels use the existing vocabulary variables.

| # | Staffing (5) | Production (6) | Done when |
|---|---|---|---|
| 1 | First client | First production | the org has ≥ 1 active show |
| 2 | First shift | First date | ≥ 1 future, non-cancelled show date with a city **and** a time (`session_1`) |
| 3 | People per shift | Parts per show | the show of the **target date** has `main_cast_slots >= 1` |
| 4 | Add staff | Add artists | ≥ 1 active artist |
| 5 | (none) | Main cast | ≥ 1 cast with ≥ 1 member ranked priority 1 in the first date's city |
| 6 | Send first ask | Send first ask | ≥ 1 booking exists for the org (any status), or ≥ 1 `booking_audit_log` row |

**Target date** (builder's call): the earliest future, non-cancelled date that has a city and a
time. Steps 3, 5 and Send first ask all read this one date, so they cannot disagree.

Step 6 uses the same proof as the funnel's "First ask sent", so the two never disagree. For
staffing, step 5 is not shown because "Everyone" normally satisfies it. If it does not (the
agency changed the ranking, or Everyone was deleted), the Send first ask step's dry run shows the
reason ("Nobody is ranked first in <city>") with a link to the ranking. The quick start never
recreates or re-ranks Everyone itself (builder's call).

**Reused bodies:** productions step (`ProductionsStep`), the date form (`ShowDateFormDialog`
fields, inline, with city creatable in place), the parts count (`SlotsStep` /
`PartsEditorSheet`), and people (`PeoplePanelBody`). **New bodies:** the Everyone note (inside
Add staff, staffing only), Main cast (production), Send first ask (both).

## The card

- Shown on `/get-running` above the board when **all** of these hold: the viewer is an admin,
  or a producer holding **all** of `manage_productions`, `manage_show_dates`, `manage_casts` and
  `run_offer_engine` (`useCan`); the org has the `booking_flow` entitlement; the org is not a
  demo org; and the org has **not sent an ask yet** (step 6 not done). A producer missing any of
  the four sees no card (builder's call: a half-usable route is worse than the full board).
- Orgs that already have some setup see the card with those steps pre-ticked. That is intended:
  the card's job is the first ask, however far an org already got.
- Content: eyebrow "Quick start", title "Send your first ask in N steps", one line ("About 5
  minutes. Everything else can wait until your first {{showDate}} is asked."), the steps as
  chips (done / current / to do) and a primary button "Continue: <next step>".
- Below it, the existing board gets the heading "Everything else" while the card is shown.
- After step 6 is done: the card shows "First ask sent. See answers on Today" with a link to
  Today and a close button, until the viewer closes it (`useRailDismissed("quick-start", orgId)`,
  per browser and org, like the other rails). Builder's call: per browser is enough, since the
  card can only reappear for an org that has never sent an ask.

## Staffing: the "Everyone" team

**Data.** A normal cast row, flagged as automatic: `casts.auto_kind text null` (only value
`'everyone'`) and `casts.auto_sync boolean not null default false`. RLS unchanged (casts are
already org-scoped).

**When it exists.** Created by a database function `ensure_everyone_team(p_org)`:
- when a staffing org gets its first active artist (trigger), regardless of how many cities it
  has; it ranks Everyone first in every existing city that has no priority-1 row;
- by a one-time backfill for staffing orgs that have **no casts and have never had a booking**
  (no `bookings` and no `booking_audit_log` rows). Orgs that already ask people are left alone
  (builder's call: never change live offer targets silently).
Never created for production orgs, or for staffing orgs that already have any cast.

**Sync, all in the database** (form entry, bulk import, Airtable sync and invites behave the
same), only while `auto_sync = true` and the org's kind is `staffing`. The sync **only adds
rows**; it never updates or deletes anything:
- *People:* an artist inserted as `active`, or updated to `active`, in the org is added to
  Everyone's `cast_members` (no-op if already a member). Deactivating an artist does not remove
  them; the engine already skips inactive artists, and every count shown in the quick start
  uses the same `status = 'active'` filter.
- *Cities:* a city inserted in the org gets a priority-1 `cast_city_priority` row for Everyone,
  **only if** that city has no priority-1 row yet (respects `UNIQUE (city_id, priority)`).
  Existing cities are never re-ranked.

**How the agency's own teams fit in.** Ranking their own team first in a city moves Everyone to
a lower rank there (an ordinary ranking edit); Everyone becomes that city's fallback, still
receiving new staff. Nothing about that edit stops the sync.

**Sync stops** (`auto_sync := false`) only when:
- the agency switches Everyone to manual (action "Stop adding new people automatically" on the
  Everyone row in Casts and cities settings, with a confirm that says new staff must then be put
  in a team by hand), or
- the org's kind changes away from `staffing`.
Deleting Everyone simply removes it; it is not recreated. There is no automatic way back on
after a stop (builder's call; a super-admin can set the flag if ever needed).

**Explained where it appears** (copy through `t()`, EN + DE Du, vocabulary variables, no dashes):
- On the quick start's Add staff step: the note from the mockup. In substance: everyone you add
  joins "Everyone"; it is ranked first in every city, so each {{showDate}} is offered to all your
  {{artists}} at once; new {{artists}} join it automatically, also later. Then the nudge: want some
  {{showDates}} to go to certain people first? Create a {{cast}} (for one {{production}} or a
  {{skill}}) and rank it above Everyone; Everyone then stays as the fallback and keeps collecting new
  {{artists}}. Link to where teams are made.
- Wherever casts/teams are listed or ranked (Casts and cities settings, the board's coverage
  step, a date's cast list in the cockpit): an "Automatic" `StatusPill` (tone `accent`) on
  Everyone while `auto_sync` is on, with a tooltip: new {{artists}} join automatically, new
  cities rank it first, and your own rankings are never changed.
- The full board's coverage step, for a staffing org whose Everyone is still automatic, shows a
  suggestion "Set up your own {{casts}}" instead of the ranking matrix as its first screen; it
  stays a suggestion, never a blocker.

## Production: the main cast

- Step 5 "Main cast": a name field pre-filled with the vocabulary's cast word ("Main cast" in
  production EN), and the org's active artists as checkboxes (the ones added in step 4 first).
  At least one member is required to continue.
- Saving calls an RPC `create_main_cast(p_org, p_name, p_artist_ids)`: `security definer`,
  `set search_path = public`, raises 42501 unless `has_org_role(auth.uid(), p_org, admin|producer)`
  and, for producers, the `manage_casts` capability; checks every artist id belongs to `p_org`;
  execute granted to `authenticated` and `service_role` (house rule)
  that creates the cast, its members, and a priority-1 `cast_city_priority` row in **every city
  of the org that has no priority-1 cast yet**. It never changes existing rows.
- Explained on the step (mockup): your main cast is asked first in every city; if they do not
  fill a date you can ask the next cast; artists added later are not added to a cast on their
  own. Nudge: a second cast or a different cast per city, with a link to the ranking.
- If the org already has a staffed priority-1 cast in the first date's city, step 5 is done and
  shows "Already set: <cast name>" instead of the form.
- No automatic sync for production.

## Send first ask

- Shows the first eligible date (earliest future date that passes steps 2 and 3): its
  production, date, time and city, the number of people needed (main slots), and who will be
  asked (the tier-1 cast name and its active member count, from the existing tier map,
  `resolveNextOfferTarget`).
- It defers every other prerequisite to `open-offer-tier` itself rather than re-checking flow
  presets or the booking setup rail: before the button is enabled it runs the existing dry run (`DryRunDialog` logic / the
  `open-offer-tier` dry-run path) and shows any exclusions in plain words (blocked dates,
  missing skills, not eligible). If nobody can be asked, the button is disabled with the reason
  and a link to fix it, never a silent no-op.
- The "what happens next" paragraph comes from the booking-flow narration for the org's actual
  flow (see anti-goals). No numbers are hardcoded.
- "Send the ask" calls `open-offer-tier` for that date at tier 1 (the same call the date cockpit
  makes). "Not yet" closes the wizard; the card stays.
- Errors from the function are shown with `toast.error`, and the step stays not done.

## Edge cases the builder must handle

- A staffing org whose kind is still the default (`org_kind_set_at` null): the quick start uses
  the org's current kind. The board's existing advisory "workspace" step is unchanged.
- An org that switches kind mid-quick-start: the card re-reads the kind and its step list; data
  already created stays.
- Dates without a time or city never count for step 2, and the date step requires both.
- Past dates never count (step 2 is future only).
- Producer viewers missing any of the four capabilities: no card.
- `casts.auto_kind` / `auto_sync` are added to the cast queries behind Casts and cities settings,
  the board's coverage step and the cockpit cast list (types regenerated, mirrors synced). That is
  expected scope.

## Out of scope / later

- A third workspace type, per-type sample workspaces, import presets per type.
- Changing which steps the full board shows per type.

## Delivery notes

- New copy in the `getRunningV3` namespace (or a new `quickStart` namespace), EN + DE key
  parity, Du, vocabulary variables, no dashes (CI lint).
- **Help center:** update the getting-started items in `src/lib/help/items.ts` (EN + DE) to
  mention the quick start and the Everyone / main cast rules.
- **System map:** the Everyone sync triggers are automation, so `docs/system-map.md` and
  `src/data/systemMap.ts` get entries in the same PR.
- **Changelog:** user-facing; add a `### New` bullet at release.
- Page mini: none new (`/get-running` has one).
- Tests: pgTAP for `ensure_everyone_team`, every sync trigger, every stop condition, the
  backfill rule and `create_main_cast`; unit tests for the per-kind step done-rules; component
  tests for the card, Everyone note, Main cast and Send first ask (including the disabled
  "nobody can be asked" state); one Playwright flow per kind from an empty org to a sent ask.
