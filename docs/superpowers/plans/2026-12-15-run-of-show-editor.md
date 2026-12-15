# Run of show editor and cockpit tab Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Ship spec Phase 1 PR 3: the full-page run of show editor (grid, rows, columns, artists) and the read-only "Run of show" tab in the date cockpit, dark behind the `run_of_show` entitlement.

**Architecture:** One small migration adds `ensure_run_of_show_sheet` and tidies two plan 1 carry-overs. Everything else is frontend: pure helpers in `src/lib/runOfShow/` (duration parsing, a view model, an error map), a `runOfShow` i18n namespace, a cockpit tab component, and an editor page at `/run-of-show/:showDateId` built from small grid components in `src/components/runOfShow/`. Writes go through the existing data layer (`src/data/runOfShow.ts`) and hooks (`src/hooks/useRunOfShow.ts`); realtime for the three run of show tables moves from the global subscription to a page-scoped, feature-gated hook.

**Tech Stack:** React 18, TypeScript, Tailwind + shadcn primitives in `src/components/ui`, react-query v5, framer-motion `Reorder` (as `ProductionsPage` uses), Supabase Postgres + pgTAP, vitest, Playwright.

**Spec:** `docs/superpowers/specs/2026-12-15-run-of-show-design.md` (sections Gating and access, Timing, Rows and artists, Screens). Plan 1: `docs/superpowers/plans/2026-12-15-run-of-show-foundation.md`.

## Global Constraints

- Read `CLAUDE.md` and `docs/ui-conventions.md` before any UI work. Use primitives from `src/components/ui` (`Metric`, `Eyebrow`, `EmptyState`, `StatusPill`, `SegmentedControl`, `Popover`, `Command`, `DropdownMenu`, `Table`, `Button`, `Input`). No raw values (hex, `rgba()`, `text-[13px]`, `rounded-[10px]`); `eslint/ui-conventions.js` runs at `--max-warnings 0`.
- Times and durations render in `<Metric>`; never `<Token>` or `font-mono`.
- All copy goes through `t()` in the new `runOfShow` namespace (EN and DE, key-for-key parity). German uses Du. No em or en dashes, no exclamation marks, no emoji. Domain nouns are vocabulary variables (`{{artist}}`, `{{Show}}`), never bare "artist"/"show". The module name comes from `TERMS.runOfShow` (EN "Run of show", DE "Ablaufplan").
- Editing is allowed for `admin`, or `producer` with `useCan('edit_run_of_show')`. Everyone else who can open the sheet (a producer without the right, a booked artist) gets the same screens read-only. RLS is the real gate; the UI only hides controls.
- An artist can open the tab or page only when booked on that date with status `soft_booked` or `confirmed`, and only when the `run_of_show` entitlement is on.
- Limits (enforced in the DB, mirrored in the UI so users see why): 300 rows per sheet, 12 columns, 200 characters per title, 2,000 per cell, 100 per column label, duration 0 to 86,400 seconds.
- Default columns, in this order: keys `audio`, `light`, `video`, `notes`; EN labels Audio, Light, Video, Notes; DE labels Ton, Licht, Video, Notizen; width 160; visible.
- Column width is clamped to 80..480 px in the UI before it is saved.
- Query keys stay under `['run-of-show', ...]`; mutations bust the whole `['run-of-show']` prefix. Artist picker data stays `['bookings', 'run-of-show-artists', id]`.
- Never hand-edit `supabase/migrations/*` that exist or `src/integrations/supabase/types.ts`. New migration only. Types are regenerated with `supabase gen types` (or the Supabase MCP `generate_typescript_types`, read-only) and mirrored with `npm run sync:mirrors`.
- Never commit `package.json`, `package-lock.json` or `deno.lock` changes produced locally.
- Tests import the real module; data tests use `src/test/supabaseFake.ts`, component tests use `src/test/renderWithProviders.tsx`. No `vi.mock('@/integrations/supabase/client')`, no `any`.
- No page mini, help center entries, changelog or version bump in this PR: spec PR 8 owns them. The PR description says "No mini: lands with PR 8 (module is dark)." and "No help center impact: help lands with PR 8 (module is dark)."

## Review Focus

