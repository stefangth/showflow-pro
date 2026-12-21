# Lists that fit any width: Columns menu. Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Fix the Productions list collapsing at about 1,000 px. Give every list that has columns one shared Columns control. Columns step aside when there is no room, a chip in the header says how many are hidden, and the person's own choice always wins.

**Architecture:** A pure function `fitColumns` decides which columns show for a given width and the person's choices. A hook `useListColumns` measures the list's own width (ResizeObserver, so the sidebar counts) and stores the person's choices in `localStorage`, per list and per device. Two shared primitives, `ColumnsMenu` (toolbar button) and `HiddenColumnsChip` (header chip), open the same checkbox list. Each list declares its columns, their minimum widths and their step-aside order. When the shown columns still don't fit, the list scrolls sideways and its first column stays pinned.

**Tech Stack:** React 18, TypeScript, Tailwind (tokens only), shadcn Popover + Checkbox, react-i18next, Vitest + RTL.

**Spec:** the approved design canvas "Lists that fit any width: Columns menu", https://claude.ai/artifact/FCX6DET7efN5zYURL6BJ36 (four boards: wide window, narrow window with the "+2 columns" chip, "your choice wins", where it goes). Approved by the owner on 2026-12-21. Its rules are copied into Global Constraints below.

**Branch:** `claude/list-columns-menu`, cut from `origin/main` at 149c2180. Implement in its own worktree and its own PR, not on the click-to-edit branch.

## Global Constraints

- The first column never hides and has no checkbox. The menu shows it ticked and disabled, with "Always shown".
- A column the person ticks always shows, at any width. A column they untick stays hidden at every width.
- Columns the person has not touched step aside only to fit, in the order each list declares. Columns with no step-aside order never auto-hide.
- A column that folds (`foldInto`) is not lost when it steps aside: it renders as a grey second line inside the column it folds into.
- If the shown columns still don't fit, the list scrolls sideways and the first column is pinned left (sticky) with a right border while scrolled.
- The header chip shows only when at least one column is hidden to fit. Columns the person unticked do not count toward it.
- Choices are saved per list and per device in `localStorage` under `showflow.columns.<listKey>`. Saving never fails loudly: in private mode the choice lasts for the visit.
- Reset clears that list's saved choices.
- The super-admin column template (`useColumnTemplate`) still decides which columns exist. The menu lists only template-visible columns.
- Measure the list's own width, never the window (memory: viewport breakpoints lie inside the sidebar).
- Copy, exactly (EN / DE, Du form lowercase as elsewhere, no dashes), in `common`:
  - `columns.button`: "Columns" / "Spalten"
  - `columns.hiddenCount`: "{{count}} hidden" / "{{count}} ausgeblendet"
  - `columns.menuTitle`: "Show columns" / "Spalten anzeigen"
  - `columns.alwaysShown`: "Always shown" / "Immer sichtbar"
  - `columns.hiddenToFit`: "Hidden to fit" / "Ausgeblendet, damit es passt"
  - `columns.underFirst`: "Under the name" / "Unter dem Namen"
  - `columns.saved`: "Saved for you on this device" / "Für dich auf diesem Gerät gespeichert"
  - `columns.reset`: "Reset" / "Zurücksetzen"
  - `columns.chip_one` / `columns.chip_other`: "+{{count}} column" / "+{{count}} columns"; DE "+{{count}} Spalte" / "+{{count}} Spalten"
  - `columns.chipLabel_one` / `columns.chipLabel_other`: "{{count}} column hidden to fit: {{names}}. Choose columns" / "{{count}} columns hidden to fit: {{names}}. Choose columns"; DE "{{count}} Spalte ausgeblendet, damit es passt: {{names}}. Spalten wählen" / "{{count}} Spalten ausgeblendet, damit es passt: {{names}}. Spalten wählen"
  - `columns.scrollHint`: "Scroll sideways for more." / "Seitlich scrollen für mehr."
- UI rules from `docs/ui-conventions.md`: no raw values, 13 px control text (`text-control`), tones from `TONES`, `ghost` buttons only with `size="icon"`.

## Review Focus

