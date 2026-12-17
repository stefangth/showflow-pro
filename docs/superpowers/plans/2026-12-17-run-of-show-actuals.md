# Run of show actual vs planned (B3) Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** After a show or a kept rehearsal, admins and the production team switch the run of show
page to "Actual vs plan": planned and actual start and length per row, the difference, a summary
(started, ended, length, longest overrun), which run it was and who called it, and an export (CSV
and PDF) with the actual times.

**Architecture:** No migration. Everything is read from B1's `run_of_show_live_log` (RLS: admin and
producer only) and `run_of_show_live` (latest run's planned start, session and caller), plus the
sheet rows and the date. One pure module (`src/lib/runOfShow/actuals.ts`) groups the log into
runs, classifies each run, and builds the rows and the summary; the view, the CSV builder and the
PDF document all render its output.

**Tech Stack:** React 18, TanStack Query v5, react-i18next, `@react-pdf/renderer` (lazy, as the
existing export), Vitest + Testing Library.

**Spec:** `docs/superpowers/specs/2026-12-16-run-of-show-phase-2-design.md`, sections "Actual vs
planned", "Live state" (the log), "Gating, help, docs", "B1 decisions" (1, 2, 5, 6, 11). Roadmap row
B3 in `docs/superpowers/plans/2026-12-16-run-of-show-phase-2-roadmap.md`. Approved mockup:
`.superpowers/sdd/2026-12-16-run-of-show-live/mockup/Actual.dc.html`. Style model:
`docs/superpowers/plans/2026-12-16-run-of-show-live.md`.

## Global Constraints

- Builds on `main` with B1 (PR 438) and time zones (PR 439). Independent of B2; if B2 merges first,
  rebase (`RunOfShowPage.tsx`, `RunOfShowHeader.tsx`, locales, `items.ts`, changelog).
- No migration. If a step seems to need one, stop and say so in the PR instead.
- Ships dark behind `run_of_show`. Actual times are for admins and the production team (with or
  without the edit right), exactly the log's RLS. Artists and link holders never see them: the
  toggle is not rendered for them and the hook never queries for them.
- B1 decision 5: a row's actual length is the sum of its log entries (`actualSeconds`). Times are
  recorded only on Next; later sheet edits never change actual values.
- All clocks in the date's zone (`zoneForDate(date, useWorkspaceZone())`, PR 439), with "your
  time" when the viewer's zone differs (B1/439 `live.venueTime` pattern) in the summary only.
- UI rules (`docs/ui-conventions.md`): `SegmentedControl` for the Plan / Actual vs plan switch,
  `Table` with `numeric` columns, every time and duration a `<Metric>`, tones from `TONES` (early
  `confirmed`, long up to 60 s `waiting`, long over 60 s `risk`, on time `neutral`), copy through
  `t()` in `runOfShow`, EN/DE parity, Du-form, no em or en dashes, vocabulary variables
  (`{{Show}} length`, not "Show length").
- No UI beyond the Actual artboard; uncovered states are listed under "Needs Stefan's approval".
- One PR; body lists every **(decision)**.

## Decisions made in this plan (flag in the PR)

1. **(decision)** No migration. A run is the set of log rows sharing a `run_id`. Only runs whose
   every entry is closed are listed; the run in progress (live or paused) and an abandoned run
   that B1 has not closed yet (decision 11) are left out until they close.
2. **(decision)** Run kind without a stored flag: a run whose first `started_at` falls on the show
   date in the date's zone is "Show", any other day "Rehearsal". This matches B1's rule that Go
   live on another day is a rehearsal. Rehearsals that did not keep times are deleted at End show
   (B1 decision 6), so every listed rehearsal is a kept one.
3. **(decision)** Planned start of a run: the latest run (its `run_id` equals
   `run_of_show_live.run_id`) uses the stored `planned_start_at`. An older Show run uses the session
   start on the show date (in the date's zone) nearest its first `started_at`; an older Rehearsal
   run uses its own first `started_at` (B1 decision 2: a rehearsal runs against its own start).
4. **(decision)** "Called by" shows only for the latest run (`run_of_show_live.caller_name`, the
   caller at the end, after any take over). Older runs show no caller: the log holds no user ids by
   design (privacy 3.8) and adding one would need a migration and a privacy change.
5. **(decision)** Planned length per row is the log's `planned_seconds` of its first play (the plan
   as it was called), not today's sheet value; a callable row never played uses today's length.
   Planned starts accumulate those lengths in position order from the run's planned start.
6. **(decision)** Row order: today's sheet rows in position order, sections as bands, notes and
   untimed items left out (as in the artboard). Log entries whose row was deleted
   (`row_id` null) follow at the end in `started_at` order under their title snapshot.
7. **(decision)** Difference = actual length minus planned length. Zero: "On time" (`neutral`);
   positive: "+m:ss", `waiting` up to 60 s, `risk` above (the artboard's legend); negative: "m:ss
   early", `confirmed`. Bars: width = |difference| / (1.5 × the largest |difference| of the run),
   early bars grow left of the centre line, late bars right, as in the artboard.
8. **(decision)** Summary tiles: Started (first `started_at` vs planned start), Ended (last
   `ended_at` vs planned end, B1 decision 1: planned start + the date's planned length, else + the
   timed total), `{{Show}} length` (ended minus started vs the planned length), Longest overrun
   (largest positive difference with its title). Started and Ended use `waiting` when more than 10
   seconds late (B1's `ON_TIME_SECONDS`), `confirmed` when more than 10 seconds early, `neutral`
   otherwise; length stays `neutral` as in the artboard.
9. **(decision)** The export from the actual view is the actual table as on screen, the same rule
   as today's export ("follows what is on screen"): CSV columns Kind, Title, Planned start, Actual
   start, Planned length, Actual length, Difference; the PDF prints the summary line and the same
   table on A4 landscape. File names get the suffix `-actual` before the extension. The plan export
   is unchanged.
10. **(decision)** The Plan / Actual vs plan switch shows only for admins and producers, only when
    at least one listed run exists, and never while the sheet is live or paused (the live bar owns
    the header then). Default is Plan; the choice is page state, not a URL parameter.
11. **(decision)** Help id `P4.19` (reserved by the B2 plan).
12. **(decision)** The Planned column shows HH:MM floored to the minute (the app's planned clock
    rule, `computeTimeline`); Started shows HH:MM:SS, since it is a recorded moment.

## Where spec and merged code differ

- The spec's "called by" for every run has no stored source: the log holds no user ids (B1, privacy
  3.8). Merged code wins; Decision 4 keeps the spec intent for the latest run.
- B1 decision 10 (Europe/Berlin) is superseded on `main` by PR 439: all clocks use the date's zone.

## Needs Stefan's approval (not on the Actual artboard)

- A. Run picker when a sheet has more than one listed run: [a `Select` left of the switch,
  newest first, labelled "Show, Fri 19 Dec, 19:31" or "Rehearsal, Thu 18 Dec, 14:02"; hidden with
  one run]. Task 4.
- B. A callable row that was never played in the run: [planned values, empty Started and Took,
  Difference "Not played" in `neutral`, no bar]. Task 3.
- C. A row played in the run but deleted from the sheet since: [listed at the end with its title
  as typed and the badge "Removed" in `neutral`]. Task 3.
- D. Longest overrun when no row ran long: [value "None", sub-line empty]. Task 3.
- E. An older run, which has no caller: [the header line ends after the venue, no "called by"]. Task 4.

## Review Focus

1. **Back pressed during the show.** A row played twice must show the sum of both plays as Took
   (B1 decision 5) and its first start as Started. `actuals.test.ts` in Task 1.
2. **Paused time.** A row paused for 2 minutes must not count those 2 minutes in Took
   (`paused_seconds` is subtracted). Task 1.
3. **Rows edited after the show.** Changing a played row's length on the sheet must not change its
   planned length, difference or the summary (Decision 5). Task 1.
4. **Show date crossing midnight in the venue zone.** A show starting 23:30 and ending 01:10 is
   one Show run, and the planned and actual clocks wrap past midnight. Task 1 with a non-Berlin
   zone (`America/New_York`).
5. **An artist opens the page after the show.** No toggle, no log query in the network layer, no
   actual time anywhere in the DOM. Task 4 page test.

---

### Task 1: Pure actuals model (`src/lib/runOfShow/actuals.ts`)

**Files:**
- Create: `src/lib/runOfShow/actuals.ts`, `actuals.test.ts`

**Interfaces:**
- Consumes: `actualSeconds`, `plannedEndMs`, `isCallable`, `LiveRow` from `live.ts`;
  `computeTimeline`, `formatDuration` from `timing.ts`; `dateKeyIn`, `clockIn` from
  `src/lib/timeZones.ts`.
- Produces:
  ```ts
  export type RunLogEntry = { runId: string; rowId: string | null; title: string;
    plannedSeconds: number; startedAt: string; endedAt: string | null; pausedSeconds: number };
  export type ActualRun = { runId: string; kind: 'show' | 'rehearsal'; startedAt: string;
    endedAt: string; entries: RunLogEntry[] };
  /** Closed runs only (Decision 1), newest first. */
  export function groupRuns(entries: RunLogEntry[], ctx: { showDate: string; zone: string }): ActualRun[];
  export function runPlannedStartMs(run: ActualRun, ctx: { latest: { runId: string | null;
    plannedStartAt: string | null }; showDate: string; zone: string;
    sessions: (string | null)[] }): number;
  export type DiffTone = 'confirmed' | 'waiting' | 'risk' | 'neutral';
  export type ActualRow =
    | { kind: 'section'; key: string; title: string }
    | { kind: 'item'; key: string; title: string; removed: boolean; played: boolean;
        plannedStartMs: number; actualStartMs: number | null; plannedSeconds: number;
        actualSeconds: number | null; diffSeconds: number | null; tone: DiffTone;
        earlyShare: number; lateShare: number };
  export type ActualSummary = { startedMs: number; plannedStartMs: number; startedTone: DiffTone;
    endedMs: number; plannedEndMs: number; endedTone: DiffTone; lengthSeconds: number;
    plannedLengthSeconds: number; longest: { title: string; seconds: number } | null };
  export function buildActuals(input: { run: ActualRun; sheetRows: LiveRow[];
    plannedStartMs: number; plannedMinutes: number | null }): { rows: ActualRow[]; summary: ActualSummary };
  export function diffTone(diffSeconds: number | null): DiffTone;
  export function formatDiff(diffSeconds: number): { sign: 'late' | 'early' | 'on'; text: string }; // "+0:40", "0:15", ""
  ```

- [ ] **Step 1: Failing tests** with the artboard's sample run (planned start 19:30:00, plannedMinutes
  135; Walk in music 15:00 played 19:31:05 to 19:46:45; Welcome 2:00 took 2:10; section ACT ONE;
  Opening number 8:30 took 8:15; The mirror scene 6:00 took 6:45; Aerial duet 4:30 took 4:20; Act
  one main block 45:00 took 46:40; section INTERVAL; Interval 20:00 took 19:10; Act two main block
  30:00 took 29:00; Finale and bows 4:20 took 4:07, ended 21:47:12):
  - `buildActuals` rows: Walk in music `diffSeconds` 40, tone `waiting`, `lateShare` ≈ 0.27; Act one
    main block 100, `risk`, `lateShare` ≈ 0.67; Opening number −15, `confirmed`, `earlyShare` = 0.1;
    sections come through as `section` rows in position order; planned starts render 19:30, 19:45,
    19:47, 19:55, 20:01, 20:06 for the first items (computed from planned lengths, Decision 5, and
    floored to the minute like every planned clock in the app via `computeTimeline`; the artboard's
    "19:56" and "20:02" are sample values that round).
  - summary: started 19:31:05 vs 19:30:00 `waiting`; ended 21:47:12 vs 21:45:00 `waiting`; length
    2:16:07 vs 2:15:00; longest `{ title: 'Act one main block', seconds: 100 }`; no positive
    difference gives `longest: null`.
  - `diffTone`: 0 `neutral`, 10 `waiting`, 60 `waiting`, 61 `risk`, −1 `confirmed`, null `neutral`.
  - `formatDiff`: 40 → `{ sign:'late', text:'0:40' }`, −15 → `{ sign:'early', text:'0:15' }`.
  - Back (Review Focus 1): two entries for Aerial duet (2:00 and 2:20) give `actualSeconds` 260 and
    `actualStartMs` of the first.
  - pause (Review Focus 2): an entry 6:00 long with `pausedSeconds` 120 gives 240.
  - edits (Review Focus 3): changing the sheet row's `durationSeconds` after the run leaves
    `plannedSeconds`, `diffSeconds` and the summary unchanged.
  - never played: `played: false`, `actualSeconds` null, `diffSeconds` null, both shares 0.
  - deleted row: an entry with `rowId` null comes last with `removed: true`.
  - `groupRuns`: a run with an open entry is omitted; newest first; a run starting on the show date
    in `America/New_York` at 23:30 local and ending 01:10 the next local day is one `show` run
    (Review Focus 4); the day before is `rehearsal`.
  - `runPlannedStartMs`: latest run uses `planned_start_at`; an older show run started 20:58 with
    sessions 15:00 and 21:00 picks 21:00 on the show date in the zone; an older rehearsal uses its
    first `startedAt`.
- [ ] **Step 2: Run** `npx vitest run src/lib/runOfShow/actuals.test.ts`. Expected: FAIL.
- [ ] **Step 3: Implement.** `nowMs` is never needed (closed runs only). Reuse `actualSeconds`
  with any `nowMs` (every entry is closed). Planned starts via `computeTimeline` on probe rows or a
  direct running sum; clocks are rendered by callers, not here.
- [ ] **Step 4: Run** it. Expected: PASS.
- [ ] **Step 5: Commit** `git commit -m "add the pure actual vs planned model"`

### Task 2: Data access and hook

**Files:**
- Modify: `src/data/runOfShowLive.ts`, `src/data/runOfShowLive.test.ts`
- Create: `src/hooks/useRunOfShowActuals.ts`, `useRunOfShowActuals.test.tsx`

**Interfaces:**
- Consumes: Task 1 types, B1 `fetchRunOfShowLiveState`.
- Produces:
  ```ts
  export const RUN_LOG_FETCH_LIMIT = 5000;
  export function fetchRunOfShowRunLog(client, sheetId: string): Promise<RunLogEntry[]>;
  export function useRunOfShowActuals(a: { sheetId: string | null; enabled: boolean;
    showDate: string; zone: string }): { runs: ActualRun[]; latest: RunOfShowLiveState | null;
    isLoading: boolean; isError: boolean };
  ```
  Query key `['run-of-show', 'live-log', sheetId, 'all']` (inside B1's `liveLogPrefix`, so B1's
  realtime invalidation refreshes it when a run ends).

- [ ] **Step 1: Failing tests:** `fetchRunOfShowRunLog` selects `run_id, row_id, title,
  planned_seconds, started_at, ended_at, paused_seconds` from `run_of_show_live_log` by `sheet_id`,
  ordered by `started_at`, limited to 5000, and maps to camelCase; an error is rethrown. The hook
  does not query at all when `enabled` is false (asserted on the fake client's call log), groups via
  `groupRuns`, and reads the latest state with B1's `fetchRunOfShowLiveState`.
- [ ] **Step 2: Run** `npx vitest run src/data/runOfShowLive.test.ts src/hooks/useRunOfShowActuals.test.tsx`. Expected: FAIL.
- [ ] **Step 3: Implement** with the existing `PendingLiveClient` cast (comment: delete at the next
  types regen).
- [ ] **Step 4: Run** it. Expected: PASS.
- [ ] **Step 5: Commit** `git commit -m "read every kept run of a run of show"`

### Task 3: Actual vs plan view

**Files:**
- Create: `src/components/runOfShow/actuals/ActualsSummary.tsx`, `ActualsTable.tsx`,
  `DiffBar.tsx`, and a test per component
- Modify: `src/i18n/locales/{en,de}/runOfShow.json` (`actuals.*`)

**Interfaces:**
- Consumes: Task 1 output; `venueClock` from B1's `useLiveClock.ts`; `formatDuration`.
- Produces:
  ```ts
  export function ActualsSummary(p: { summary: ActualSummary; venueZone: string; viewerZone: string }): JSX.Element;
  export function ActualsTable(p: { rows: ActualRow[]; venueZone: string }): JSX.Element;
  export function DiffBar(p: { earlyShare: number; lateShare: number; tone: DiffTone }): JSX.Element;
  ```

- [ ] **Step 1: Failing tests** (artboard values, zone Europe/Berlin):
  - summary: four cells "Started" `19:31:05` with "planned 19:30:00" in the `waiting` tone,
    "Ended" `21:47:12` / "planned 21:45:00", "{{Show}} length" resolved through the vocabulary to
    "Show length" `2:16:07` / "planned 2:15:00", "Longest overrun" `+1:40` in `risk` with "Act one
    main block"; every number inside a `Metric`; `longest: null` per approval item D.
  - table: eyebrow headers Title, Planned, Started, Length, Took, Difference; numeric columns
    flagged `numeric`; section rows render as full-width bands in `bg-accent-tint`; Walk in music
    shows `19:30`, `19:31:05`, `15:00`, `15:40`, "+0:40" in `waiting`; Opening number "0:15 early"
    in `confirmed`; Act one main block "+1:40" in `risk`; never-played and removed rows per approval
    items B and C.
  - `DiffBar`: a late bar with inline width `27%` on the right of a centre line, an early bar on
    the left; colours from `TONES[tone].dot`; `aria-hidden` (the number carries the meaning).
  - footnote "Times were recorded when the caller pressed Next." under the table.
- [ ] **Step 2: Run** `npx vitest run src/components/runOfShow/actuals`. Expected: FAIL.
- [ ] **Step 3: Implement** with `Card`, `Metric`, `Table` (34 px rows, 13 px cells, `numeric`),
  `Eyebrow`, `Badge`. Copy EN under `actuals.*`: `switchPlan` "Plan", `switchActual` "Actual vs
  plan", `started` "Started", `ended` "Ended", `length` "{{Show}} length", `longest` "Longest
  overrun", `planned` "planned {{time}}", `col.title` "Title", `col.planned` "Planned",
  `col.started` "Started", `col.length` "Length", `col.took` "Took", `col.diff` "Difference",
  `late` "+{{duration}}", `early` "{{duration}} early", `onTime` "On time", `footnote` "Times were
  recorded when the caller pressed Next.", `export` "Export with actual times", `calledBy` "called
  by {{name}}", plus items A to E. DE: "Plan", "Ist gegen Plan", "Begonnen", "Beendet",
  "Länge {{showGen}}" or the `_production`/`_staffing` sibling pattern if `vocabularyLint` asks,
  "Längste Überziehung", "geplant {{time}}", "Titel", "Geplant", "Begonnen", "Länge", "Gedauert",
  "Abweichung", "+{{duration}}", "{{duration}} früher", "Pünktlich", "Die Zeiten wurden erfasst, als
  die Ansage auf Weiter gedrückt hat.", "Mit Ist-Zeiten exportieren", "angesagt von {{name}}".
  Check every DE string against `copyLint` and `vocabularyLint`.
- [ ] **Step 4: Run** it plus `npx vitest run src/i18n`. Expected: PASS.
- [ ] **Step 5: Commit** `git commit -m "add the actual vs plan view"`

### Task 4: Page wiring

**Files:**
- Modify: `src/pages/RunOfShowPage.tsx`; create `src/pages/RunOfShowPage.actuals.test.tsx`
- Modify: `src/components/runOfShow/RunOfShowHeader.tsx` (+ test) only if the switch needs a slot
  (it has an `actions` slot today; prefer it)

**Interfaces:**
- Consumes: Tasks 2 and 3; `useRunOfShowAccess`, `useAuth().hasRole`, `zoneForDate`.

- [ ] **Step 1: Failing page tests** (fake hooks via `renderWithProviders`):
  - an admin, and a producer without the edit right, with one closed show run see the
    `SegmentedControl` "Plan" / "Actual vs plan"; choosing Actual vs plan shows the summary, the
    table, the export button and the header sub-line "Fri 19 Dec 2026 · Tempodrom, Halle 2 · called
    by Anna K." for the latest run; an older run per approval item E.
  - two runs: the run picker per approval item A, newest first, switching rebuilds the table.
  - no closed run: no switch. Live or paused: no switch, B1's live bar as today (Decision 10).
  - artist (Review Focus 5): no switch, `useRunOfShowActuals` called with `enabled: false`, and no
    text matching an actual clock or "Took" anywhere in the document.
- [ ] **Step 2: Run** `npx vitest run src/pages/RunOfShowPage.actuals.test.tsx`. Expected: FAIL.
- [ ] **Step 3: Implement.** `enabled` = entitlement on and `hasRole('admin') || hasRole('producer')`.
  The editor grid and its actions stay mounted under Plan only; Actual vs plan is read only.
- [ ] **Step 4: Run** it plus `npx vitest run src/pages/RunOfShowPage`. Expected: PASS.
- [ ] **Step 5: Commit** `git commit -m "switch the run of show page to actual vs plan"`

### Task 5: Export with actual times

**Files:**
- Create: `src/lib/runOfShow/exportActualsCsv.ts`, `exportActualsCsv.test.ts`
- Create: `src/lib/runOfShow/pdf/RunOfShowActualsPdfDocument.tsx`,
  `src/lib/runOfShow/pdf/renderRunOfShowActualsPdf.tsx`, `renderRunOfShowActualsPdf.test.tsx`
- Create: `src/components/runOfShow/actuals/ExportActualsMenu.tsx`, `ExportActualsMenu.test.tsx`
- Modify: `src/lib/runOfShow/exportCsv.ts` (`exportFileName` gains `variant?: 'actual'`) + test

**Interfaces:**
- Consumes: Task 1; `csvCell`, `csvDelimiterFor`, `downloadBlob`, `exportFileName`; the existing
  PDF palette (`HIRE_ORDER_THEME_DEFAULTS`) and `PDF_PAGE`.
- Produces:
  ```ts
  export type ActualsExportLabels = { kind: string; kinds: { item: string; section: string };
    title: string; plannedStart: string; actualStart: string; plannedLength: string;
    actualLength: string; difference: string; early: string; onTime: string; notPlayed: string; removed: string };
  export function buildActualsCsv(a: { rows: ActualRow[]; zone: string; labels: ActualsExportLabels;
    delimiter: CsvDelimiter }): string;
  export type RunOfShowActualsPdfInput = { eyebrow: string; showTitle: string; subtitle: string;
    summaryLine: string; exportedLine: string; rows: ActualRow[]; zone: string;
    labels: ActualsExportLabels; pageLabel: (page: number, total: number) => string };
  export function renderRunOfShowActualsPdf(input: RunOfShowActualsPdfInput): Promise<Blob>;
  export function ExportActualsMenu(p: { showTitle: string; dateIso: string; venue: string | null;
    run: ActualRun; rows: ActualRow[]; summary: ActualSummary; zone: string;
    calledBy: string | null }): JSX.Element;
  ```

- [ ] **Step 1: Failing tests:**
  - CSV: starts with the BOM; header `Kind,Title,Planned start,Actual start,Planned length,Actual
    length,Difference`; Walk in music line `Item,Walk in music,19:30,19:31:05,15:00,15:40,+0:40`;
    Opening number difference `0:15 early`; a section line has only kind and title; a title
    starting with `=` is defused (`'=`); German uses `;`; actual clocks follow the given zone.
  - file name: `exportFileName({ ..., variant: 'actual', ext: 'csv' })` ends `-actual.csv`; without
    `variant` unchanged (existing tests stay green).
  - PDF: rendering the artboard run resolves to a `Blob` of type `application/pdf` (same harness as
    `renderRunOfShowPdf.test.tsx`); the document text holds the summary line "Started 19:31:05 ·
    Ended 21:47:12 · 2:16:07 · planned 2:15:00".
  - menu: a secondary button "Export with actual times" opening PDF and CSV items; the PDF
    renderer is imported lazily on first use (spy on the dynamic import as the existing menu test
    does).
- [ ] **Step 2: Run** `npx vitest run src/lib/runOfShow/exportActualsCsv.test.ts src/lib/runOfShow/exportCsv.test.ts src/lib/runOfShow/pdf src/components/runOfShow/actuals/ExportActualsMenu.test.tsx`. Expected: FAIL.
- [ ] **Step 3: Implement.** Raw colours only inside the PDF renderer (lint-exempt path). Signed
  differences in the CSV and PDF use "+m:ss" and "m:ss early" (labels passed in), never a minus
  sign. DE: "Art", "Titel", "Geplanter Beginn", "Tatsächlicher Beginn", "Geplante Länge",
  "Tatsächliche Länge", "Abweichung", "früher", "Pünktlich", "Nicht gespielt", "Entfernt".
- [ ] **Step 4: Run** it. Expected: PASS.
- [ ] **Step 5: Commit** `git commit -m "export a run of show with actual times"`

### Task 6: Help, changelog, spec

**Files:**
- Modify: `src/lib/help/items.ts` (EN + DE), `public/changelog.md`, `public/changelog.json`
  (regenerated), `docs/superpowers/specs/2026-12-16-run-of-show-phase-2-design.md` ("B3
  decisions": Decisions 1 to 11 as built)

- [ ] **Step 1: Help.** `P4.19` (producer, surface "Run of show · Actual vs plan", updated
  `2026-12-17`): where the switch is and when it shows, what each column means, that times come
  from Next presses while live and never change later, Show vs Rehearsal runs, that rehearsals
  which did not keep times are not listed, that {{artists}} never see actual times, and the
  export. EN and DE, Du-form. Mini: "No mini change" (the page's steps are unchanged).
- [ ] **Step 2: Changelog.** Fold into the existing `## 2.0.0` block under `### New`, after the
  live calling bullets (no version bump):
  `- **Actual vs plan** — After the show, switch the running order to Actual vs plan to see when each row really started and how long it took next to the plan, how far each ran over or under, and the longest overrun. Kept rehearsals are there too. Export it as a PDF or CSV with the actual times.`
  Run `deno run --allow-read --allow-write scripts/changelog-to-json.ts`.
- [ ] **Step 3: Trust, privacy, system map.** No change: no new data is stored or shown to anyone
  who could not already read the live log; no trigger, cron or function. Say so in the PR.
- [ ] **Step 4: Run** `npx vitest run src/lib/help src/i18n`. Expected: PASS.
- [ ] **Step 5: Commit** `git commit -m "document actual vs plan"`

### Task 7: Verify and open the PR

- [ ] **Step 1:** `npm run verify:fast`. Expected: green.
- [ ] **Step 2:** pgTAP is unchanged (no migration); run the run of show files once anyway to
  confirm B1's log RLS cases (artist and anon read zero log rows) still pass.
- [ ] **Step 3:** Manual check with the local stack if available: go live, step through with a Back
  and a Pause, End show, switch to Actual vs plan, export both formats. Otherwise say so in the PR.
- [ ] **Step 4:** PR "Run of show: actual vs plan (B3)": Decisions 1 to 11, approval items A to E
  with Stefan's answers, "No migration", "No public link impact (links and the view function are
  untouched)", "No system map impact", "No mini change".
