# Run of show A1: built-in columns

Roadmap item A1 of `2026-12-16-run-of-show-phase-2-roadmap.md`. Spec section "Built-in columns"
(including the column order paragraph) of `docs/superpowers/specs/2026-12-16-run-of-show-phase-2-design.md`.
Approved mockup: cards 1, 2 and 3 of https://claude.ai/artifact/WdzQDtmeiHr3ABra9CgyhY (Stefan).
Builds on A0 (PR #431, branch `claude/project-thread-ix3wbp`). Ships dark behind `run_of_show`.
Test first in every task. A2 (per-link columns) and C1 (version history) read the shapes
below as they are: do not rename a key or change a shape without updating the spec.

## Contracts shared by the tasks

### Database (`run_of_show_sheets`)

- `builtin_columns jsonb not null default '{}'`: a map keyed `time`, `duration`, `title`,
  `artists` to `{ label?: string, width?: number, visible?: boolean }`. A missing key or field
  means the default (label from i18n, default width, visible). Validated by the new immutable
  `run_of_show_builtin_columns_valid(jsonb)`: an object; only the four keys; each value an
  object with only those three fields; `label` a string, 1 to 100 characters after trim;
  `width` a number between 80 and 480; `visible` a boolean. Constraint `run_of_show_sheets_builtin_shape`.
- `column_order jsonb not null default '[]'`: an array of column keys (built-in and department)
  in display order. Validated by `run_of_show_column_order_valid(jsonb)`: an array of distinct
  strings of 1 to 64 characters, at most 16 entries. Constraint `run_of_show_sheets_column_order_shape`.
  Missing keys fall back to the default order, unknown keys are ignored (see `resolveColumns`).
- `run_of_show_columns_valid` gains: no department key may be `time`, `duration`, `title` or
  `artists`. The migration first renames any such key already stored (sheets and their row
  cells, and `run_of_show_columns` settings) to a fresh `col_` key, so the redefined check
  never meets old data (expected to touch zero rows; it guards a hand-written settings value).
- New constraint `run_of_show_sheets_one_visible` via immutable
  `run_of_show_has_visible_column(p_columns jsonb, p_builtin jsonb)`: at least one visible
  column that is not Artists (time, duration, title or a department column). Artists never
  counts: it is never on share links. This one check covers every writer (RPCs, copy, settings,
  `set_run_of_show_columns`). It maps to the error `run_of_show_sheets_one_visible`.
- `live_notes_column` belongs to B1 (lane B): A1 never reads, writes or references it.

### RPCs (all `security invoker`, sheet locked `for no key update`, 42501 `run_of_show_forbidden`
when the lock finds no sheet, revoke from public/anon, grant to authenticated and service_role)

- New `update_run_of_show_builtin_column(p_sheet uuid, p_key text, p_patch jsonb) returns void`.
  `p_key` not one of the four: 22023 `run_of_show_unknown_column`. Patch filtered to
  `label`, `width`, `visible`; a field with JSON `null`, or a `label` that is empty after trim,
  is removed from the stored entry ("Reset to default name" sends `{ "label": null }`); a typed
  label is stored trimmed. An entry left empty is removed from the map. Shape and one-visible
  violations surface as the 23514 constraint errors above.
- `update_run_of_show_column` is not redefined: hiding the last visible department column
  while every built-in but Artists is hidden now fails on the one-visible constraint.
- `move_run_of_show_column(p_sheet, p_key, p_dir)` redefined: same signature. Builds the
  effective order (the SQL twin of `effectiveOrder` below) from `column_order` and the
  department keys, accepts a built-in or department key (else `run_of_show_unknown_column`),
  swaps with the nearest neighbour that is visible on the sheet (built-in `visible` default
  true; Artists counts like any column, editors always see it), no-op at either end, and
  writes the full effective order to `column_order`. `columns` array order is left alone.
- `remove_run_of_show_column` redefined: also removes `p_key` from `column_order` in the same
  update. Lock order unchanged (rows, then sheet).
- `copy_run_of_show` redefined from A0's `20261216170000_run_of_show_timed.sql`: the one
  source statement also reads `builtin_columns` and `column_order`, and step 6 writes them
  with `columns`. B1 also redefines this function for its own fields: whichever of A1 and B1
  merges second rebases its migration on the other and carries both lanes' fields. State it
  in the migration comment and the PR body.