1. A producer without the "Edit run of show" right, or a booked artist, opens the editor: every edit control is absent, nothing on screen invites an edit, and no mutation fires (tested in Task 6).
2. Two editors change different cells of the same row within a second: each keeps their own value after realtime refresh, because cells save through `set_run_of_show_cell` one key at a time and an input being edited is not overwritten by a refetch while it has focus (tested in Task 6).
3. Typing a duration like `90`, `1:30`, `1:02:03`, `abc`, `-5` or `25:00:00`: valid input becomes seconds, invalid input shows an inline error and saves nothing (tested in Task 2).
4. An artist linked on a row whose booking was cancelled still shows by name with the "No longer booked" chip, in the editor and in the cockpit tab (tested in Tasks 2 and 8).
5. A date with no session time shows relative times (0:00, 5:00, ...), and switching sessions on a date with two sessions shifts clock times without touching rows (tested in Tasks 2 and 5).

---

### Task 1: Database: ensure sheet RPC and plan 1 carry-overs

**Files:**
- Create: `supabase/migrations/<UTC timestamp>_run_of_show_editor.sql` (timestamp from `date -u +%Y%m%d%H%M%S` at write time; it must sort after `20261215150153`)
- Create: `supabase/tests/run_of_show_editor.test.sql`
- Modify: `src/integrations/supabase/types.ts` and its mirror (regenerated, never hand-edited), `supabase/functions/_shared/rows.ts` only if a widened args type is needed
- Modify: `src/data/runOfShow.ts`, `src/data/runOfShow.test.ts`, `src/hooks/useRunOfShow.ts`

**Interfaces:**
- Produces SQL: `public.ensure_run_of_show_sheet(p_show_date uuid, p_lang text default 'en') returns uuid`, `SECURITY INVOKER`, `grant execute ... to authenticated, service_role`, revoked from `public, anon`.
- Produces TS: `ensureRunOfShowSheet(client, args: { showDateId: string; lang: 'en' | 'de' }): Promise<string>` (returns the sheet id) and hook `useEnsureRunOfShowSheet()`. `createRunOfShowSheet` and `useCreateRunOfShowSheet` are deleted (no callers outside tests; grep to confirm).

- [ ] **Step 1: Write the failing pgTAP test** `run_of_show_editor.test.sql`, in the style of `supabase/tests/run_of_show_review_fixes.test.sql` (same fixtures helpers, same `plan(n)`):
  - admin calls `ensure_run_of_show_sheet(date)` twice: both return the same id, exactly one sheet exists.
  - `p_lang => 'de'` on a fresh date gives labels `Ton, Licht, Video, Notizen` with keys `audio, light, video, notes`; `'en'` and an unknown value give the English defaults.
  - a second call on an existing sheet never rewrites its columns (rename a column first, call again, label unchanged).
  - producer with the capability on succeeds; producer with it off, a booked artist, and a member of another org get `42501` and no sheet is created.
  - org with the `run_of_show` entitlement off: the same rules as the existing sheet INSERT policy apply (assert whatever that policy does today, so the RPC adds no new path).
  - `set_run_of_show_row_artists` behaves exactly as before for NULL input and NULL elements (regression for the coalesce clean-up).
- [ ] **Step 2: Run it to see it fail** the way plan 1 ran pgTAP (`supabase test db` against a local stack, or local Postgres 16 with all migrations applied). Expected: fails with "function ensure_run_of_show_sheet does not exist". If no local database can be started, say so in the report; CI's pgTAP job is then the gate.
- [ ] **Step 3: Write the migration.**
  - `ensure_run_of_show_sheet`: first `perform public.can_edit_run_of_show(org of the date)` style check (raise `run_of_show_forbidden`, errcode `42501`, when false; reuse the helper from `20261215150153_run_of_show_review_fixes.sql`), then `insert into run_of_show_sheets (org_id, show_date_id, columns) values (..., <localized default>) on conflict (show_date_id) do nothing`, then select and return the id. The localized default is built in SQL from `p_lang` (`'de'` gives the German labels, anything else English).
  - `create or replace` `set_run_of_show_row_artists` with the body from `20261215150153` except: after `p_artist_ids := array_remove(coalesce(p_artist_ids, '{}'::uuid[]), null);` the two later `coalesce(p_artist_ids, '{}'::uuid[])` become plain `p_artist_ids`.
  - `create or replace` `clear_run_of_show` with its current body unchanged plus a comment above step 2's lock explaining that it takes the sheet lock after the row locks to keep the documented lock order (rows, then links, then sheet).
  - Keep each function's existing grants and `search_path`.
