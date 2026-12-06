# Bring Your Season In Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Make "Bring your season in" (Google Sheet or Airtable) the first choice on the Get running board, with a real dry-run preview of everything that will be created, and nothing saved until the admin confirms.

**Architecture:** Both date importers get a dry-run mode that runs the exact resolution code of the commit path and returns a plan instead of writing. `import-sheet-dates` extracts its row resolution into a pure `planSheetImport` used by both modes, gains `dry_run`, `create_missing` and `skip_past`. `airtable-poll` extracts its per-record classification into a pure `classifyAirtableRecord` used by `syncOrg` and by a new `dry_run`. A new `SeasonImportCard` on the board reuses the existing v3 `ConnectStep` and `MapStep` bodies, then shows a new `SeasonPreview`. Auto-opening offers on import is gated server-side on "this org has already asked someone", so the import never contacts anyone.

**Tech Stack:** React 18, TypeScript, react-query, react-i18next, Supabase edge functions (Deno), Vitest, Deno test.

**Spec:** The approved mockup https://claude.ai/artifact/24SQUtmNGF1p67eqgEShxM (local copy in the session scratchpad) plus the owner's four decisions, recorded here:
1. Create missing shows and cities from the import (they show as "new" in the preview).
2. The import contacts nobody. No offers go out until the admin asks artists to play a date themselves.
3. An optional artist list (second sheet link) in the same flow, reusing the artist importer.
4. Skip dates in the past and say why.

## Global Constraints

- Follow `CLAUDE.md` and `docs/ui-conventions.md`: primitives from `src/components/ui` (`Eyebrow`, `Metric`, `Button`, `Card`, `Input`, `StatusPill`, `EmptyState`), no raw hex/px/rgba, 13px controls (`text-control`), counts are `<Metric>`.
- All new copy through `t()` in a new `seasonImport` namespace, EN and DE key-for-key; German in Du-form; no em/en dashes; no exclamation marks; no emoji.
- Domain nouns are vocabulary variables: `{{shows}}`, `{{showDates}}`, `{{artists}}`, `{{Shows}}` etc. Never a bare "show" or "artist" in copy (`vocabularyLint.test.ts`).
- Skip reasons travel from the server as codes plus params, never English strings, so the client localizes them.
- Existing callers of `import-sheet-dates` (`CitiesStep` "Import dates now") and `airtable-poll` (cron, Settings "Sync now") keep their current behavior when the new flags are absent. The one deliberate change for all callers is the first-ask gate on auto-open (Task 3).
- Do not edit `FinishSetupLink`, `HeroCard`, or any "Stuck" link (a sibling session owns that).
- No migration is needed. Do not touch `supabase/migrations/` or `types.ts`.
- Any automation change updates `docs/system-map.md` and `src/data/systemMap.ts` in the same PR.

## Review Focus

1. A sheet with dates as `13.01.2027` or `13/01/2027` (German style) must import, not be skipped as unreadable. Pinned in Task 1.
2. The same show and date twice in one sheet must be skipped once as a duplicate, not imported twice or fail the RPC batch. Pinned in Task 2.
3. Show names that differ only by case or spaces (`Nachtzirkus` vs ` nachtzirkus `) must become one new show, not two. Pinned in Task 2.
4. Confirming twice (double click, or retry after a network error) must not create duplicate shows or cities. Pinned in Task 4 (`create_missing` re-resolves against the catalog it just wrote; the button disables while pending in Task 7).
5. An Airtable org that confirms the preview must not have offers auto-opened by the next cron poll. Pinned in Task 3.

---

## File Structure