- `ensure_run_of_show_sheet` redefined (from `20261216014500_run_of_show_settings.sql`): reads
  the settings value in either shape (below); inserts `builtin_columns` from `builtin` when it
  passes `run_of_show_builtin_columns_valid` and, together with the columns, the one-visible
  check; otherwise `{}`. `column_order` always starts `[]`.

### Setting `run_of_show_columns`

Legacy value: the array of department columns. New value written by Settings:
`{ "columns": [...], "builtin": { "title": { "label": "Cue", "visible": true }, ... } }`.
`validate_run_of_show_setting` accepts both: for the object, only those two keys, `columns`
as today (0 to 12, labels not blank), `builtin` passes `run_of_show_builtin_columns_valid`
(no `width` from settings: rejected there so the card stays name and shown/hidden only), and
the pair passes `run_of_show_has_visible_column`. The 12 limit counts department columns only.

### TypeScript

`src/types/index.ts`: `RunOfShowSheet` gains `builtin_columns?: unknown; column_order?: unknown`
(optional until types.ts is regenerated; always read through the normalizers below).

New `src/lib/runOfShow/columns.ts` (the one column model, used by every surface):

```ts
export const BUILTIN_COLUMN_KEYS = ['time', 'duration', 'title', 'artists'] as const;
export type BuiltinColumnKey = (typeof BUILTIN_COLUMN_KEYS)[number];
export interface BuiltinColumnSetting { label?: string; width?: number; visible?: boolean }
export type RunOfShowBuiltinColumns = Partial<Record<BuiltinColumnKey, BuiltinColumnSetting>>;
export const BUILTIN_DEFAULT_WIDTH: Record<BuiltinColumnKey, number> = { time: 80, duration: 96, title: 288, artists: 192 };
export type BuiltinLabels = Record<BuiltinColumnKey, string>;   // t('runOfShow:columns.*')
export type DisplayColumnKind = BuiltinColumnKey | 'cell';
export interface DisplayColumn {
  key: string;               // built-in key or department key
  kind: DisplayColumnKind;
  label: string;             // typed label, or the localized default
  defaultLabel: string | null; // built-ins only, for "Reset to default name"
  customLabel: boolean;
  width: number;             // px; clampColumnWidth applied
  visible: boolean;
}
export function normalizeBuiltinColumns(raw: unknown): RunOfShowBuiltinColumns; // bad entries dropped
export function isBuiltinKey(key: string): key is BuiltinColumnKey;
/** Every key in display order: stored keys first (unknown dropped, duplicates once); a missing
 *  built-in goes in front of the first placed key that follows it in the default order; missing
 *  department keys are appended in array order. Empty or bad input gives the default order. */
export function effectiveOrder(columnOrder: unknown, departmentKeys: string[]): string[];
/** All columns in order, hidden ones included (menus, settings). Artists is left out when
 *  !showArtists. */
export function allColumns(sheet: SheetColumns, labels: BuiltinLabels, showArtists: boolean): DisplayColumn[];
/** The visible ones: what every surface renders. */
export function resolveColumns(sheet: SheetColumns, labels: BuiltinLabels, showArtists: boolean): DisplayColumn[];
/** False for the last visible column that is not Artists (mirrors run_of_show_has_visible_column). */
export function canHide(all: DisplayColumn[], key: string): boolean;
/** The TS twin of move_run_of_show_column (pinned by the same cases); used to disable Move at the ends. */
export function moveKey(all: DisplayColumn[], key: string, dir: -1 | 1): string[];
type SheetColumns = Pick<RunOfShowSheet, 'columns' | 'builtin_columns' | 'column_order'>;
```

