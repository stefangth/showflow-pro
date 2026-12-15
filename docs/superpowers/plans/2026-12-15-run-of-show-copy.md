# Run of show: start from an earlier date. Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** An editor can fill a date's run of show by copying the sheet of another date of the same show, with the latest earlier date at the same venue offered first.

**Architecture:** One SECURITY INVOKER RPC `copy_run_of_show` copies columns, rows, cells and artist links in a single statement and refuses to overwrite rows unless asked. The client lists copy sources with a plain RLS read, picks the suggestion with a pure function, and shows a start panel on an empty sheet plus a "Copy from another date" action with a replace confirmation on a filled one.

**Tech Stack:** Postgres (plpgsql, pgTAP), React 18, react-query v5, shadcn primitives, react-i18next, vitest, Playwright.

**Spec:** `docs/superpowers/specs/2026-12-15-run-of-show-design.md` (section "Copy from an earlier date", PR 4 of Phase 1).

## Global Constraints

- New migration only: `supabase/migrations/<timestamp>_run_of_show_copy.sql`. Never edit earlier migrations. Never apply to production by hand.
- Lock order for every writer: rows of the target sheet (ascending id), then links, then the target sheet. The source sheet is only read, never locked.
- Writes go through RLS (SECURITY INVOKER). Access is `can_edit_run_of_show(org)`; anything else raises `run_of_show_forbidden` with errcode `42501`.
- Limits stay table checks (300 rows, 12 columns): a source is already within them.
- Copy fills an empty sheet. A sheet with rows is replaced only with `p_replace = true`, which the UI sends only after a confirmation.
- Artist links are copied as they are. Artists not booked on the target date show the existing "No longer booked" chip; no new flagging code.
- Venue match: trim, lowercase, collapse runs of whitespace. "Earlier" means `date <` the target date. Sources must have at least one row.
- All copy through `t()` in the `runOfShow` namespace, EN and DE key for key, Du-form, no dashes, no exclamation marks, vocabulary variables (`{{Show}}`, `{{artists}}`), never a bare "show" or "artist".
- `docs/ui-conventions.md`: existing primitives (`Dialog`, `AlertDialog`, `Button`, `EmptyState`, `Metric`), no raw values, dates through `formatDateWithWeekday` or `formatDateDMY` from `src/lib/dates.ts`, counts as `<Metric>`.
- Error toasts go through `runOfShowErrorKey`; new DB messages get a key.
- Tests import the real module; data functions tested with `src/test/supabaseFake.ts`.

## Review Focus

1. A second editor adds a row to the target between "empty" check in the UI and the copy click: the RPC must refuse (`run_of_show_not_empty`), not silently replace.
2. A source from another org or another show (crafted request): refused with `run_of_show_copy_source_invalid`, nothing written.
3. Copying a date onto itself: refused, nothing written.
4. Venue spelled with different case or double spaces ("Tempodrom,  Halle 2" vs "tempodrom, halle 2"): still suggested. A null venue on either side: never suggested, but still in the picker.
5. Replace on a sheet whose rows have artist links: old rows and links gone, new ones in place, positions 0..n-1 with no gaps.

---

### Task 1: `copy_run_of_show` RPC and pgTAP

**Files:**
- Create: `supabase/migrations/<timestamp>_run_of_show_copy.sql` (timestamp after `20261215154053`)
- Create: `supabase/tests/run_of_show_copy.test.sql`