- [ ] **Step 4: Run pgTAP again.** Expected: the new file and both existing run of show test files pass.
- [ ] **Step 5: Regenerate types.** `clear_run_of_show` and `set_run_of_show_row_duration` are live in production since PR 416 merged, so regenerate `types.ts` from production with the Supabase MCP `generate_typescript_types` (read-only) or `supabase gen types`, then `npm run sync:mirrors`. Remove those two from `callPendingRpc` and call `client.rpc` directly. `ensure_run_of_show_sheet` is not live until this PR merges: route it through `callPendingRpc` (rename the union to just `"ensure_run_of_show_sheet"`) with the same delete-at-next-regen comment.
- [ ] **Step 6: Write failing data tests** in `src/data/runOfShow.test.ts`: `ensureRunOfShowSheet` calls rpc `ensure_run_of_show_sheet` with `{ p_show_date, p_lang }` and returns the id; it throws the client error unchanged. Replace the `createRunOfShowSheet` tests.
- [ ] **Step 7: Implement** `ensureRunOfShowSheet` and `useEnsureRunOfShowSheet` (built on `useRunOfShowMutation`), delete `createRunOfShowSheet`. Run `npx vitest run src/data/runOfShow.test.ts src/hooks` and `npx tsc -p tsconfig.app.json --noEmit`. Expected: pass.
- [ ] **Step 8: Commit** `add ensure run of show sheet rpc`.

### Task 2: Pure helpers: duration input, view model, error map

**Files:**
- Create: `src/lib/runOfShow/durationInput.ts` + `.test.ts`
- Create: `src/lib/runOfShow/viewModel.ts` + `.test.ts`
- Create: `src/lib/runOfShow/errors.ts` + `.test.ts`

**Interfaces:**
- Consumes: `computeTimeline`, `totalSeconds`, `planDelta`, `formatDuration`, `anchorForSession` from `src/lib/runOfShow/timing.ts`; `RunOfShowRowWithArtists`, `RunOfShowColumn`, `BookedArtist` from `src/data/runOfShow.ts`.
- Produces:
  - `parseDurationInput(text: string): number | null`: whole minutes (`"90"` gives 5400), `m:ss` (`"1:30"` gives 90), `h:mm:ss` (`"1:02:03"` gives 3723). Trims whitespace. Seconds and the minutes part of `h:mm:ss` must be 0..59. Returns null for empty, negative, non-numeric, or a result above 86400.
  - `formatDurationInput(seconds: number): string`: the inverse used to prefill the input, equal to `formatDuration`.
  - `type RunOfShowViewRow = { id: string; kind: RunOfShowRowKind; title: string; durationSeconds: number | null; startClock: string | null; offsetSeconds: number; cells: Record<string, string>; artists: { artistId: string; name: string; stillBooked: boolean }[] }`
  - `buildRunOfShowView(input: { rows: RunOfShowRowWithArtists[]; artistNames: { artist_id: string; name: string }[]; bookedArtistIds: Set<string> | null; anchor: string | null; plannedMinutes: number | null }): { rows: RunOfShowViewRow[]; totalSeconds: number; delta: ReturnType<typeof planDelta> }`. `bookedArtistIds === null` means "unknown" (the viewer cannot read bookings, an artist): then every `stillBooked` is true. An artist id with no name falls back to an empty name and sorts last.
  - `visibleColumns(columns: RunOfShowColumn[]): RunOfShowColumn[]` and `clampColumnWidth(px: number): number` (80..480, rounded).
  - `runOfShowErrorKey(error: unknown): RunOfShowErrorKey` where `RunOfShowErrorKey` is a string union of `errors.*` keys in the `runOfShow` namespace.