1. **Person ticks a column on a narrow list.** It must show and the list must scroll with the first column pinned, not squeeze the name back to zero. Tests in Task 1 and Task 4.
2. **The template stops showing a column the person ticked earlier.** A stale saved id must be ignored, not crash or count in the chip. Test in Task 2.
3. **Corrupt or foreign `localStorage` value** (not JSON, wrong shape). Treat as no choices. Test in Task 2.
4. **Every column untouched and the list very narrow (300 px).** All auto-hide columns step aside, the rest stay and the list scrolls; nothing renders at negative width. Test in Task 1.
5. **Drag to reorder on Productions still works** with the pinned first column and the folded second line, and clicking the name still opens the edit dialog. Test in Task 4.

---

### Task 1: `fitColumns`, the pure layout rule

**Files:**
- Create: `src/lib/listColumns/fitColumns.ts`
- Test: `src/lib/listColumns/fitColumns.test.ts`

**Interfaces:**
- Produces:
  ```ts
  export interface ListColumn {
    id: string;
    label: string;
    minWidth: number;   // px the column needs, gap included
    autoHide?: number;  // step-aside order: 1 goes first. Omit = never auto-hides
    foldInto?: string;  // when hidden to fit, render as a second line in this column
  }
  export type ColumnChoices = Record<string, boolean>; // true = ticked on, false = ticked off
  export interface FitResult {
    shown: string[];        // in column order, first column always included
    hiddenToFit: string[];  // auto-hidden, folded ones included
    folded: string[];       // subset of hiddenToFit that has foldInto
    overflow: boolean;      // shown columns still wider than available
  }
  export function fitColumns(columns: ListColumn[], available: number, choices: ColumnChoices, fixedWidth: number): FitResult;
  ```
  `columns[0]` is the first column. `fixedWidth` is everything that is not a column (grip, action buttons, padding).

- [ ] **Step 1: Write the failing tests**, with this column set (the Productions numbers):
  `first {minWidth:180}`, `sub {minWidth:160, autoHide:2, foldInto:'first'}`, `cat {minWidth:140, autoHide:1}`, `slots {minWidth:90}`, `dates {minWidth:90}`, `status {minWidth:110}`, `fixedWidth 150` (all six = 920).
  - `fits everything at 1200`: all six shown, `hiddenToFit` `[]`, `overflow` false.
  - `drops category first at 900`: `cat` hidden, `hiddenToFit` `['cat']`, `folded` `[]`.
  - `then folds sub-program at 760`: shown `first, slots, dates, status`; `hiddenToFit` `['cat','sub']`; `folded` `['sub']`; `overflow` false.
  - `ticked column never auto-hides`: choices `{cat:true}` at 700 → `cat` shown, `sub` folded, `overflow` true (760 > 700).
  - `unticked column is not hidden to fit`: choices `{cat:false}` at 1200 → `cat` in neither `shown` nor `hiddenToFit`.
  - `very narrow 300`: shown `first, slots, dates, status`, `overflow` true.
  - `first column ignores a false choice`: choices `{first:false}` → `first` still shown.
  - `unknown ids are ignored`: choices `{gone:true}` gives the same result as `{}`.

- [ ] **Step 2: Run** `npx vitest run src/lib/listColumns/fitColumns.test.ts`. Expected: FAIL, module not found.

- [ ] **Step 3: Implement `fitColumns`.** Candidates = every column except those with `choices[id] === false` (never the first). While `fixedWidth + sum(minWidth of candidates) > available`, remove the candidate with the lowest `autoHide` that is not the first and not `choices[id] === true`; stop when none is left. `overflow` = the final sum still exceeds `available`.

- [ ] **Step 4: Run** the same command. Expected: PASS, 8 tests.

- [ ] **Step 5: Commit** `git add src/lib/listColumns && git commit -m "add the rule for which list columns fit"`

### Task 2: `useListColumns`, measuring and remembering

**Files:**
- Create: `src/hooks/useElementWidth.ts`, `src/hooks/useListColumns.ts`
- Test: `src/hooks/useListColumns.test.tsx`

**Interfaces:**
- Consumes: `fitColumns`, `ListColumn`, `ColumnChoices`, `FitResult` (Task 1).
- Produces:
  ```ts
  export function useElementWidth<T extends HTMLElement>(): [React.RefObject<T>, number]; // 0 until measured
  export function useListColumns(listKey: string, columns: ListColumn[], fixedWidth: number): {
    ref: React.RefObject<HTMLDivElement>;
    fit: FitResult;
    choices: ColumnChoices;
    setChoice: (id: string, on: boolean) => void;
    reset: () => void;
  };
  export const listColumnsStorageKey = (listKey: string) => `showflow.columns.${listKey}`;
  ```
  While the width is 0 (first paint, tests without layout), `fit` uses `Infinity` as the available width, so nothing is hidden.