**Interfaces:**
- Produces: `public.copy_run_of_show(p_target_show_date uuid, p_source_sheet uuid, p_replace boolean default false) returns uuid` (the target sheet id). Granted to `authenticated, service_role`; revoked from `public, anon`.
- Error messages: `run_of_show_forbidden` (42501), `run_of_show_copy_source_invalid` (22023: source not visible, other org, other show, or the target date's own sheet), `run_of_show_not_empty` (22023: target has rows and `p_replace` is false).

Behaviour, in order:
1. Read the target date's org and show. Null, or `not can_edit_run_of_show(org)`: forbidden.
2. Read the source sheet joined to its show date (plain SELECT, so RLS applies). Missing, `org_id` differs, `show_id` differs, or `show_date_id = p_target_show_date`: source invalid.
3. Insert the target sheet if missing (`on conflict (show_date_id) do nothing`) with the source's columns.
4. Lock target rows (ascending id, `for no key update`), their links (ascending id, `for update of ra`), then the target sheet (`for no key update`; not found: forbidden).
5. If target rows exist: without `p_replace` raise not empty; with it, delete them (links cascade).
6. Update the target sheet: `columns = source columns`, `copied_from_sheet_id = p_source_sheet`.
7. In ONE statement (data-modifying CTEs, one snapshot): map each source row to `gen_random_uuid()`, insert rows with the same position, kind, title, duration_seconds, cells; insert links for the mapped rows.
8. Return the target sheet id.

- [ ] **Step 1: Write the failing pgTAP file.** Use the fixtures pattern of `supabase/tests/run_of_show_editor.test.sql` (org, admin, producer with and without the capability, booked artist, entitlement on). Cases:
  - admin copies into a date with no sheet: returns a sheet id; columns equal the source's; row count, positions, kinds, titles, durations and cells equal the source's; link count equals the source's; `copied_from_sheet_id` = source.
  - copies into an existing empty sheet (created by `ensure_run_of_show_sheet`): same sheet id is returned.
  - target with rows, `p_replace` false: `throws_ok(..., '22023', 'run_of_show_not_empty')`, row count unchanged.
  - target with rows and links, `p_replace` true: only the copied rows remain, positions are `0..n-1`, old links gone.
  - source of another show in the same org: source invalid. Source of another org: source invalid. Source = target date's own sheet: source invalid.
  - producer without the capability, booked artist, and an org with the entitlement off: `42501`.
  - the source sheet, rows and links are unchanged after a copy.
- [ ] **Step 2:** Run `supabase test db` (or `npm run verify:full` if the local stack is up). Expected: the new file fails (function missing).
- [ ] **Step 3:** Write the migration. Header comment explains the lock order and why the source is not locked (single statement snapshot).
- [ ] **Step 4:** Run the pgTAP suite. Expected: all pass, including the existing run of show files.
- [ ] **Step 5:** Commit `add copy_run_of_show rpc`.

If no container runtime is available, say so in the report and rely on CI pgTAP; do not skip writing the tests.

### Task 2: Copy sources, suggestion and data layer

**Files:**
- Create: `src/lib/runOfShow/copySource.ts`, `src/lib/runOfShow/copySource.test.ts`
- Modify: `src/data/runOfShow.ts`, `src/data/runOfShow.test.ts`
- Modify: `src/hooks/useRunOfShow.ts`
- Modify: `src/lib/runOfShow/errors.ts` (+ its test), `src/i18n/locales/{en,de}/runOfShow.json` (the two error keys only)

**Interfaces:**
- `export interface RunOfShowCopySource { sheetId: string; showDateId: string; date: string; venue: string | null; rowCount: number }`
- `export function normalizeVenue(venue: string | null): string | null` (trim, lowercase, collapse whitespace; empty becomes null)
- `export function suggestCopySource(sources: RunOfShowCopySource[], target: { showDateId: string; date: string; venue: string | null }): RunOfShowCopySource | null` (latest `date <` target date, matching normalized venue, `rowCount > 0`, not the target; null when none)
- `export function sortCopySources(sources, targetShowDateId): RunOfShowCopySource[]` (drops the target and zero-row sheets, newest date first)
- `fetchRunOfShowCopySources(client, { showId: string }): Promise<RunOfShowCopySource[]>`: select from `run_of_show_sheets` with `show_dates!inner(id, date, venue, show_id)` filtered on `show_dates.show_id`, and `run_of_show_rows(count)`. Cast once at the boundary with a local row interface.
- `copyRunOfShow(client, { showDateId: string; sourceSheetId: string; replace: boolean }): Promise<string>` through `callPendingRpc` (add `"copy_run_of_show"` to `PendingRpc`).
- `RunOfShowDate` gains `show_id: string` (add `show_id` to the select in `fetchRunOfShowDate`).
- Hooks: `useRunOfShowCopySources(showId: string | null | undefined, enabled: boolean)` with key `['run-of-show', 'copy-sources', showId]`; `useCopyRunOfShow()` via `useRunOfShowMutation`.
- Error keys: `errors.copyNotEmpty` for `run_of_show_not_empty` ("Someone added rows in the meantime. Open the sheet again to see them." / DE in Du-form), `errors.copySource` for `run_of_show_copy_source_invalid` ("That date can no longer be copied.").

- [ ] **Step 1:** Failing tests: `copySource.test.ts` covers the Review Focus venue cases (case, double spaces, surrounding spaces, null on either side), a later date never suggested, the latest of two earlier matches wins, zero-row sources skipped, the target excluded. Data tests: the copy RPC is called with `{ p_target_show_date, p_source_sheet, p_replace }`; the sources fetch filters on the show and maps `run_of_show_rows[0].count` to `rowCount` (missing count is 0); errors map to the two new keys.
- [ ] **Step 2:** Run `npx vitest run src/lib/runOfShow src/data/runOfShow.test.ts`. Expected: fail.
- [ ] **Step 3:** Implement.
- [ ] **Step 4:** Same command passes; `npx tsc -p tsconfig.app.json --noEmit` clean; `npx vitest run src/i18n` passes.
- [ ] **Step 5:** Commit `add run of show copy sources and data access`.

### Task 3: Start panel, picker and replace flow

**Files:**
- Create: `src/components/runOfShow/StartFromPanel.tsx`, `CopySourceDialog.tsx`, and tests beside them
- Modify: `src/pages/RunOfShowPage.tsx` (+ its test if one exists, else add `RunOfShowPage.test.tsx` for the new branches only)
- Modify: `src/i18n/locales/{en,de}/runOfShow.json` (`copy.*` keys)

**Interfaces:**
- Consumes Task 2: `useRunOfShowCopySources`, `useCopyRunOfShow`, `suggestCopySource`, `sortCopySources`, `RunOfShowDate.show_id`.
- `StartFromPanel({ suggestion, hasOtherSources, onCopy(sourceSheetId), onPick(), onStartBlank?, busy })`: shown to editors when there is no sheet or the sheet has no rows. Primary button when a suggestion exists: "Start from {{date}} at {{venue}}" with the row count as `<Metric>`. Secondary "Pick another date" when `hasOtherSources`. "Start blank" only when `onStartBlank` is given (no sheet yet). With no sources at all it reads like today's empty state.
- `CopySourceDialog({ open, onOpenChange, sources, onSelect(sourceSheetId) })`: list of sources (date, venue, row count), newest first.
- Page wiring:
  - No sheet or zero rows, editor: `StartFromPanel` (above the empty grid when a sheet exists). Copy calls `copyRunOfShow({ replace: false })`.
  - Sheet with rows, editor: an outline button "Copy from another date" beside the "artists can read" hint. It opens the dialog; choosing a source opens an `AlertDialog`: "Replace {{count}} rows with the plan from {{date}}?" with a destructive confirm, then `replace: true`.
  - `copied_from_sheet_id` set and found among the sources: a muted line "Copied from {{date}}".
  - Readers see none of this.
- Dates in labels via `formatDateDMY` (or `formatDateWithWeekday`); a null venue renders the `copy.noVenue` text.

- [ ] **Step 1:** Failing component tests: the panel shows the suggestion label with date and venue; "Pick another date" opens the dialog and selecting a row calls `onSelect` with that sheet id; "Start blank" absent when `onStartBlank` is not given; page with a filled sheet: confirm dialog appears before the copy mutation, cancel sends nothing, confirm sends `replace: true`; a reader sees no copy controls.
- [ ] **Step 2:** Run the new tests. Expected: fail.
- [ ] **Step 3:** Implement, EN and DE keys together.
- [ ] **Step 4:** `npx vitest run src/components/runOfShow src/pages src/i18n` and `npm run lint` pass.
- [ ] **Step 5:** Commit `add start from an earlier date to the run of show`.

### Task 4: End to end and docs

**Files:**
- Modify: `e2e/run-of-show.spec.ts`
- Modify: `CLAUDE.md` (runOfShow component list, data domain line, `copySource.ts` in lib line)

- [ ] **Step 1:** Add a test: with the admin client, create a second date of the fixture's show at the same venue a week after the fixture date, give the fixture date's sheet two rows (service role inserts are fine), open the second date's editor as admin, click the suggestion, and see both row titles. Teardown deletes both sheets' rows before the dates.
- [ ] **Step 2:** Run it locally if the stack is available, else rely on CI and say so.
- [ ] **Step 3:** Update `CLAUDE.md` lines.
- [ ] **Step 4:** Commit `cover run of show copy end to end`.