| File | Responsibility |
|---|---|
| `src/lib/sheetImport/mapRows.ts` (modify) | add `normalizeSheetDate`; `mapSheetRows` emits ISO dates |
| `supabase/functions/import-sheet-dates/plan.ts` (create) | pure `planSheetImport`: resolve rows against a catalog, produce plan + skips |
| `supabase/functions/import-sheet-dates/index.ts` (modify) | use `planSheetImport`; `dry_run`, `create_missing`, `skip_past`; first-ask gate |
| `supabase/functions/_shared/firstAsk.ts` (create) | `hasAskedAnyone(admin, orgId)` |
| `supabase/functions/airtable-poll/classify.ts` (create) | pure `classifyAirtableRecord` |
| `supabase/functions/airtable-poll/index.ts` (modify) | use `classifyAirtableRecord`; `dry_run`; first-ask gate |
| `src/lib/seasonImport/preview.ts` (create) | shared preview model types + `summarizePreview` |
| `src/data/seasonImport.ts` (create) | `previewSheetSeason`, `commitSheetSeason`, `previewAirtableSeason`, `previewArtistList` |
| `src/hooks/useSeasonImport.ts` (create) | visibility + dismissal + flow state for the card |
| `src/components/getRunning/seasonImport/SeasonImportCard.tsx` (create) | the card and its in-place flow |
| `src/components/getRunning/seasonImport/SeasonPreview.tsx` (create) | the preview screen |
| `src/components/getRunning/v3/GetRunningBoardV3.tsx` (modify) | mount the card above `QuickStartCard` |
| `src/i18n/locales/{en,de}/seasonImport.json`, `src/i18n/index.ts`, `src/i18n/react-i18next.d.ts`, `src/i18n/keyParity.test.ts` | new namespace |
| `src/lib/help/items.ts`, `docs/system-map.md`, `src/data/systemMap.ts` | help + system map |

---

### Task 1: Read common date formats in the sheet mapper

**Files:**
- Modify: `src/lib/sheetImport/mapRows.ts`
- Test: `src/lib/sheetImport/mapRows.test.ts`

**Interfaces:**
- Produces: `normalizeSheetDate(raw: string): string` returns `YYYY-MM-DD` for `YYYY-MM-DD`, `D.M.YYYY`, `DD.MM.YYYY`, `D/M/YYYY`, `DD/MM/YYYY` (day first, as German sheets write it), else returns the trimmed input unchanged (the server then skips it as `invalid_date`). `mapSheetRows` runs every `date` cell through it.

- [ ] **Step 1: Write failing tests**

```ts
describe("normalizeSheetDate", () => {
  it.each([
    ["2027-01-13", "2027-01-13"],
    ["13.01.2027", "2027-01-13"],
    ["3.1.2027", "2027-01-03"],
    ["13/01/2027", "2027-01-13"],
    [" 13.01.2027 ", "2027-01-13"],
  ])("reads %s", (raw, iso) => expect(normalizeSheetDate(raw)).toBe(iso));
  it("leaves what it cannot read untouched", () => {
    expect(normalizeSheetDate("next Friday")).toBe("next Friday");
    expect(normalizeSheetDate("")).toBe("");
  });
});
it("mapSheetRows emits ISO dates", () => {
  const parsed = { headers: ["P", "D"], rows: [{ P: "Nachtzirkus", D: "13.01.2027" }] };
  expect(mapSheetRows(parsed, { program: "P", date: "D" })[0].date).toBe("2027-01-13");
});
```