- [ ] **Step 1: Write the failing tests** (mock `@/hooks/useElementWidth` to return a chosen width):
  - `reads saved choices`: stored `'{"cat":true}'` → `choices` `{cat:true}`.
  - `setChoice saves`: after `setChoice("cat", false)` the stored JSON is `{"cat":false}` and `fit.shown` lacks `cat`.
  - `reset clears`: the key is removed and `choices` is `{}`.
  - `corrupt storage is ignored`: stored `"not json"` → `choices` `{}`, no throw.
  - `stale ids are dropped`: stored `{"gone":true}` with no column `gone` → `choices` `{}`.
  - `width 0 hides nothing`: `fit.hiddenToFit` `[]`.
  - `storage that throws on write`: `setItem` throws → `setChoice` still updates `choices`.

- [ ] **Step 2: Run** `npx vitest run src/hooks/useListColumns.test.tsx`. Expected: FAIL.

- [ ] **Step 3: Implement both hooks.** `useElementWidth` keeps `contentRect.width` from a ResizeObserver on the ref (the test setup already stubs ResizeObserver). `useListColumns` follows the try/catch storage pattern in `src/hooks/useSidebarCollapsed.ts` and keeps only loaded ids that exist in `columns`.

- [ ] **Step 4: Run** the same command. Expected: PASS, 7 tests.

- [ ] **Step 5: Commit** `git commit -m "remember list column choices per device"`

### Task 3: `ColumnsMenu`, `HiddenColumnsChip` and the pinned table cell

**Files:**
- Create: `src/components/ui/columns-menu.tsx` (exports `ColumnsMenu`, `HiddenColumnsChip`)
- Modify: `src/components/ui/table.tsx` (add `pinned?: boolean` to `TableHead` and `TableCell`, next to the existing `numeric` prop)
- Modify: `src/i18n/locales/en/common.json`, `src/i18n/locales/de/common.json` (the `columns.*` keys above)
- Test: `src/components/ui/columns-menu.test.tsx`, `src/components/ui/table.test.tsx`

**Interfaces:**
- Consumes: `ListColumn`, `FitResult`, `ColumnChoices` (Task 1).
- Produces:
  ```ts
  interface ColumnsMenuProps {
    columns: ListColumn[]; fit: FitResult; choices: ColumnChoices;
    onChange: (id: string, on: boolean) => void; onReset: () => void;
  }
  export function ColumnsMenu(props: ColumnsMenuProps): JSX.Element;               // toolbar button
  export function HiddenColumnsChip(props: ColumnsMenuProps): JSX.Element | null;  // null when nothing is hidden to fit
  ```
  Both open a Popover with the same list: title "Show columns"; the first column ticked, disabled, with "Always shown"; one Checkbox row per other column, ticked when it is shown or folded; a tag "Hidden to fit" (neutral tone) or "Under the name" (waiting tone) on hidden-to-fit columns; footer "Saved for you on this device" and a "Reset" text button.
  The button reads "Columns" plus a `CountChip` "{{count}} hidden" when anything is hidden to fit. The chip is a pill button "+{{count}} columns" whose accessible name is `columns.chipLabel` (plural forms), names joined by ", ".
  A `pinned` cell gets `sticky left-0 z-10 bg-card`, plus a right border when an ancestor `group/list` has `data-overflow="true"`.

- [ ] **Step 1: Write the failing tests:**
  - `button shows the hidden count`: fit with `hiddenToFit:['cat','sub']` → button name contains "Columns" and "2 hidden".
  - `chip names what is hidden`: same fit → a button named "2 columns hidden to fit: Category, Sub-program. Choose columns", text "+2 columns".
  - `chip is absent when nothing is hidden`.
  - `menu labels`: "Always shown" by the first column, "Hidden to fit" by Category, "Under the name" by Sub-program.
  - `ticking calls onChange`: click the Category checkbox → `onChange("cat", true)`.
  - `reset calls onReset`.
  - `German`: under `de`, button "Spalten", chip "+2 Spalten".
  - `table.test.tsx`: a `pinned` `TableCell` has the `sticky` class; without `pinned` it does not.

- [ ] **Step 2: Run** `npx vitest run src/components/ui/columns-menu.test.tsx src/components/ui/table.test.tsx`. Expected: FAIL.

