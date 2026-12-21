# Sport demo seed Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** A sport demo org is seeded with the sport season and every guided step works on it.

**Architecture:** One migration extracts the sport season into `seed_sport_season`, adds
`seed_demo_sport`, and re-creates `seed_sport_sample`, `seed_demo_org` and `run_demo_cue`
(verbatim copies of their newest definitions plus the named changes). The frontend picks
the script rail copy by org kind.

**Tech Stack:** Postgres plpgsql, pgTAP, React + Vitest.

**Spec:** `docs/superpowers/specs/2026-12-21-sport-demo-seed-design.md`

## Global Constraints

- Copy: no em or en dashes, no exclamation marks, no emoji, German Du-form.
- Never hand-edit migrations once applied; the new file is created with `supabase migration new`.
- New SQL functions: `security definer`, `set search_path = public`, revoke from public/anon/authenticated, grant execute to service_role.
- Theatre demo and production sample seeds must not change behaviour.

## Review Focus

- Reseeding a sport demo twice in a row (reset after reset) must succeed: the unique indexes on bookings and roles reused by name.
- A theatre demo org switched to sport, then reset: wipe must clear the theatre rows first (DEMO 2's real path).
- A sport demo seeded with no actor (p_actor null): no rep link, no chat, still valid cue targets.
- The sport samples' nightly reseed must still pass `seed_sport_sample.test.sql` unchanged.
- Fill the date on the sport target must reach `fully_filled` (slot totals derived from named slots).

---

### Task 1: Migration and pgTAP

**Files:**
- Create: `supabase/migrations/<ts>_demo_seed_sport.sql`
- Test: `supabase/tests/demo_seed_sport.test.sql`

**Interfaces:**
- Produces: `public.seed_sport_season(p_org uuid, p_lang text, p_person_user uuid, p_demo boolean) returns jsonb`
  with keys `artist_accepts_offer`, `fill_date`, `lapse_offers`, `lapse_deadline`, `person_artist_id`;
  `public.seed_demo_sport(p_org uuid, p_volume text, p_actor uuid, p_lang text) returns void`.

- [ ] Write `demo_seed_sport.test.sql`: a sport demo org (EN with actor, DE without) seeded via
  `seed_demo_org`: 4 events, 24 games, 16 contractors, Columbus / Hamburg, 24 rundowns of 11 rows;
  no Carmen; `org_date_format` not written; `demo_state.cue_targets` has the 4 keys; accept target
  is a suggested offer by Aaliyah Price; `run_demo_cue` artist_accepts_offer, run_clock_to_1700
  (2 lapsed), drop_notifications (names Aaliyah Price, says contract), fill_date (target reaches
  fully_filled); theatre demo still gets Carmen; wipe + reseed works twice; `seed_sport_season`
  refuses a non-sport non-demo org.
- [ ] Run `supabase test db`: new test fails.
- [ ] Write the migration.
- [ ] Run `supabase test db`: all demo, sample and sport tests pass.
- [ ] Commit.

### Task 2: Script rail copy by org kind

**Files:**
- Modify: `src/lib/demo/scenes.ts`, `src/features/demo/DemoContext.tsx`, `src/components/demo/DemoScriptRail.tsx`, `src/i18n/copyLint.test.ts`
- Test: `src/lib/demo/scenes.test.ts`

**Interfaces:**
- Produces: `SPORT_SEASON: Scene[]`, `scriptFor(kind: OrgKind): Scene[]`, `cueLabel(cueId, lang, kind?: OrgKind)`.

- [ ] Tests: `scriptFor('sport')` has the same scene ids, routes, cues and spots as `SEASON_HANDOVER`;
  its holds scene names Aaliyah (en) and Ben (de) and the guest roster; no sport line says artist,
  Cast 2 or Engagementvertrag; `scriptFor('production')` and `scriptFor('staffing')` return
  `SEASON_HANDOVER`; `cueLabel('issue_hire_order','de','sport')` is `Vertrag ausstellen`.
- [ ] Run `npx vitest run src/lib/demo`: fail.
- [ ] Implement; DemoContext and DemoScriptRail read `useOrgKind()`; copyLint covers the sport script.
- [ ] Run vitest, lint, typecheck: pass. Commit.

### Task 3: Verify and ship

- [ ] `npm run verify:fast`, then the pgTAP suite on the local stack.
- [ ] Reset a sport demo org on the local stack and look at Today, the games board and a rundown.
- [ ] Open the PR (no changelog entry: demo mode is internal), turn on Auto-fix.