- [ ] **Step 1: Write failing tests.**
  - durationInput: the six inputs from Review Focus 3 plus `"0"` (0), `" 5 "` (300), `"1:60"` (null), `"24:00:00"` (86400), `"24:00:01"` (null).
  - viewModel: three rows (item 300 s, section, item 120 s) with anchor `"19:30"` give start clocks `19:30, 19:35, 19:35` and total 420; with anchor null the clocks are null and offsets are `0, 300, 300`; a linked artist missing from `bookedArtistIds` has `stillBooked: false`; `bookedArtistIds: null` makes all true; cells with non-string values are dropped; `planDelta` is passed through for planned 10 min (`under`).
  - errors: each DB code maps to its own key: `run_of_show_row_limit` gives `errors.rowLimit`, `run_of_show_forbidden` and errcode `42501` give `errors.forbidden`, `run_of_show_bad_columns` gives `errors.badColumns`, `run_of_show_unknown_column` gives `errors.unknownColumn`, `run_of_show_duration_not_item` and `run_of_show_duration_required` give `errors.duration`, `run_of_show_reorder_mismatch` and `run_of_show_row_not_on_sheet` give `errors.stale`, `sample_read_only` gives `errors.sampleReadOnly`, a message naming constraint `run_of_show_rows_title_length` gives `errors.titleTooLong`, `run_of_show_rows_cells_size` gives `errors.cellsTooLarge`, `run_of_show_sheets_columns_limit` gives `errors.columnLimit`; anything else (including a non-Error) gives `errors.generic`. Match on `error.message` containing the code and on `error.code`.
- [ ] **Step 2: Run** `npx vitest run src/lib/runOfShow`. Expected: fails, modules missing.
- [ ] **Step 3: Implement** the three modules.
- [ ] **Step 4: Run** again. Expected: pass.
- [ ] **Step 5: Commit** `add run of show view helpers`.

### Task 3: i18n namespace, translated error toasts, route constant, scoped realtime

**Files:**
- Create: `src/i18n/locales/en/runOfShow.json`, `src/i18n/locales/de/runOfShow.json`
- Modify: `src/i18n/index.ts`, `src/i18n/react-i18next.d.ts` (register the namespace like `hireOrdersPages`)
- Modify: `src/hooks/useRunOfShow.ts` (+ create `src/hooks/useRunOfShow.test.tsx` if none exists)
- Create: `src/hooks/useRunOfShowRealtime.ts` + `.test.tsx`
- Modify: `src/features/auth/realtimeInvalidations.ts` (+ its test)
- Modify: `src/config/app.config.ts` (`ROUTES.RUN_OF_SHOW = '/run-of-show/:showDateId'`, `ROUTE_FEATURES['/run-of-show/:showDateId'] = 'run_of_show'`, plus `runOfShowPath(showDateId: string): string`)

**Interfaces:**
- Consumes: `runOfShowErrorKey` (Task 2).
- Produces: namespace `runOfShow` with at least these key groups, which later tasks extend (each later task adds its own keys to both files): `errors.*` (every key from Task 2), `tab.*`, `editor.*`, `grid.*`, `columns.*`, `artists.*`, `kinds.item|section|note`, `total.over|under|on|noPlan`. `useRunOfShowRealtime(sheetId: string | null, enabled: boolean): void`. `runOfShowPath(id)`.

- [ ] **Step 1: Write failing tests.**
  - `useRunOfShow.test.tsx`: a mutation whose data call rejects with `{ message: 'run_of_show_row_limit' }` calls `toast.error` with the translated `errors.rowLimit` text (EN), not the raw message. Spy on `sonner`'s `toast.error` (spying on a toast export is fine; the Supabase client is not mocked, use `supabaseFake`-backed data functions or a rejecting mutation fn).
  - `useRunOfShowRealtime.test.tsx`: with `enabled=false` no channel is opened; with `enabled=true` it subscribes to `run_of_show_rows` and `run_of_show_row_artists` filtered by `sheet_id=eq.<id>` (the artists table has no `sheet_id`: subscribe to it unfiltered and rely on RLS) plus `run_of_show_sheets` filtered by `id=eq.<id>`, invalidates `['run-of-show']` on an event, and removes its channels on unmount. Inject the client through a parameter defaulting to the singleton so the test passes a fake.
  - `realtimeInvalidations.test.ts`: the three run of show tables are no longer in `REALTIME_INVALIDATIONS`.
  - `keyParity.test.ts`, `copyLint.test.ts`, `vocabularyLint.test.ts` pick the new files up automatically; confirm they still run green.
- [ ] **Step 2: Run** the three test files. Expected: fail.
- [ ] **Step 3: Implement.** In `useRunOfShowMutation`, `onError` becomes `toast.error(i18n.t(\`runOfShow:${runOfShowErrorKey(e)}\`))` using the app's i18n instance. Realtime hook batches through `createInvalidationBatcher` like `AuthContext` does.
- [ ] **Step 4: Run** the tests plus `npx vitest run src/i18n src/features/auth`. Expected: pass.
- [ ] **Step 5: Commit** `add run of show namespace and scoped realtime`.