`useBuiltinColumnLabels()` (same file's sibling `src/hooks/useBuiltinColumnLabels.ts`) returns
`BuiltinLabels` from `runOfShow:columns.*`, so defaults follow language and vocabulary.
`visibleColumns` in `viewModel.ts` is deleted once no caller is left (task 4/5 remove them).

### Data and hooks (`src/data/runOfShow.ts`, `src/hooks/useRunOfShow.ts`)

```ts
// PendingRpc gains "update_run_of_show_builtin_column" (comment: the A1 migration file name).
export async function updateRunOfShowBuiltinColumn(client, args: {
  sheetId: string; key: BuiltinColumnKey; patch: { label?: string | null; width?: number; visible?: boolean };
}): Promise<void>;
export const useUpdateRunOfShowBuiltinColumn = () => useRunOfShowMutation(...); // same invalidation as column edits
```

`moveRunOfShowColumn` keeps its signature and now accepts built-in keys. `errors.ts` maps
`run_of_show_sheets_one_visible` to `errors.lastVisible` and `run_of_show_sheets_builtin_shape`
and `run_of_show_sheets_column_order_shape` to `errors.badColumns` (the i18n test covers the keys).

### Public snapshot (`run-of-show-view`)

Minimal change, `SNAPSHOT_VERSION` "2" to "3". `columns` keeps its name and becomes the
ordered visible display columns, built-ins included:
`{ key: string; kind: 'time' | 'duration' | 'title' | 'cell'; label: string | null; width: number }[]`.
`label` is null for a built-in with no typed name (the page shows its own localized default)
and always a string for `cell`. Artists never appears. Hidden built-ins and hidden department
columns are absent; `MAX_PUBLIC_COLUMNS` (12) still caps the `cell` entries. When Title is
hidden on the sheet, item rows are sent with `title: ""` (sections and notes keep theirs, they
are bands); durations are always sent because timing still uses them. The payload guard test
pins the new column keys. The Deno type and its hand mirror in `src/data/runOfShow.ts` change
together; the page treats a missing `kind` as `cell` so a cached v2 response still renders.

## Task 1: database and pgTAP (owner: `supabase/migrations/20261216200000_run_of_show_builtin_columns.sql`, `supabase/tests/run_of_show_builtin_columns.test.sql`)

Generate the file with `supabase migration new run_of_show_builtin_columns` (never edit old ones,
never apply by hand). Contents in order: data fix for reserved keys; the three validators and
`run_of_show_columns_valid` redefined; the two columns and three constraints; the RPC and
redefinitions listed above; `validate_run_of_show_setting` redefined for both setting shapes.

pgTAP first, named cases:
- `builtin_columns defaults to {} and column_order to []`.
- `builtin shape: unknown key, unknown field, blank label, width 79 and 481 are refused`.
- `department key "title" is refused by run_of_show_columns_valid` (and by `add` never produced).
- `update builtin: rename, reset with null label removes it, width saved, empty entry removed`.
- `update builtin: unknown key gives run_of_show_unknown_column`.
- `one visible: hiding title with every department column hidden fails; hiding artists never counts`.
- `move: built-in key moves past a department column; hidden neighbour skipped; no-op at the ends`.
- `move: column_order with an unknown key and a missing key still moves correctly`.
- `remove prunes the key from column_order`.
- `copy carries builtin_columns, column_order and timed`.
- `ensure: setting object with builtin seeds builtin_columns; legacy array still works; bad builtin gives {}`.
- `setting guard: object with width in builtin, unknown top key, all hidden pair are refused`.
- `viewer without the edit right and a producer of another org get 42501 on update and move`.
- `artist (booked) and anon cannot call update_run_of_show_builtin_column`.

## Task 2: edge view function (owner: `supabase/functions/run-of-show-view/*`)

Deno tests first in `snapshot.test.ts`: `built-ins in column_order order with null labels`,
`renamed built-in carries its label`, `hidden built-in and hidden cell absent`, `artists never
sent even when visible`, `title hidden blanks item titles but not section and note titles`,
`unknown and missing keys in column_order fall back to the default order`, `12 cell cap still
applies with built-ins present`, payload guard updated, `etag changes with SNAPSHOT_VERSION`.
Then `snapshot.ts` (`SnapshotInput.sheet` gains `builtin_columns` and `column_order`, both
`unknown`; a Deno copy of `effectiveOrder` lives here because the runtimes cannot share an
import: add a parity test in `src/lib/runOfShow/columns.test.ts` that runs both on the same
fixtures, like `expiryParity.test.ts`) and `index.ts` (select the two columns).

## Task 3: shared model, data layer, hooks (owner: `src/lib/runOfShow/columns.ts` + test, `src/hooks/useBuiltinColumnLabels.ts`, `src/data/runOfShow.ts` + test, `src/hooks/useRunOfShow.ts`, `src/lib/runOfShow/errors.ts`, `src/types/index.ts`)

Lands first among the frontend tasks; tasks 4 to 6 build on its exports. Vitest first:
`effectiveOrder: empty gives time, duration, title, artists, then departments`; `unknown key
ignored`; `duplicate key kept once`; `missing built-in goes before its default successor`;
`new department column appended at the end even when Notes sits left of Title`;
`resolveColumns: typed label wins, default otherwise; hidden dropped; artists dropped when
!showArtists; widths default and clamp`; `canHide false for the last non-artists column,
true for artists`; `moveKey matches the SQL cases`; `normalizeBuiltinColumns drops bad
entries`; data: `updateRunOfShowBuiltinColumn sends p_sheet, p_key, p_patch` (supabaseFake);
errors: `one-visible constraint maps to errors.lastVisible`.

## Task 4: editor grid (owner: `RunOfShowGrid.tsx`, `GridRow.tsx`, `ColumnMenu.tsx`, `ColumnResizeHandle.tsx`, `gridLayout.ts`, `gridKeyboard.ts` and their tests)

- Header and rows render one list, `resolveColumns(sheet, labels, showArtists)`, in order,
  each cell `style={{ width }}`. `GRID_WIDTH` keeps only `handle` and `menu`; the drag handle
  stays far left whatever the order. Section and note rows stay full-width bands (title text)
  even when Title is hidden; hiding Time or Length hides the display only.
- One dispatcher `patchColumn(col, patch)`: built-ins go to `useUpdateRunOfShowBuiltinColumn`,
  department columns to `useUpdateRunOfShowColumn`. The resize override is keyed by column key
  and works for built-ins (edge on every column).
- `ColumnMenu` gains `builtin` mode (card 1): Rename, Hide, "Reset to default name" with the
  default shown at the right (disabled while the name is the default), Move left, Move right,
  separator, lock footer "Built in. It can be hidden or moved but not removed." No Remove.
  Department mode unchanged. In both, Hide is disabled with the tooltip "At least one column
  has to stay visible." when `canHide` is false. Move left/right disabled at the display ends.
- `ColumnsMenu` (card 2): hidden list from `allColumns` (built-ins with a "built in" hint);
  Show dispatches by kind; the trigger reads "Columns" or "N hidden" when N > 0
  (`columns.hiddenCount`, plural forms). The 12 limit stays on department columns.
- Keyboard fix: `nav = resolved.filter(kind in duration|title|cell).map(key)`; a cell's
  `pos.col` is its index in `nav`; bands put their title at `nav.indexOf('title')`, or 0 when
  Title is hidden; `size.cols = nav.length` (not `2 + cols.length`).
- Tests first: `header follows column_order with a department column first`; `renamed
  built-in label in header and aria labels`; `built-in menu shows reset with default and lock
  footer, no Remove`; `Hide disabled with tooltip on the last visible column`; `hidden
  built-in listed under Hidden columns with built in hint; button says 2 hidden`; `resize
  title commits a builtin patch`; gridKeyboard: `Tab across a department column placed
  first`, `Tab skips hidden Length`, `ArrowDown into a band with Title hidden`; `drag handle
  still first with a department column first`.

## Task 5: read surfaces, PDF, CSV, share page (owner: `RunOfShowReadTable.tsx`, `RunOfShowTab.tsx`, `RunOfShowPage.tsx`, `RunOfShowSharePage.tsx`, `ExportRunOfShowMenu.tsx`, `src/lib/runOfShow/exportCsv.ts`, `src/lib/runOfShow/pdf/*`, `viewModel.ts`)

- `RunOfShowReadTable` takes `columns: DisplayColumn[]` (resolved) instead of department
  columns plus `showArtists`; it renders in order by kind; bands span `columns.length`.
  Compact (date tab) passes `columns.filter((c) => c.kind !== 'cell')`, keeping order and labels.
- `RunOfShowPage` (read mode) and `RunOfShowTab` resolve once with `useBuiltinColumnLabels`.
- Share page maps `snapshot.columns` to `DisplayColumn` (`label ?? labels[kind]`, missing
  `kind` = `cell`); the phone layout shows each column's label and value in order.
- CSV: Kind first, then the resolved columns in order with their labels; the A0 "Timed"
  column follows Length and is left out when Length is hidden. Artists only when resolved.
- PDF `layoutPdfColumns({ columns: DisplayColumn[] })`: order from the input; time and
  length keep their fixed point widths; title and artists weigh `220 * width / 288` and
  `150 * width / 192` so default widths give today's layout exactly; cells as today.
- Tests first: `read table follows order and renamed labels`, `title hidden keeps section
  bands`, `date tab compact keeps built-in order and labels`, `share page renders v3 columns
  with localized default labels`, `share page renders a v2 snapshot`, CSV `order and labels
  follow the sheet`, `Timed left out with Length hidden`, PDF `default widths unchanged`,
  `department column first`, `title hidden`.

## Task 6: settings (owner: `src/components/settings/runOfShow/StartingColumnsCard.tsx`, `RunOfShowSettingsRail.tsx`, `RunOfShowSettingsTab.test.tsx`, `src/lib/runOfShow/settings.ts` + test, `src/data/runOfShowSettings.ts` + test, `auditKeys.ts`, `settingsRunOfShow` locales)

- `normalizeStartingColumns(value)` returns `{ columns: RunOfShowColumn[] | null; builtin:
  RunOfShowBuiltinColumns }` for either stored shape; `RunOfShowSettings` gains `builtin`.
  Saving always writes the object shape. Rename `BUILT_IN_COLUMNS`/`builtInColumns` (the
  default department columns) to `DEFAULT_DEPARTMENT_COLUMNS`/`defaultDepartmentColumns` so
  "built in" means one thing in code.
- Card (card 3): a "Built in" group with a lock icon: per built-in a name input (placeholder
  is the default name) and a Shown/Hidden `SegmentedControl`; hint "Leave a built-in name
  empty to use the default". Then a "Department" group (today's list). The counter counts
  department columns only. Any old "always there" copy is replaced. Save is refused client
  side when nothing but Artists would be visible (same message as the grid).
- Tests first: `legacy array setting loads with empty builtin`; `object setting round trips`;
  `empty name saves no label`; `hidden built-in saved as visible false`; `counter ignores
  built-ins`; `save disabled when everything but Artists is hidden`; rail summary still counts.

## Parallel plan

Task 1 and task 3 start together (task 3's TS mirrors task 1's contracts). Task 2 starts with
task 1. Tasks 4, 5 and 6 start once task 3's exports are in, in parallel (disjoint files).
Copy keys: task 4 owns `runOfShow:columns.*` additions (`resetName`, `builtinLocked`,
`lastVisible`, `builtinHint`, `hiddenCount`) and `errors.lastVisible`; task 6 owns
`settingsRunOfShow:columns.*`. EN and DE together, Du, no dashes, vocabulary variables.
B1 conflicts with task 4 files and `gridKeyboard.ts`: if B1 merges first, rebase task 4 on it.

## Verification

```bash
npx vitest run src/lib/runOfShow src/components/runOfShow src/components/settings/runOfShow src/data/runOfShow.test.ts src/pages
npx tsc -p tsconfig.app.json --noEmit && npx tsc -p tsconfig.tools.json --noEmit
deno check --node-modules-dir=none supabase/functions/run-of-show-view/index.ts
deno test --allow-all supabase/functions/run-of-show-view/
npm run lint && npm run verify:fast
supabase test db   # local stack: run_of_show_builtin_columns + all run_of_show_* files
```

No capability, entitlement or Trust fact changes, so `sync:mirrors` is not needed.
Help: a new entry in `src/lib/help/items.ts` (EN and DE), "Can I rename, hide or move the
Time, Length, Title and {{artists}} columns?", and the settings entry gains one sentence about
built-in names. Page mini: the run of show mini's "type department notes into the columns" still
holds: no change. Public link item in the PR template: labels of renamed built-ins and the
order now reach share pages; hidden built-ins and item titles under a hidden Title do not.
PR body lists the decisions below for Stefan.

## Decisions made here that Stefan has not seen

1. Artists never counts toward "at least one column visible" (it is never on share links).
2. The starting-columns setting keeps its key and becomes `{ columns, builtin }`; old arrays still read.
3. Settings cannot set built-in widths (the card has no width control); sheets can.
4. CSV puts Kind first and drops the Timed column when Length is hidden.
5. With Title hidden, share links send item titles as empty text.
