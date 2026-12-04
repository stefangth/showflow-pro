# Today At-Risk Alignment Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Today, the Dates board and the server alert judge "at risk" by one rule, Today shows a calm "Waiting on answers" card, and the rule is written where users read it.

**Architecture:** `computeTierAttention` becomes per date with the server's math (`_shared/tierFill.ts`: live asks + yes + booked, any step, understudies included, against `main_cast_slots`) and marks dates covered only by later-step asks. `computeToday` splits those into a new `waiting` list that is not counted. `needsYou` reads a new `covering` count. Copy goes in the Help glossary and the Settings helper. The demo seed's top-ups shrink so the 3 / 5 / 4 story holds.

**Tech Stack:** TypeScript, React, Vitest, PL/pgSQL, pgTAP, Playwright.

**Spec:** `docs/superpowers/specs/2026-12-04-today-at-risk-aligned-design.md`

## Global Constraints

- Covering = bookings with status `confirmed` or `soft_booked`, plus `suggested` with `offer_expires_at` null or in the future; any `offer_tier` (null included); main and understudy alike. Parts needed = `main_cast_slots`.
- Expires soon = any `suggested` booking on the date due in (now, now + 24h].
- Waiting on answers = not short, not expiring soon, and short when live asks with `offer_tier > 1` are left out.
- Copy: EN and DE, Du form, no em or en dashes, no exclamation marks, vocabulary variables for domain nouns, token-only UI.
- Server functions unchanged; no system map change; no changelog entry for Demo Mode parts.
- Demo promises: Today 3 after seeding, 5 after `run_clock_to_1700`, 4 after `fill_date`.

## Review Focus

1. A date with two open steps and a lapsed step 1 ask: not counted twice, one card. Pinned in Task 1 (one item per date).
2. A manual booking (`offer_tier` null) covers a part. Pinned in Task 1.
3. An expiring-soon date that is also only covered by step 2 asks shows the needs-human card, not the calm one. Pinned in Task 2.
4. `fillingOnTheirOwn` counts calm dates. Pinned in Task 2 (hook test).
5. Needs you with an understudy booking covering a main part: not listed. Pinned in Task 3.

---

### Task 1: One rule in `computeTierAttention`

**Files:** Modify `src/lib/bookingCockpit.ts`, `src/lib/bookingCockpit.test.ts`.

**Interfaces:** Produces `TierAttentionItem` with one item per show date: `{ showDateId, date, program, subProgram, custom, tier (lowest open tier), filled (covering), required (main_cast), atRisk, expiresSoon, waitingOnAnswers, laterAsks (live asks with tier > 1), partsOpenWithoutLaterAsks }`. Items with none of `atRisk`, `expiresSoon`, `waitingOnAnswers` are omitted.

- [ ] Tests first: understudy booking covers; lapsed ask does not; tier 2 ask covers and sets `waitingOnAnswers`; manual booking covers; two input rows for one date give one item; expiring ask flags `expiresSoon`; no slots config skipped. Run `npx vitest run src/lib/bookingCockpit.test.ts`: FAIL.
- [ ] Implement; run: PASS. Commit `judge today at risk per date like the server`.

### Task 2: Calm card

**Files:** `src/lib/autopilot/today.ts` (+test), `src/hooks/useAutopilotToday.ts` (+test), `src/components/today/WaitingDateCard.tsx` (new, + test), `src/components/today/TodayPage.tsx` (+test), `src/i18n/locales/{en,de}/today.json`.

**Interfaces:** `TodayModel.waiting: WaitingDate[]` with `{ kind: "waiting", showDateId, date, title, where, daysOut, asksOut, partsOpen }`. Not part of `items` or `openCount`. Facts are fetched for at-risk and waiting dates; lapsed offers only for at-risk dates.

- [ ] Tests first: `computeToday` puts a waiting date in `waiting`, not `items`; `openCount` ignores it; expiring + waiting goes to `items`. Hook: `fillingOnTheirOwn` counts waiting dates. Card renders eyebrow `waiting.badge`, body, and an "Open the date" link calling `onOpenDate`; no buttons.
- [ ] Copy (`today.json`, `waiting.*`): en `badge` "Waiting on answers"; `body_one/_other` "{{count}} ask is out for {{parts}} open part. Nothing to do until it is answered." / "{{count}} asks are out ... until they are answered." (parts pluralised via a nested `$t` or separate keys); `openDate` reuses `atRisk.openDate`. de in Du form.
- [ ] Implement (accent tone like `CancelledUntoldCard`, `shadow-elev2`). Run `npx vitest run src/lib/autopilot src/hooks/useAutopilotToday.test.tsx src/components/today src/i18n`: PASS. Commit `show a calm card for dates waiting on answers`.

### Task 3: Needs you follows the rule

**Files:** `src/data/bookings.ts` (`fetchBookingCountsByDate` adds `covering`, takes `now = new Date()`), `src/lib/calendar/types.ts` (`covering?: number`), `src/lib/calendar/producerData.ts`, `src/lib/calendar/slots.ts` (`openToOfferSlots` uses `covering` when present), tests beside each.

- [ ] Tests first: counts give `covering` with understudies and without lapsed asks; `openToOfferSlots` uses it; needsYou does not list a date whose understudy covers the last main part.
- [ ] Implement; run `npx vitest run src/data/bookings.test.ts src/lib/calendar`: PASS. Commit `count understudies and drop lapsed asks in needs you`.

### Task 4: Write the rule down

**Files:** `src/i18n/terms.ts` (terms `atRisk`, `waitingOnAnswers`), `src/lib/help/glossary.ts`, `src/i18n/locales/{en,de}/settingsBookingFlow.json` (`atRiskHelper`), `src/lib/help/items.ts` (P4.2 one sentence), `docs/app-logic.md`.

- [ ] Run `npx vitest run src/lib/help src/i18n`: PASS (copy lint, parity, vocabulary lint). Commit `explain the at-risk rule in help and settings`.

### Task 5: Demo seed

**Files:** `supabase/migrations/20261204171007_demo_seed_cast_2.sql` (edited in place: unpushed), `supabase/tests/demo_seed_full_season.test.sql`.

- [ ] pgTAP first: `at_risk_days` mirrors the new rule; still `[3, 12, 30]`; top-ups `0 + 1 + 9`; fill target has 2 main bookings and no understudy.
- [ ] Seed: top-ups `holds` 0, `hold` 1, `offers` 3; fill target drops the understudy row. Header comment updated. Run the wrapped pgTAP files: PASS. Commit `size demo top-ups to the main parts`.

### Task 6: E2E and gates

- [ ] `e2e/demo-mode.spec.ts` test 12: after the Cast 2 click the card shows "Waiting on answers" and the headline reads 4. Walk 3 / 5 / 4 unchanged.
- [ ] Run the demo e2e file, `npm run verify:fast`. Commit `check the calm card end to end`.
