# Run of show: page mini, help, Trust Center, changelog and docs (plan 8)

**Spec:** `docs/superpowers/specs/2026-12-15-run-of-show-design.md`, Phase 1 item 8.
**Stacked on:** PR #422 (demo seed), which stacks on #421 (export) and #420 (share links).
**Ships dark:** nothing here switches `run_of_show` on for any real organisation.

## Goal

Everything a person reads about the module is in place before the module is switched on:
the page explains itself, Help answers the questions each role will ask, the Trust Center
claims are current, the changelog announces it, and the version is bumped.

## Tasks

### Task 1: page mini and Help

1. **Page mini** on the full-page editor (`ROUTES.RUN_OF_SHOW`, `src/pages/RunOfShowPage.tsx`),
   following the New page checklist in `CLAUDE.md`:
   - `PageKey` `runOfShow`, `src/lib/minis/pages/runOfShow.ts`, registered in `src/lib/minis/index.ts`.
   - Variants: `admin` and `producer` (editors: build the order, times follow the lengths,
     start from an earlier date, share and export), `artist` (read the night's order, linked
     rows, read only), `super` reuses `admin`.
   - Illustration `src/components/minis/illustrations/RunOfShowMini.tsx`, token-only atoms,
     added to the `ART` barrel.
   - `<PageMini page="runOfShow" />` below `RunOfShowHeader`, above the grid. The mini follows
     the viewer's role, so a producer without the edit right sees the producer copy; the copy
     must not promise editing to them ("if you have the right").
2. **Help center** (`src/lib/help/items.ts`, EN and DE, Du-form, vocabulary variables,
   `updated: '2026-12-15'`, `status: 'new'`). Every answer opens by saying it applies only when
   run of show is turned on for the workspace, because Help items are not gated by entitlement
   (the hire orders precedent):
   - Admin: what run of show is and where it lives; who can edit (the "Edit run of show" right).
   - Producer: start a running order (blank or from an earlier date of the same show, the
     same-venue suggestion); how times are calculated (session start plus lengths, sections and
     notes carry no length, total against the planned length); share with crew who have no login
     (expiry, revoke, the up to 45 second lag, no artist names, everything typed is visible);
     export (PDF and CSV, editors only, hidden columns stay out).
   - Artist: where to read the running order of a booked date and what they see.
3. **Glossary**: a `runOfShow` entry in `src/lib/help/glossary.ts` (the term exists in
   `src/i18n/terms.ts`), if the glossary tests allow a term with no inline `<Term>` use.

Tests: `minis.test.ts`, `copyLint.test.ts`, `vocabularyLint.test.ts`, the help tests, and a
page test that the mini renders on `RunOfShowPage`.

### Task 2: changelog, version, Trust Center and docs

1. **Changelog** `public/changelog.md`: `## 1.22.0 — December 15, 2026`, a one-line theme,
   `### New` bullets for end users (the running order per date with calculated times, start
   from an earlier date, share link for crew, PDF and CSV export, demo workspaces include it).
   Say it is a module a workspace can have turned on. No super-admin or platform actions.
   Regenerate `public/changelog.json` with `deno run --allow-read --allow-write scripts/changelog-to-json.ts`.
2. **Version 1.22.0** in `package.json`, `package-lock.json` (root entries only) and
   `APP_META.VERSION` in `src/config/app.config.ts`.
3. **Trust Center**: check `src/lib/trust/facts.ts` covers the sheet, share links (a public
   link type), the throttle and retention, and that `public/trust.json` is in sync
   (`npm run sync:mirrors:check`). Only change what is out of date.
4. **Domain guide** `docs/app-logic.md`: a "Run of show" section (what it is, who can do what,
   timing, start from, share links, export, gating and frozen reads when the module is off).
5. **Before switching it on**: the section below, kept current.

## Before switching it on for a real organisation

The owner decides when, per organisation, in Platform → Organizations. Open items:

1. **Merge the stack in order:** #420 (share links, needs the EN and DE legal wording approved),
   #421 (export), #422 (demo seed), then this PR. Migrations apply on merge.
2. **Check the public view after deploy:** `run-of-show-view` logs header names once, to confirm
   which IP header the throttle sees in production. Open a link, then read the function log.
3. **Run the share link e2e test** against a local stack (`npm run verify:full`); it has not
   run locally yet.
4. **Trust Center wording while dark:** `public/trust.json` already lists the "Edit run of show"
   right and the run of show rows, each saying "only if your organisation turns on run of show".
   Owner call: keep, or hide until the first organisation has it.
5. **Demo org:** reset a demo org once after #422 merges so its sheets appear.
6. **Artists have no way in yet.** The route allows booked artists and RLS lets them read, but
   nothing in the artist's screens links to `/run-of-show/:showDateId`: the only link is the
   cockpit tab, which artists never see. Help item R3.7 and the artist mini therefore tell
   them to ask for the link. Owner call: add a "Run of show" link on the artist's booked date
   (availability or dashboard) before switching the module on, or launch as is.

Known follow-ups, not blocking:

- `sandbox-view` has no suspended-organisation check (`run-of-show-view` has one).
- `set_run_of_show_columns` is no longer used by the UI and could be revoked.
- Booking status is derived twice (date cockpit and `useMyBookingStatusOnDate`).
- `callPendingRpc` in `src/data/runOfShow.ts` goes away at the next types regeneration.
- Phase 2 (live show calling) and Phase 3 stay out of the MVP.