- [ ] **Step 3: Implement** with the existing `Popover`, `Checkbox`, `Button`, `CountChip`, `StatusPill` primitives.

- [ ] **Step 4: Run** both test files plus `npx vitest run src/i18n`. Expected: PASS (key parity and copy lint included).

- [ ] **Step 5: Commit** `git commit -m "add the shared columns menu and header chip"`

### Task 4: Productions list (fixes the 1,000 px bug)

**Files:**
- Modify: `src/pages/ProductionsPage.tsx`
- Test: `src/pages/ProductionsPage.test.tsx` (extend if present, else create)

**Interfaces:**
- Consumes: `useListColumns` (Task 2), `ColumnsMenu`, `HiddenColumnsChip` (Task 3).
- Columns come from the template's `visibleColumns`; the first one is the first column. `listKey` `"productions"`, `fixedWidth` 160 (grip 28 + actions 120 + padding):
  `shows.program` 180 · `shows.sub_program` 160, `autoHide: 2`, `foldInto: <first column id>` · `shows.category` 140, `autoHide: 1` · `_computed.slots` 90 · `_computed.date_count` 90 · `shows.status` 110 · any other column 120, no `autoHide`.

- [ ] **Step 1: Write the failing tests** (mock `useElementWidth` to 760):
  - `narrow list hides category and folds sub-program`: no "Category" header; a header button named like "2 columns hidden to fit"; each row shows its sub-program as a second line under the name.
  - `ticked category comes back and the list scrolls`: open Columns, tick Category → the "Category" header shows and the list wrapper has `data-overflow="true"`.
  - `wide list hides nothing` (width 1400): all six headers, no chip.
  - `name still opens the edit dialog` with the folded line present.
  - `drag handle still renders` on every row in the Active filter.

- [ ] **Step 2: Run** `npx vitest run src/pages/ProductionsPage`. Expected: the new tests FAIL.

- [ ] **Step 3: Change the page.** First column `flex-1 min-w-44`; other columns use the nearest token width to their minimum. Render header and rows from `fit.shown`; render folded values under the first column in `text-xs text-muted-foreground`; pin the grip and first cell when `fit.overflow`; wrap the card body in `overflow-x-auto` with `group/list` and `data-overflow`; put `ColumnsMenu` to the right of the status filter and `HiddenColumnsChip` in the header's action cell; show `columns.scrollHint` under the card when `fit.overflow`.

- [ ] **Step 4: Run** the page tests, then check in the browser at 1,024 px and 1,400 px with the sidebar open and collapsed. Expected: names readable at every width; the chip reads "+2 columns" at 1,024 px with the sidebar open.

- [ ] **Step 5: Commit** `git commit -m "keep the productions list readable at any width"`

### Task 5: Contracts list

**Files:**
- Modify: `src/components/hireOrders/OrdersTable.tsx`
- Test: `src/components/hireOrders/OrdersTable.test.tsx`

**Interfaces:**
- `listKey` `"contracts"`, `fixedWidth` 90 (selection checkbox + chevron). Columns: contract number 150 (first) · artist 200 · date 110 · fee 100 · status 110. None has `autoHide`, so nothing hides by itself; people hide columns by hand. The selection checkbox column is not in the menu.

- [ ] **Step 1: Write the failing tests:** unticking Fee removes the Fee header and fee cells; with width 400 the number cell is `pinned`; the header chip never shows.
- [ ] **Step 2: Run** `npx vitest run src/components/hireOrders/OrdersTable`. Expected: FAIL.
- [ ] **Step 3: Implement**: headers and cells from `fit.shown`; `ColumnsMenu` next to the search field; pin the checkbox and number cells when `fit.overflow`.
- [ ] **Step 4: Run** the test file. Expected: PASS.
- [ ] **Step 5: Commit** `git commit -m "let people choose the contract list columns"`

### Task 6: Dates, Agenda view

**Files:**
- Modify: `src/components/calendar/surface/AgendaLens.tsx`
- Modify: `src/i18n/locales/{en,de}/bookings.json` (header labels under `calendar.agenda.columns.*`: Date / Datum, {{Show}} / {{Show}}, Time / Uhrzeit, Fill / Besetzung, Status / Status)
- Test: `src/components/calendar/surface/AgendaLens.test.tsx`

**Interfaces:**
- `listKey` `"dates-agenda"`, `fixedWidth` 130 (the action button). Columns: date 84 (first, includes the weekday) · show and venue 220 · time 70, `autoHide: 2` · fill 150, `autoHide: 1` · status 100. The menu lists Time, Fill, Status. Venue stays under the show name. Leave the stacked layout below `md` as it is.