### Task 4: Cockpit "Run of show" tab (read view)

**Files:**
- Create: `src/components/runOfShow/RunOfShowTab.tsx` + `.test.tsx`
- Create: `src/components/runOfShow/RunOfShowReadTable.tsx` (shared with the editor's read-only mode and later the public page)
- Create: `src/components/runOfShow/TotalVsPlan.tsx`
- Create: `src/hooks/useRunOfShowAccess.ts` + `.test.tsx`
- Modify: `src/components/shows/date/CockpitHeader.tsx` (`CockpitTab` gains `'run-of-show'`)
- Modify: `src/components/shows/ShowDateDetailSheet.tsx` (tab def + body; delete guard)
- Modify: `src/data/runOfShow.ts` + hook: `fetchRunOfShowArtistNames(client, { sheetId }): Promise<{ artist_id: string; name: string }[]>` over the `run_of_show_artist_names` RPC, query key `['run-of-show', 'artist-names', sheetId]`.

**Interfaces:**
- Consumes: `useRunOfShow`, `useBookedArtistsForDate`, `buildRunOfShowView`, `formatDuration`, `anchorForSession`, `runOfShowPath`.
- Produces:
  - `useRunOfShowAccess(showDate: { id: string }, myBookingStatus: string | null): { canView: boolean; canEdit: boolean; pending: boolean }`. `canView` = feature on AND (admin OR producer OR status in `soft_booked`/`confirmed`). `canEdit` = feature on AND `useCan('edit_run_of_show')` AND (admin OR producer). Uses `useFeature('run_of_show')`.
  - `RunOfShowReadTable({ view, columns, showArtists })`: columns time, title, duration, artists (when `showArtists`), then visible department columns. Sections render as a full-width heading row, notes as a full-width muted line. Artist names render as chips; a not-still-booked one gets a `StatusPill` with the `warning` tone from `TONES` and text `artists.noLongerBooked`.
  - `TotalVsPlan({ totalSeconds, delta })`: "Total 1:05:00" and "5:00 over plan" / "under plan" / "on plan" / no plan text, all numbers in `<Metric>`.
  - `RunOfShowTab({ showDate, canEdit })`: loading skeleton, error `Alert`, empty state (`EmptyState`, text `tab.empty`, plus for editors an "Open editor" button), otherwise `TotalVsPlan` + `RunOfShowReadTable` (compact: time, title, duration, artists only) + "Open editor" (editors) or "Open full view" (readers) linking to `runOfShowPath(id)`. Session switch is not in the tab: it anchors on session 1 and says which session in a caption.

- [ ] **Step 1: Write failing tests.**
  - `useRunOfShowAccess`: feature off gives `canView=false` for every role; artist with `suggested` gives false, with `soft_booked` gives true and `canEdit=false`; producer without the right gives `canView=true, canEdit=false`; admin gives both true.
  - `RunOfShowTab`: renders rows with clock times from session 1; shows the empty state when the sheet is null; shows "No longer booked" for a cancelled linked artist; the button reads "Open editor" for an editor and "Open full view" for a reader and links to `/run-of-show/<id>`.
  - `ShowDateDetailSheet`: the tab is hidden when the entitlement is off and visible when on (extend the existing sheet test that covers the `order` tab gating, same fixtures).
  - Delete guard: when `useRunOfShowRowCount` is in error, hard delete stays blocked (the plan 1 carry-over: gate delete on `!isError`). Extend the existing delete-guard test in `ShowDateDetailSheet` tests.
- [ ] **Step 2: Run** these tests. Expected: fail.
- [ ] **Step 3: Implement.** Artist names: call `fetchRunOfShowArtistNames` once the sheet id is known. `bookedArtistIds`: from `useBookedArtistsForDate` for admin and producer; `null` for an artist. The tab passes the viewer's own booking status from the sheet's existing booking data (find the field the cockpit already uses for the artist's own status).
- [ ] **Step 4: Run** the tests, `npm run lint`, `npx tsc -p tsconfig.app.json --noEmit`. Expected: pass.
- [ ] **Step 5: Commit** `add run of show cockpit tab`.

### Task 5: Editor page shell

**Files:**
- Create: `src/pages/RunOfShowPage.tsx` + `src/pages/RunOfShowPage.test.tsx`
- Create: `src/components/runOfShow/RunOfShowHeader.tsx`
- Modify: `src/App.tsx` (route, `ProtectedRoute requiredRoles={['admin','producer','artist']}`, inside `AppLayout`)
- Modify: `src/data/runOfShow.ts` + hook if the page needs the date with show title and venue and no existing hook returns them (check `useShowDates` first; reuse if one does).

**Interfaces:**
- Consumes: `useRunOfShowAccess`, `useRunOfShow`, `useEnsureRunOfShowSheet`, `useRunOfShowRealtime`, `TotalVsPlan`, `RunOfShowReadTable`, `buildRunOfShowView`.
- Produces: `RunOfShowPage` (default export). `RunOfShowHeader({ showTitle, dateIso, venue, sessions, session, onSessionChange, totalSeconds, delta })`. A `session` state (1, 2 or 3; default the first non-empty session, else 1) passed down to the grid as the anchor. The grid slot is filled by Task 6; until then, editors see the read table too.

- [ ] **Step 1: Write failing tests** (`RunOfShowPage.test.tsx`, render at `/run-of-show/:id` with providers):
  - header shows show title, formatted date (`formatDateWithWeekday`), venue; the session switch (`SegmentedControl`) appears only when the date has two or three sessions; switching from session 1 (`19:30`) to session 2 (`21:00`) shifts the first row's clock and leaves rows unchanged.
  - a date with no sessions shows relative times starting `0:00`.
  - no sheet + editor: `EmptyState` with "Start blank", which calls `ensure_run_of_show_sheet` with the app language; "Start from an earlier date" is not rendered (PR 4).
  - no sheet + reader: empty state with `editor.notReady` and no button.
  - reader: the hint line `editor.readOnly` shows; editor: the hint line `editor.artistsCanRead` ("Booked {{artists}} can read this sheet") shows.
  - `canView=false` (for example a `suggested` artist): renders the same not-found empty state used for a missing date, never the sheet.
  - realtime hook is called with `enabled = canView`.
- [ ] **Step 2: Run.** Expected: fail.
- [ ] **Step 3: Implement** with `PageHeader` and a back link to the bookings page (`ROUTES.BOOKINGS`). The page body scrolls horizontally inside its own container so the app shell does not.
- [ ] **Step 4: Run** tests, lint, typecheck. Expected: pass.
- [ ] **Step 5: Commit** `add run of show editor page shell`.

### Task 6: Grid: rows, inline editing, keyboard, reorder

**Files:**
- Create: `src/components/runOfShow/RunOfShowGrid.tsx` + `.test.tsx`
- Create: `src/components/runOfShow/GridRow.tsx`, `src/components/runOfShow/EditableCell.tsx` + `.test.tsx`, `src/components/runOfShow/RowMenu.tsx`
- Create: `src/components/runOfShow/gridKeyboard.ts` + `.test.ts`
- Modify: `src/pages/RunOfShowPage.tsx` (editors get the grid)

**Interfaces:**
- Consumes: `useInsertRunOfShowRow`, `useUpdateRunOfShowRow`, `useSetRunOfShowRowDuration`, `useSetRunOfShowRowKind`, `useSetRunOfShowCell`, `useDeleteRunOfShowRow`, `useReorderRunOfShowRows`, `parseDurationInput`, `formatDurationInput`, `visibleColumns`.
- Produces:
  - `EditableCell({ value, onCommit, maxLength, validate?, ariaLabel, multiline? })`: shows text; click or Enter starts editing; Enter (Shift+Enter in multiline) or blur commits only if the value changed; Escape cancels. While focused it ignores new `value` props (Review Focus 2) and adopts the latest prop when editing ends without a change. `validate` returning an error key shows it inline and blocks the commit.
  - `nextCell(pos: { row: number; col: number }, key: 'ArrowUp' | 'ArrowDown' | 'Tab' | 'ShiftTab', size: { rows: number; cols: number }): { row: number; col: number }` in `gridKeyboard.ts`. Arrow keys move rows within a column (clamped); Tab and Shift+Tab move across columns and wrap to the next or previous row; clamps at both ends.
  - `RunOfShowGrid({ sheet, view, columns, readOnly })`: columns drag handle, start time, duration, title, artists (slot filled by Task 8; render names read-only until then), visible department columns, row menu. Section rows: title spans, no duration. Note rows: title spans, muted.
  - `RowMenu`: add item below, add section below, add note below, change kind (item, section, note; switching to item asks for nothing and uses 300 s), move up, move down, delete (with `AlertDialog` confirm when the row has a title or any cell).
  - "Add row" button at the bottom appends an item of 300 s (`afterRowId` = last row id, or null). Disabled with a tooltip `grid.rowLimit` at 300 rows.

- [ ] **Step 1: Write failing tests.**
  - `gridKeyboard.test.ts`: the movement rules above, including wrap and clamp.
  - `EditableCell.test.tsx`: commit on Enter and blur, no commit when unchanged, Escape restores, a prop change during focus does not replace the typed text, `maxLength` enforced, validate blocks commit and shows the message.
  - `RunOfShowGrid.test.tsx`: editing a title calls `updateRunOfShowRow` with the title; duration `1:30` calls `set_run_of_show_row_duration` with 90; `abc` shows `grid.badDuration` and calls nothing; a cell edit calls `set_run_of_show_cell` with that one key; "Add row" calls `insert_run_of_show_row` with `p_after_row` = last id; move down calls `reorder_run_of_show_rows` with the swapped id list; delete with content asks first; `readOnly` renders no inputs, no row menu, no drag handle and no add button (Review Focus 1).
- [ ] **Step 2: Run.** Expected: fail.
- [ ] **Step 3: Implement.** Drag reorder uses framer-motion `Reorder.Group`/`Reorder.Item` with a `GripVertical` handle (`useDragControls`, as in `ProductionsPage`), persisting once on drag end with the full id order. Show times and durations with `<Metric size="body">`. Section and note rows use a single spanning cell.
- [ ] **Step 4: Run** tests, lint, typecheck. Expected: pass.
- [ ] **Step 5: Commit** `add run of show grid`.

### Task 7: Columns: rename, hide, reorder, add, remove, resize

**Files:**
- Create: `src/components/runOfShow/ColumnMenu.tsx` + `.test.tsx`
- Create: `src/components/runOfShow/ColumnResizeHandle.tsx` + `.test.tsx`
- Create: `src/lib/runOfShow/columns.ts` + `.test.ts`
- Modify: `src/components/runOfShow/RunOfShowGrid.tsx`

**Interfaces:**
- Consumes: `useUpdateRunOfShowColumn`, `useSetRunOfShowColumns`, `clampColumnWidth`.
- Produces in `columns.ts`:
  - `newColumnKey(existing: RunOfShowColumn[]): string`: `col_` plus 8 lowercase alphanumerics, unique against existing keys.
  - `addColumn(cols, label): RunOfShowColumn[]` (width 160, visible, appended; throws when 12 exist), `moveColumn(cols, key, dir: -1 | 1)`, `removeColumn(cols, key)`.
- Rename, hide/show and resize use `update_run_of_show_column` (one key, one field). Add, remove and move use the single-key RPCs `add_run_of_show_column`, `move_run_of_show_column` and `remove_run_of_show_column` (20261215154053_run_of_show_editor.sql), never a full list from client state: a stale list would drop another editor's new column and its text. (Final review fix: this replaced the original `set_run_of_show_columns` full-list plan.) Removing a column asks first and says its text is deleted from every row; hide keeps it.
- `ColumnResizeHandle({ width, onCommit })`: pointer drag on the header edge updates a local width live and calls `onCommit(clampColumnWidth(w))` once on pointer up; keyboard: focused handle with ArrowLeft/ArrowRight changes by 16 px and commits.

- [ ] **Step 1: Write failing tests** for the three `columns.ts` functions, the menu (rename commits `{label}`, hide commits `{visible:false}`, add at 12 columns is disabled with `columns.limit`, remove confirms first then sends the list without the column), and the handle (pointer down, move +40, up commits 200 from 160; a drag to 1000 commits 480; ArrowRight commits 176).
- [ ] **Step 2: Run.** Expected: fail.
- [ ] **Step 3: Implement.** Hidden columns are listed in the menu under "Hidden columns" so they can be shown again. Column labels are user data, shown as typed.
- [ ] **Step 4: Run** tests, lint, typecheck. Expected: pass.
- [ ] **Step 5: Commit** `add run of show column controls`.

### Task 8: Row artists picker

**Files:**
- Create: `src/components/runOfShow/RowArtistsCell.tsx` + `.test.tsx`
- Modify: `src/components/runOfShow/RunOfShowGrid.tsx`

**Interfaces:**
- Consumes: `useBookedArtistsForDate`, `useSetRowArtists`, the `artists` array on `RunOfShowViewRow`, `useFeature('booking_flow')`.
- Produces: `RowArtistsCell({ rowId, artists, booked, readOnly, bookingFlowOn })`. Chips for linked artists (`noLongerBooked` pill when not still booked). Editors open a `Popover` with a `Command` list of booked artists, each toggling membership; each toggle saves the full new id list through `set_run_of_show_row_artists`. Linked artists that are no longer booked stay listed (checked) so they can be removed. With `booking_flow` off, or no booked artists, the popover shows `artists.noneBooked` ("No {{artists}} booked on this date yet").

- [ ] **Step 1: Write failing tests:** toggling an unlinked booked artist sends the old ids plus it; untoggling sends the list without it; a no-longer-booked linked artist shows the chip and can be removed; `readOnly` shows chips only; booking flow off shows the hint.
- [ ] **Step 2: Run.** Expected: fail.
- [ ] **Step 3: Implement.**
- [ ] **Step 4: Run** tests, lint, typecheck. Expected: pass.
- [ ] **Step 5: Commit** `add run of show artist picker`.

### Task 9: Trust Center, privacy policy, docs and an end-to-end check

**Files:**
- Modify: `src/lib/trust/facts.ts` (new `VISIBILITY_MATRIX` row), `public/trust.json` (regenerated via `npm run sync:mirrors`), `FACTS_LAST_REVIEWED` stays `2026-12-15`
- Modify: whichever of `src/lib/trust/factsDensity.test.ts` / `publishedClaims.test.ts` / `factsCitations.test.ts` pin the row count or require citations
- Modify: `docs/legal/privacy-policy.en.md` and `.de.md` (section 3: a short "Run of show" category)
- Modify: `CLAUDE.md` (architecture tree: `components/runOfShow/`, `RunOfShowPage`, `useRunOfShowRealtime`, the `runOfShow` namespace; realtime note), `docs/adr/README.md` only if it states the run of show realtime is global
- Create: `e2e/run-of-show.spec.ts`

**Interfaces:**
- Consumes: everything above. E2E helpers from `e2e/helpers/` (enable the entitlement the way `e2e/hire-orders.spec.ts` enables `hire_orders`).

- [ ] **Step 1: Trust row.** Object "Run of show sheets". Admin: Full, "Create, edit and share every sheet in this organisation." Producer: Full, note 'Editing needs the "Edit run of show" right.' (the quoted label must match `CAPABILITY_DEFS`). Artist: scoped, "Dates you are booked on", note under 110 characters saying booked artists read the whole sheet, including other linked artists' names, and that public links never show names (wording is the implementer's; it must be provably true from the RLS in `20261215132624_run_of_show_schema.sql`). Add a code comment above the row citing the policy names. Update the tests that pin row counts. Run `npx vitest run src/lib/trust` and `npm run sync:mirrors:check`.
- [ ] **Step 2: Privacy policy.** Add `### 3.8 Run of show` after 3.7 in EN and DE: data from `run_of_show_sheets`, `run_of_show_rows`, `run_of_show_row_artists`: running orders per show date with free-text cells and which artists appear in a row; visible to the organisation's admins and production team and to artists booked on that date. Keep `facts.privacy.test.ts` green. Do not change retention or subprocessor tables.
- [ ] **Step 3: E2E** `e2e/run-of-show.spec.ts`: as the seeded admin, enable `run_of_show` for the seeded org, open a date's cockpit, open the Run of show tab, "Open editor", "Start blank", add two rows, set durations `5` and `10`, set a title, and assert the second row's start time is 5 minutes after the first; reload and assert persistence. Second test: as the seeded artist, with no booking on the date, `/run-of-show/<id>` shows the not-found state. Run with `npx playwright test --config=e2e/playwright.config.ts e2e/run-of-show.spec.ts --trace off` if a local stack can be started; otherwise state that CI's e2e job is the gate.
- [ ] **Step 4: Docs.** Update `CLAUDE.md` architecture lines. Run `npm run verify:fast` (or lint, the three typechecks, `npm run test:coverage`, `deno check` on touched edge files, `npm run build`). Expected: all pass.
- [ ] **Step 5: Commit** `document run of show editor and add e2e`.