- [ ] **Step 2:** `npx vitest run src/lib/sheetImport/mapRows.test.ts` → FAIL (`normalizeSheetDate` not exported).
- [ ] **Step 3:** Implement with one regex per shape; zero-pad day and month. No calendar validation here (the server's `isValidIsoDate` rejects `31.02.2027` as `invalid_date`).
- [ ] **Step 4:** Re-run → PASS.
- [ ] **Step 5:** `git commit -m "read german-style dates in the sheet mapper"`

---

### Task 2: Pure sheet import plan

**Files:**
- Create: `supabase/functions/import-sheet-dates/plan.ts`
- Test: `supabase/functions/import-sheet-dates/plan.test.ts`

**Interfaces:**
- Produces:

```ts
export type SkipCode = "missing_date" | "invalid_date" | "past_date" | "duplicate_row" | "missing_show" | "unknown_show" | "unknown_city";
export interface Skip { rowIndex: number; code: SkipCode; value?: string; duplicateOf?: number }
export interface PlannedShow { key: string; program: string; subProgram: string | null; showId: string | null; dateCount: number }
export interface PlannedCity { key: string; name: string; cityId: string | null }
export interface PlannedRow { rowIndex: number; showKey: string; cityKey: string | null; date: string;
  session_1: string | null; session_2: string | null; session_3: string | null; venue: string | null; existing: boolean }
export interface SheetImportPlan { rowsRead: number; shows: PlannedShow[]; cities: PlannedCity[]; venues: string[];
  rows: PlannedRow[]; skips: Skip[]; newDates: number; updatedDates: number }
export interface SheetCatalog { showByKey: Map<string, string>; cityByKey: Map<string, string>; existingDateKeys: Set<string> }
export function planSheetImport(rows: SheetDateRaw[], catalog: SheetCatalog,
  opts: { createMissing: boolean; skipPast: boolean; today: string }): SheetImportPlan
```

  Keys use `buildProgramKey(program.toLowerCase(), subProgram.toLowerCase())` and `buildCityKey` exactly as `index.ts` does today. `existingDateKeys` holds `${showId}|${date}`. Move `SheetDateRaw` and `isValidIsoDate` from `index.ts` into this file and export them.

  Rules, in this order per row: blank date → `missing_date`; not `isValidIsoDate` → `invalid_date` (value = raw); `skipPast` and date < `today` → `past_date`; blank program → `missing_show`; same (showKey, date) already planned in this sheet → `duplicate_row` (duplicateOf = first rowIndex); unknown show key → `createMissing ? planned new show : unknown_show`; non-empty unknown city on a row that is not `existing` → `createMissing ? planned new city : unknown_city`. Display name of a new show or city is the first spelling seen (trimmed).

- [ ] **Step 1: Write failing tests** (Deno, import `planSheetImport` from `./plan.ts`):
  - `plans new shows, cities, venues and dates for an empty catalog` → for three rows (`Nachtzirkus`/Berlin/`Tempodrom`, `Nachtzirkus`/Hamburg, `Gala`/Berlin), `shows.length === 2` all `showId === null`, `shows[0].dateCount === 2`, `cities.length === 2`, `venues` equals `["Tempodrom"]`, `newDates === 3`, `skips` empty.
  - `case and spaces do not split one show` → rows `Nachtzirkus` and ` nachtzirkus ` give `shows.length === 1`, name `Nachtzirkus`.
  - `skips with codes` → assert `skips` equals `[{rowIndex:2,code:"missing_date"},{rowIndex:3,code:"invalid_date",value:"2027-02-31"},{rowIndex:4,code:"past_date",value:"2026-11-12"},{rowIndex:6,code:"duplicate_row",duplicateOf:5}]` with `today = "2026-12-06"`.
  - `without createMissing it holds unknown shows and cities like today` → codes `unknown_show`, `unknown_city`.
  - `an existing sheet date with an unknown city still updates` → `existing: true`, `cityKey` kept, no skip, `updatedDates === 1`.
  - `skipPast false keeps past dates` → no `past_date`.
- [ ] **Step 2:** `deno test --allow-all --node-modules-dir=none supabase/functions/import-sheet-dates/plan.test.ts` → FAIL (module missing).
- [ ] **Step 3:** Implement `planSheetImport` per the rules above.
- [ ] **Step 4:** Re-run → PASS.
- [ ] **Step 5:** `git commit -m "extract a pure plan for sheet date imports"`

---

### Task 3: The import contacts nobody until the org has asked someone

**Files:**
- Create: `supabase/functions/_shared/firstAsk.ts`, `supabase/functions/_shared/firstAsk.test.ts`
- Modify: `supabase/functions/import-sheet-dates/index.ts` (around `openOfferTierBatch(deps, newIds)`), `supabase/functions/airtable-poll/index.ts:584` (the auto-open `if`)
- Test: `supabase/functions/import-sheet-dates/index.di.test.ts`, `supabase/functions/airtable-poll/index.test.ts`

**Interfaces:**
- Produces: `hasAskedAnyone(admin: Deps["admin"], orgId: string): Promise<boolean>`: true when the org has at least one `bookings` row or one `booking_audit_log` row (the same signal as `anyAskSent` in `src/data/quickStart.ts:85`). A read error returns `true` (fail open to today's behavior, so a flaky read never silently stops a running org's auto-open).

Why: today both importers auto-open the first round of offers for new dates. `airtable-poll` also opens them for updated dates on every later poll, so a one-off "no offers" flag on the first sync would be undone five minutes later. Gating auto-open on "has this org ever asked anyone" makes the owner's decision durable, leaves every org that already books untouched, and matches Quick start, whose last step is that first ask.

- [ ] **Step 1: Write failing tests**
  - `firstAsk.test.ts`: no rows → `false`; one booking → `true`; one audit row → `true`; bookings read error → `true`.
  - `import-sheet-dates/index.di.test.ts`: `does not open offers for an org that has never asked` → `invokeFunction` never called with `open-offer-tier`, response `tiers_opened === 0`. Existing test that expects tiers to open: give its fake one `bookings` row.
  - `airtable-poll/index.test.ts`: same pair for `syncOrg` new dates and for updated-with-session dates.
- [ ] **Step 2:** `deno test --allow-all --node-modules-dir=none supabase/functions/` → the new tests FAIL.
- [ ] **Step 3:** Implement `hasAskedAnyone`; add `&& await hasAskedAnyone(admin, orgId)` as the LAST conjunct of both auto-open gates (after the cheap flags and `checkFeature`).
- [ ] **Step 4:** Re-run the whole `supabase/functions/` suite → PASS (edge functions have several test files each).
- [ ] **Step 5:** Update `docs/system-map.md` and `src/data/systemMap.ts` (import → auto-open edge now names the "org has asked before" guard). `npx vitest run src/data/systemMap` → PASS.
- [ ] **Step 6:** `git commit -m "hold import auto-open until the org has asked someone"`

---

### Task 4: `import-sheet-dates` dry run and create-missing

**Files:**
- Modify: `supabase/functions/import-sheet-dates/index.ts`
- Test: `supabase/functions/import-sheet-dates/index.di.test.ts`

**Interfaces:**
- Consumes: `planSheetImport`, `SheetImportPlan` (Task 2).
- Produces: request body `{ org_id, rows, dry_run?: boolean, create_missing?: boolean, skip_past?: boolean }`.
  - `dry_run: true` → `200 { plan: SheetImportPlan }` and NO writes at all (no shows, cities, show_dates, sync log, record log, no invokes). Same auth and `booking_flow` gate as the commit path.
  - commit with `create_missing: true` → insert the plan's new shows (`program`, `sub_program`, `status: "active"`, slots `null`, like `importShowsFromOptions`) and new cities (`name`), rebuild the catalog maps from the DB, re-run `planSheetImport` with `createMissing: false`, then the existing RPC + logging path. Response adds `created_shows`, `created_cities`, `skips`.
  - `today` is the Europe/Berlin calendar day of `deps.now()`.
  - Absent flags: behavior identical to today (held reasons in the record log keep their current English strings, built from the skip codes).

- [ ] **Step 1: Write failing tests**
  - `dry run writes nothing` → assert the fake recorded zero `insert`/`update`/`rpc("import_sheet_dates")` calls and zero invokes; body `plan.shows.length === 2`.
  - `create_missing creates shows and cities then imports` → inserts on `shows` and `cities`, then `rpc("import_sheet_dates")` with rows carrying the new ids; `created_shows === 2`.
  - `create_missing twice does not duplicate` → second call with the catalog now holding both shows inserts zero shows.
  - `no flags keeps today's holds` → `unknown_show` row produces a record-log reason `program 'X' not linked`.
- [ ] **Step 2:** Run the suite → FAIL.
- [ ] **Step 3:** Implement: replace the inline loop with `planSheetImport`; branch on the flags as above.
- [ ] **Step 4:** `deno test --allow-all --node-modules-dir=none supabase/functions/` and `deno check --node-modules-dir=none supabase/functions/import-sheet-dates/index.ts` → PASS.
- [ ] **Step 5:** `git commit -m "add dry run and create-missing to the sheet importer"`

---

### Task 5: `airtable-poll` dry run

**Files:**
- Create: `supabase/functions/airtable-poll/classify.ts`, `supabase/functions/airtable-poll/classify.test.ts`
- Modify: `supabase/functions/airtable-poll/index.ts` (`syncOrg` record loop, `handle` manual path)
- Test: `supabase/functions/airtable-poll/index.test.ts`

**Interfaces:**
- Produces:

```ts
export type ClassifiedRecord =
  | { kind: "skip"; code: "missing_date" }
  | { kind: "row"; date: string; programKey: string; program: string | null; subProgram: string;
      legacyKey: string | null; cityKey: string | null; cityName: string | null; venue: string | null;
      session_1: string | null; session_2: string | null; session_3: string | null; cancelled: boolean; cancellationReason: string | null };
export function classifyAirtableRecord(fields: Record<string, unknown>, fieldMap: FieldMap,
  linkMaps: { venue?: Map<string, string>; city?: Map<string, string> }): ClassifiedRecord
```

  Pure: field extraction only (date, program key, legacy key, city, sessions, venue, cancel status). `syncOrg` keeps its catalog lookup, legacy re-key, write-through, held and write logic, now fed from this result, so behavior is unchanged.

  `handle` manual path accepts `{ org_id, dry_run: true }`. It resolves settings like `syncOneOrg` (sync need not be enabled), pages the records with the same fetch loop (extract it as `fetchAllRecords(deps, baseId, tableName, viewName, apiKey)`), classifies each, and returns `200 { plan: SheetImportPlan-shaped object }` built by the same aggregation as Task 2 (shows by program key with `showId` from `airtable_program_key` or the legacy key, cities by `airtable_city_key`, venues, `past_date` skips with the Berlin `today`, `existing` from `airtable_record_id`). No writes, no log rows. Misconfiguration returns `400 { error: "not_configured" }` instead of writing an error log row.

  Rows that are kept are not dedup-skipped on Airtable (each record has its own id).

- [ ] **Step 1: Write failing tests**
  - `classify.test.ts`: missing date → skip `missing_date`; composite program key `Nachtzirkus|Abend`; linked city record id resolved through `linkMaps.city`; cancelled status → `cancelled: true`.
  - `index.test.ts`: `dry run returns a plan and writes nothing` → zero inserts/updates/rpc writes, `plan.shows` lists an unlinked program as `showId: null`; `dry run works with sync disabled`; existing tests unchanged and passing.
- [ ] **Step 2:** Run the suite → FAIL.
- [ ] **Step 3:** Implement `classifyAirtableRecord`, `fetchAllRecords`, the `dry_run` branch.
- [ ] **Step 4:** Whole `supabase/functions/` suite + `deno check` on `airtable-poll/index.ts` → PASS.
- [ ] **Step 5:** `git commit -m "add an airtable dry run that shares the sync classifier"`

---

### Task 6: Client data layer and preview model

**Files:**
- Create: `src/lib/seasonImport/preview.ts`, `src/lib/seasonImport/preview.test.ts`, `src/data/seasonImport.ts`, `src/data/seasonImport.test.ts`

**Interfaces:**
- Produces:
  - `preview.ts`: `SeasonPlan` (client twin of `SheetImportPlan`, same field names), `ArtistListPreview { newCount: number; alreadyHere: number; errors: number; rows: ImportRow[] }`, `summarizePreview(plan: SeasonPlan, artists: ArtistListPreview | null): { shows: {total; new}, dates: number, cities: {total; new}, venues: number, artists: {total; alreadyHere} | null, skips: Skip[] }`.
  - `seasonImport.ts`:
    - `previewSheetSeason(client, orgId, rows: SheetDateRaw[]): Promise<SeasonPlan>` → invokes `import-sheet-dates` with `{ dry_run: true, create_missing: true, skip_past: true }`.
    - `commitSheetSeason(client, orgId, rows): Promise<SheetImportResult & { created_shows: number; created_cities: number }>` → same body without `dry_run`.
    - `previewAirtableSeason(client, orgId): Promise<SeasonPlan>` → invokes `airtable-poll` with `{ org_id, dry_run: true }`.
    - `commitAirtableSeason(client, orgId, plan: SeasonPlan, existingShows, existingCities): Promise<void>` → `planProgramImport` + `importShowsFromOptions` and `planCityReconciliation` + `linkCityAirtableKey` + `importCitiesFromOptions` for the plan's new shows and cities (the exact calls `useAirtableConsole.importPrograms`/`importCities` make), then `upsertOrgSetting(airtable_sync_enabled, true)`, then `triggerAirtableSyncNow`.
    - `previewArtistList(client, orgId, url, existingEmails): Promise<ArtistListPreview>` → `fetchPublicSheetCsv` + `parseSheet` + `guessMapping` + `buildImportRows` (the artist dialog's own pipeline). Commit reuses `bulkImportArtists` with the `new` rows; no invites are sent.
- Test with `src/test/supabaseFake.ts` (never `vi.mock` the client).

- [ ] **Step 1: Write failing tests**
  - `summarizePreview` counts new vs existing shows and cities and hides the artist tile when `artists` is null.
  - `previewSheetSeason` sends `dry_run: true, create_missing: true, skip_past: true` and returns `data.plan`.
  - `commitAirtableSeason` creates only shows and cities with `showId`/`cityId` null, enables sync, then calls `airtable-poll` without `dry_run`.
  - `previewArtistList` marks a known email `skipped_existing`.
- [ ] **Step 2:** `npx vitest run src/lib/seasonImport src/data/seasonImport.test.ts` → FAIL.
- [ ] **Step 3:** Implement.
- [ ] **Step 4:** Re-run → PASS.
- [ ] **Step 5:** `git commit -m "add season import data layer and preview model"`

---

### Task 7: Card, preview screen, board placement, copy

**Files:**
- Create: `src/hooks/useSeasonImport.ts`, `src/components/getRunning/seasonImport/SeasonImportCard.tsx`, `src/components/getRunning/seasonImport/SeasonPreview.tsx` (+ `.test.tsx` for both components and the hook), `src/i18n/locales/en/seasonImport.json`, `src/i18n/locales/de/seasonImport.json`
- Modify: `src/i18n/index.ts`, `src/i18n/react-i18next.d.ts`, `src/i18n/keyParity.test.ts` (add `'seasonImport'`), `src/components/getRunning/v3/GetRunningBoardV3.tsx` (render `<SeasonImportCard />` directly above `{showQuickStart && <QuickStartCard />}` in the main return only; a complete board already has dates), `src/lib/help/items.ts`

**Interfaces:**
- Consumes: Task 6 functions; `ConnectStep`, `MapStep` (v3 step bodies, rendered outside `WizardShell` so their footer falls back inline); `useDatesSource(orgId).save`; `useSheetImport(orgId)` for the saved URL, map and parsed rows; `mapSheetRows`; `useRailDismissed("seasonImport", orgId)`.
- Produces: `useSeasonImport(): { visible: boolean; dismiss: () => void }`. Visible when ALL hold: viewer `useCan("manage_productions")`; `model.bookingOn`; org is not a sample (`isSampleOrg`) or demo (`isDemoOrg`) org; the org has no show_dates yet (`BookingSetupStatus.hasAnyDates === false`) OR the card is mid-flow in this mount; not dismissed.

Card flow (local state `stage: "choose" | "connect" | "map" | "preview" | "done"`, `via: "sheet" | "airtable"`):
- `choose`: the mockup's frame 1 card. "Use a sheet" → `save("sheet")` then `connect`; "Connect Airtable" → `save("airtable")` then `connect`. "No sheet? Set it up by hand" → `dismiss()`.
- `connect` → `<ConnectStep onDone={() => setStage("map")} />`; `map` → `<MapStep onDone={() => setStage("preview")} onGoToStep={() => setStage("connect")} />`. A Back link on each.
- `preview` → `<SeasonPreview via orgId onBack onDone={(summary) => …} />`. Sheet: optional artist-list link input with "Check" (calls `previewArtistList`). Primary "Create my season" disabled while a preview or commit is pending, and while the plan has zero dates. "Check again" re-runs the preview.
- `done` → the mockup's frame 4 summary with `<Metric>` counts; "See what was skipped" toggles the skip list. Invalidate `['shows']`, `['cities']`, `['show-dates']`, `['bookings']`, `['artists']`, `['get-running']`, `['quick-start']` prefixes (use the exact domain prefixes the existing hooks use; grep before writing).

Skip reason copy keys: `skip.missing_date`, `skip.invalid_date` (`{{value}}`), `skip.past_date` (`{{value}}`, formatted with `formatDateDMY`), `skip.duplicate_row` (`{{row}}`), `skip.missing_show`, `skip.unknown_show` (`{{value}}`), `skip.unknown_city` (`{{value}}`). EN copy is the mockup's wording with vocabulary variables; the "nobody contacted" note: EN `Nobody is contacted yet. {{Artists}} only hear from you when you ask them to play a {{showDate}}.`

- [ ] **Step 1: Write failing tests**
  - `useSeasonImport.test.ts`: hidden for a sample org, a demo org, without `manage_productions`, when booking is off, when dates exist, after dismiss; visible for an empty admin org.
  - `SeasonPreview.test.tsx`: renders `<Metric>` counts from a fixture plan, lists each skip with its localized reason, shows the "nobody contacted" note, hides the artists tile without an artist list, disables Confirm while pending, calls `commitSheetSeason` exactly once on a double click.
  - `SeasonImportCard.test.tsx`: "No sheet? Set it up by hand" dismisses; "Use a sheet" saves source `sheet` and shows the connect body.
  - `GetRunningBoardV3` existing tests still pass; add one asserting the card renders before `quick-start-card` in DOM order.
- [ ] **Step 2:** `npx vitest run src/hooks/useSeasonImport.test.ts src/components/getRunning` → FAIL.
- [ ] **Step 3:** Implement hook, components, EN + DE JSON, namespace registration, board mount.
- [ ] **Step 4:** Help: add one item to `src/lib/help/items.ts` (EN + DE, Du-form): "How do I bring my season in from a sheet or Airtable?" answering: first card on Get running, preview before saving, nobody is contacted.
- [ ] **Step 5:** `npx vitest run src/i18n src/lib/help src/components/getRunning src/hooks` → PASS (key parity, copy lint, vocabulary lint, help tests).
- [ ] **Step 6:** `git commit -m "put bring your season in first on the get running board"`

---

### Task 8: Verify and open the PR

- [ ] **Step 1:** `npm run verify:fast` → all green (lint at `--max-warnings 0`, three typechecks, build, unit + coverage, Deno).
- [ ] **Step 2:** Visual check with `npm run local:up` + preview: empty org shows the card first; a sheet with a past date, a duplicate and a German date gives the expected preview; confirming creates shows and dates and sends no offers (no rows in `show_date_offer_tiers`).
- [ ] **Step 3:** PR to `main` with the body written to a file (`gh pr create --body-file`). Body states: the four owner decisions, the first-ask gate as the one behavior change for existing import paths, "Help center: one new item", page mini unchanged (no new route). Do not merge.