- [ ] **Step 1: Write the failing tests:** at width 560 the fill meter is not rendered and the chip reads "+1 column"; at 1,000 every column renders; unticking Status removes the status pill from every row.
- [ ] **Step 2: Run** `npx vitest run src/components/calendar/surface/AgendaLens`. Expected: FAIL.
- [ ] **Step 3: Implement.** The agenda has no header row today: add a slim one in `text-xs text-muted-foreground`, styled like the Productions header, with the chip at its right end.
- [ ] **Step 4: Run** the test file and `npx vitest run src/i18n`. Expected: PASS.
- [ ] **Step 5: Commit** `git commit -m "fit the agenda rows to the list width"`

### Task 7: My bookings (artists)

**Files:**
- Modify: `src/components/bookings/ArtistBookingsView.tsx`
- Test: `src/components/bookings/ArtistBookingsView.test.tsx`

**Interfaces:**
- Columns from `useColumnTemplate('bookings-artist')` as today. `listKey` `"bookings-artist"`, `fixedWidth` 32. Widths: `show_dates.date` 110 (first) · `shows.program` 180 · `show_dates.venue` 160, `autoHide: 1`, `foldInto: 'shows.program'` · `show_dates.session_1` 80, `autoHide: 2` · `_computed.my_status` 120 · others 120.

- [ ] **Step 1: Write the failing tests:** at width 520 the venue header is gone and each venue shows under its production name; ticking Venue brings the column back; the date cell is `pinned` when the table overflows.
- [ ] **Step 2: Run** `npx vitest run src/components/bookings/ArtistBookingsView`. Expected: FAIL.
- [ ] **Step 3: Implement**, with `ColumnsMenu` beside the existing `ViewToggle` (list view only).
- [ ] **Step 4: Run** the test file. Expected: PASS.
- [ ] **Step 5: Commit** `git commit -m "let artists choose their booking list columns"`

### Task 8: Safety net on admin tables, help item, full check

**Files:**
- Modify: `src/components/settings/skills/SkillsTab.tsx`, `src/components/platform/UsersTab.tsx`, `src/components/platform/OrganizationsTab.tsx` (first `TableHead` and `TableCell` get `pinned`; no menu)
- Modify: `src/lib/help/items.ts` (one producer item, EN + DE)

- [ ] **Step 1: Add `pinned`** to the first column of the three tables. The `ui/table` wrapper already scrolls sideways.
- [ ] **Step 2: Add the help item** after the last producer item: the next free `P4.n` id, `role: 'producer'`, `stage: 4`, `status: 'new'`, `surface: 'Lists · Columns'`, `updated: '2026-12-21'`.
  - q en: "Some columns disappeared from a list. How do I get them back?" / de: "In einer Liste fehlen Spalten. Wie hole ich sie zurück?"
  - a en: "When a list is too narrow, it hides less important columns so the names stay readable. A chip at the end of the header, like +2 columns, says how many are hidden. Click it, or the Columns button above the list, and tick the ones you want. Your choice is saved on this device and wins at every width. Reset brings back the automatic layout."
  - a de: "Wenn eine Liste zu schmal ist, blendet sie weniger wichtige Spalten aus, damit die Namen lesbar bleiben. Ein Chip am Ende der Kopfzeile, zum Beispiel +2 Spalten, zeigt, wie viele ausgeblendet sind. Klick darauf oder auf den Button Spalten über der Liste und hake an, was du sehen willst. Deine Wahl wird auf diesem Gerät gespeichert und gilt bei jeder Breite. Zurücksetzen stellt das automatische Layout wieder her."
- [ ] **Step 3: Run** `npx vitest run src/lib/help src/i18n`. Expected: PASS.
- [ ] **Step 4: Run** `npm run verify:fast`. Expected: lint, the three typechecks, build, unit tests with coverage and Deno all PASS.
- [ ] **Step 5: Browser check** at 1,024 px and 1,400 px, sidebar open and collapsed: Productions, Contracts, Dates Agenda, My bookings (view as artist), Settings Skills. Take screenshots for the PR.
- [ ] **Step 6: Commit** `git commit -m "pin the first column on admin tables and explain hidden columns in help"`

PR notes: "No mini." (no new page). Help center impact: item added in Task 8. No changelog entry in this PR; it goes in the next release.
