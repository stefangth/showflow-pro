# Click to edit: date eligibility, productions, hire orders Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Remove the date sheet's Setup tab (its controls move into a pop-out on the rail's "Who can be asked" chips), make a production's name open its edit dialog, and let a draft hire order's values be edited in place in the side panel and on the order page.

**Architecture:** Three independent slices on one branch. (1) A presentational `EligibilityEditor` body rendered inside a Radix `Popover` that `CockpitRail` wraps around its eligibility chips; `ShowDateDetailSheet` owns the open state and the existing mutations. (2) The first column cell of a Productions row becomes a button calling the existing `openEdit`. (3) A pure `applyInlineFieldEdit` builds the same `UpdateHireOrderDraftPatch` the edit page sends, a `useInlineOrderEdit` hook saves it through the existing `useUpdateHireOrderDraft`, and an `InlineEditField` row renders it in `OrderSlideOver` and `OrderFactsRail`.

**Tech Stack:** React 18, TypeScript, Tailwind + shadcn/ui (Radix Popover), react-i18next, React Query, Vitest + Testing Library.

**Spec:** Approved mockup canvas "Date sheet: where Setup should live" (https://claude.ai/artifact/8Pg3Mvu5BcXzT2gpVsCUSc): artboards "Option B: Edit from the side rail, no tab", "Productions list: name opens edit, pencil stays", "Hire order side panel: click a value to edit it there, Edit all stays". Approved by the owner in comment threads on 2026-12-20. This plan carries the decisions below.

**Decisions taken in this plan (beyond the mockup):**
1. **City stays in the pop-out**, as the first row. The mockup moved it out because the date editor also has a City field, but that field is disabled for Airtable-synced dates (`ShowDateFormDialog.tsx:377`), and Airtable only writes `city_id` when the city resolves (`airtable-poll/index.ts:480-493`). Removing it would leave synced dates with an unmapped city no way to set one. City also decides which casts come in automatically, so it belongs with who can be asked.
2. **Hire order artist name, venue and date always show the order's own value** (the one printed on the PDF), for every status. Today the panel prefers the linked artist name, venue and date over the order's snapshot (`OrderSlideOver.tsx:84-86`); an inline edit would look like it did not save, and a sent order hides that the artist's copy is out of date. Approved by the owner with the mismatch warning (artboard "Warning when the order and the date disagree").
4. **Mismatch warning, all statuses except void.** When the order's artist name, venue or date differs from the linked artist or show date (both non-empty, compared trimmed), the value gets an amber mark and a line saying what the date or profile says, and a summary line sits at the top of the panel and the order page. Draft and ready orders get a "Use <value>" link that writes the linked value back with source `showflow`; issued and countersigned orders get the void-and-recreate sentence and no link.
3. Inline edit covers the seven values the panel shows: `artist_name`, `recipient_email`, `venue`, `date`, `fee`, `duration_min`, `sessions`. Role, cast, city, currency and notes stay on the edit page.

## Global Constraints

- `docs/ui-conventions.md` wins: primitives from `src/components/ui` first, no raw hex, `rgba()`, `text-[13px]` or arbitrary radius outside `src/components/ui`; `npm run lint` runs at `--max-warnings 0`.
- 13px (`text-control`) for controls, uppercase labels via `<Eyebrow>`, numbers via `<Metric>`, order numbers via `<Token>`.
- Copy: no em or en dashes, no exclamation marks, no emoji, German in Du form, domain nouns as vocabulary variables (`{{cast}}`, `{{artists}}`, `{{showDate}}`, `{{hireOrder}}`). English and German keys must match (`keyParity.test.ts`, `copyLint.test.ts`, `vocabularyLint.test.ts`).
- Tests import the real module; data access through `src/test/supabaseFake.ts`, components through `renderWithProviders`.
- Commit messages imperative, lowercase, at most 72 characters, ending with `Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>`.
- Help center: add the item in Task 4 in the same branch. No page mini (no new route). No system map change (no automation touched).

## Review Focus

1. **"Add a cast" or the overflow item on a phone**, where the rail stacks above the tab content and its chips are scrolled out of view: the pop-out must open where the person can see it. Pinned in Task 3 (trigger scrolled into view before opening).
2. **A date with no restrictions**: the rail shows a sentence, not chips; it must still open the pop-out for a manager. Pinned in Task 2.
3. **Clearing a hire order value** (saving an empty fee or venue): must save as an explicit blank, not fall back to the linked value, and an empty fee must write `fee_amount: null`. Pinned in Task 6.
4. **Changing a fee on an aggregate order** (one with `fee_basis` and `fee_per_date`): those two must be dropped when the fee changes and kept when it does not, exactly as the edit page does. Pinned in Task 6.
5. **An order with no linked date or artist** (manual or imported orders): no warning, no crash. Pinned in Task 8.
6. **Dragging a Productions row by its name**: releasing the drag must not open the edit dialog. Pinned in Task 5.

---

### Task 1: EligibilityEditor body

**Files:**
- Create: `src/components/shows/date/EligibilityEditor.tsx`
- Test: `src/components/shows/date/EligibilityEditor.test.tsx`
- Modify: `src/i18n/locales/en/showsDetail.json`, `src/i18n/locales/de/showsDetail.json`

**Interfaces:**
- Produces:
```ts
export interface EligibilityEditorProps {
  cities: { id: string; name: string }[];
  cityId: string | null;
  onCityChange: (cityId: string | null) => void;
  casts: { id: string; name: string }[];
  inheritedCastIds: Set<string>;   // locked rows, labelled "from <city>"
  overrideCastIds: Set<string>;    // ticked rows, labelled "this {{showDate}} only"
  onToggleCast: (castId: string, on: boolean) => void;
  cityName: string | null;
  skillsSection: React.ReactNode;  // the caller passes <RequiredSkillsSection .../>
  eligibleCount: number | null;    // null hides the count line
  onDone: () => void;
}
export function EligibilityEditor(props: EligibilityEditorProps): JSX.Element
```

- [ ] **Step 1: Write the failing tests** in `EligibilityEditor.test.tsx`:
  - `renders an inherited cast checked, disabled and labelled from the city`: inherited `c1` with `cityName: "Berlin"` → checkbox named `Cast 1` is checked and disabled, text `from Berlin` present.
  - `toggles an extra cast`: clicking unchecked `Cast 2` calls `onToggleCast("c2", true)`; clicking checked override `Cast 3` calls `onToggleCast("c3", false)`.
  - `changes the city`: choosing `None` in the City select calls `onCityChange(null)`; choosing `Hamburg` calls `onCityChange("city-hh")`.
  - `shows the count and closes on Done`: `eligibleCount: 14` → text `14 artists can be asked`; clicking `Done` calls `onDone` once.
- [ ] **Step 2: Run** `npx vitest run src/components/shows/date/EligibilityEditor.test.tsx`. Expected: FAIL, module not found.
- [ ] **Step 3: Implement `EligibilityEditor`.** Layout top to bottom, as in the Option B pop-out: City select (`Select`, `None` option first, reuse `showDateSheet.setup.city|selectCity|none`), `<Eyebrow>` "{{Casts}}" then one `Checkbox` row per cast, `<Eyebrow>` for skills then `skillsSection`, the count line (reuse `cockpitRail.noRestrictionsCount_one|_other` wording pattern via a new key), a primary `Done` button aligned right. New keys under `showDateSheet.eligibility`: `title` ("Who can be asked"), `casts` ("{{Casts}}"), `skills` ("Required {{skills}}"), `fromCity` ("from {{city}}"), `thisDateOnly` ("this {{showDate}} only"), `count_one` / `count_other` ("{{count}} {{artist}} can be asked" / "{{count}} {{artists}} can be asked"), `done` ("Done"). German: "Wer gefragt werden kann", "aus {{city}}", "nur für diese(n) …" via the existing `_production` / `_staffing` sibling pattern if an article is needed, "Fertig".
- [ ] **Step 4: Run** the test again. Expected: PASS.
- [ ] **Step 5: Commit** `add eligibility editor for the date rail pop-out`.

### Task 2: Rail chips open the pop-out

**Files:**
- Modify: `src/components/shows/date/CockpitRail.tsx`
- Test: `src/components/shows/date/CockpitRail.test.tsx`
- Modify: `src/i18n/locales/en/showsDetail.json`, `src/i18n/locales/de/showsDetail.json`

**Interfaces:**
- Consumes: `EligibilityEditor` (Task 1) as `content`.
- Produces: new optional `CockpitRail` prop, replacing `onEditSetup` and `showEditSetup` (both removed):
```ts
eligibilityPopover?: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  content: React.ReactNode;
};
```
  The trigger button carries `data-eligibility-trigger` so Task 3 can scroll it into view.

- [ ] **Step 1: Update the tests:** delete `fires onEditSetup when the Edit date setup button is clicked`; add
  - `without eligibilityPopover the chips are plain text`: no button named `Change who can be asked`.
  - `with eligibilityPopover the chips open it`: clicking the button named `Change who can be asked` calls `onOpenChange(true)`; with `open: true` the `content` node is in the document.
  - `with no restrictions the sentence is the trigger`: `castChips: []`, `skillChips: []`, `eligibleCount: 14` → the button named `Change who can be asked` contains `No cast or skill restrictions. 14 artists can be asked.`
  - `no Edit date setup button`: `queryByRole("button", { name: /edit date setup/i })` is null.
- [ ] **Step 2: Run** `npx vitest run src/components/shows/date/CockpitRail.test.tsx`. Expected: FAIL.
- [ ] **Step 3: Implement.** When `eligibilityPopover` is set, wrap the existing chips block (or the no-restrictions sentence) in `Popover` / `PopoverTrigger asChild` / a full-width `button` styled like `EditLine` (hover wash, pencil on hover and focus, `sr-only` label from new key `cockpitRail.changeEligibility` = "Change who can be asked"), and `PopoverContent` (`align="start"`, `side="right"` from `lg`, `className="w-80"`) holding `content`. Delete the "Edit date setup" button and its two props; drop `cockpitRail.editDateSetup` from both locales.
- [ ] **Step 4: Run** the test again. Expected: PASS.
- [ ] **Step 5: Commit** `open who can be asked from the rail chips`.

### Task 3: Remove the Setup tab from the date sheet

**Files:**
- Modify: `src/components/shows/ShowDateDetailSheet.tsx`, `src/components/shows/date/CockpitHeader.tsx` (drop `"setup"` from `CockpitTab`), `src/components/shows/date/CockpitHeader.test.tsx` (fixture), `src/pages/DevCockpitHarness.tsx`
- Modify: `src/i18n/locales/en/showsDetail.json`, `src/i18n/locales/de/showsDetail.json`
- Test: `src/components/shows/ShowDateDetailSheet.test.tsx`

**Interfaces:**
- Consumes: `EligibilityEditor` (Task 1), `CockpitRail.eligibilityPopover` (Task 2).

- [ ] **Step 1: Update the tests:** replace `the Setup tab no longer carries the date action buttons` and `hides the rail 'Edit date setup' CTA on the Setup tab, shows it elsewhere` with
  - `has no Setup tab`: no tab named `Setup` for a manager.
  - `the rail chips open who can be asked for a manager`: clicking `Change who can be asked` shows the City select and the cast checkboxes.
  - `an artist cannot open it`: rendered as artist, no button named `Change who can be asked`.
  - `the overflow item opens it`: overflow menu item `Change who can be asked` opens the pop-out.
  - `Add a cast in the rounds opens it`: with `flow.artist_acceptance` and no next cast, clicking `Set up next cast` opens the pop-out and the tab stays on Asks.
  - `scrolls the rail trigger into view before opening`: spy on `Element.prototype.scrollIntoView`; the overflow item calls it with `{ block: "nearest" }` on the `[data-eligibility-trigger]` element.
- [ ] **Step 2: Run** `npx vitest run src/components/shows/ShowDateDetailSheet.test.tsx`. Expected: FAIL.
- [ ] **Step 3: Implement.** Add `const [eligibilityOpen, setEligibilityOpen] = useState(false)` (reset to false when `showDateId` changes) and `openEligibility()` that scrolls `[data-eligibility-trigger]` into view with `{ block: "nearest" }` then sets it true. Pass `eligibilityPopover` to `CockpitRail` only when `canManage`, with `<EligibilityEditor>` fed by the same values and mutations the Setup tab used (`updateDateCity`, `toggleDateCast`, `inheritedCastIds`, `overrideCastIds`, `<RequiredSkillsSection>` with its four mutations, `eligibleCount` as the rail already computes it). Overflow item `showDateSheet.overflow.editDateSetup` becomes `changeEligibility` ("Change who can be asked") calling `openEligibility`. `TierTimeline onSetUpNextCast={openEligibility}`. Delete the `setup` tab entry, the `activeTab === 'setup'` block, and the `onEditSetup` / `showEditSetup` props. Remove now-unused keys `showDateSheet.setup.dateConfiguration|extraEligibleCasts|addCastForDate|addedCount|inherited|inheritedVia|inheritedNote` and `tabs.setup` from both locales (keep the cancel and delete keys in that block, they are used elsewhere). In `DevCockpitHarness`, drop the setup tab and pass a stub `eligibilityPopover`.
- [ ] **Step 4: Run** `npx vitest run src/components/shows` and `npx tsc -p tsconfig.app.json --noEmit`. Expected: PASS, no type errors.
- [ ] **Step 5: Commit** `move date setup into the who can be asked pop-out`.

### Task 4: Help center item

**Files:**
- Modify: `src/lib/help/items.ts`

- [ ] **Step 1: Add one item** next to the existing "outside who can be asked" item (around line 448): q EN "How do I change who can be asked for one {{showDate}}?", DE "Wie ändere ich, wer für einen {{showDate}} gefragt werden kann?" (use the `_production` / `_staffing` sibling pattern if the article needs it). Answer EN: "Open the {{showDate}} and click the chips under Who can be asked on the left. You can change the city, add extra {{casts}} for this {{showDate}} only, and add or drop required {{skills}}. Set up next {{cast}} in the ask rounds opens the same place." DE in Du form with the same content.
- [ ] **Step 2: Run** `npx vitest run src/lib/help src/i18n`. Expected: PASS (copy lint, vocabulary lint, parity).
- [ ] **Step 3: Commit** `explain where to change who can be asked for a date`.

### Task 5: Productions name opens the edit dialog

**Files:**
- Modify: `src/pages/ProductionsPage.tsx`
- Test: `src/pages/ProductionsPage.test.tsx`

- [ ] **Step 1: Write the failing tests:**
  - `clicking a production's name opens its edit dialog`: with `manage_productions` granted, clicking the button whose name is the row's identity label opens `ShowFormDialog` in edit mode for that show.
  - `the pencil still opens it`: the existing `Edit <name>` button still works.
  - `without the right the name is plain text`: no button with the identity label.
- [ ] **Step 2: Run** `npx vitest run src/pages/ProductionsPage.test.tsx`. Expected: FAIL.
- [ ] **Step 3: Implement.** In `renderRow`, when `canManageProductions`, render the first visible column's content inside a `button` (`text-left font-medium hover:underline underline-offset-2 rounded-chip focus-visible:ring-2 focus-visible:ring-ring`) calling `openEdit(s)`. Add `lastDragEndRef` set to `Date.now()` in `persistOrder`; the name button ignores clicks within 300 ms of it.
- [ ] **Step 4: Run** the test again. Expected: PASS.
- [ ] **Step 5: Commit** `open a production's edit dialog from its name`.

### Task 6: applyInlineFieldEdit

**Files:**
- Create: `src/lib/hireOrders/inlineEdit.ts`
- Test: `src/lib/hireOrders/inlineEdit.test.ts`

**Interfaces:**
- Produces:
```ts
export const INLINE_EDIT_KEYS = ["artist_name", "recipient_email", "venue", "date", "fee", "duration_min", "sessions"] as const;
export type InlineEditKey = (typeof INLINE_EDIT_KEYS)[number];
export function applyInlineFieldEdit(
  data: OrderData, key: InlineEditKey, raw: string, currentCurrency: string | null,
  source?: "manual" | "showflow", // default "manual"; "showflow" for "Use <value>"
): UpdateHireOrderDraftPatch;
```

- [ ] **Step 1: Write the failing tests:**
  - `tags the edited field manual and leaves the others alone`: `venue` from `{value:"Old", source:"showflow"}` to `"New"` → `data.venue` is `{value:"New", source:"manual"}`, `data.artist_name` unchanged, `engagement_dates` carried.
  - `keeps an explicit blank`: raw `""` for `venue` → `{value:"", source:"manual"}`.
  - `writes fee_amount from the new fee`: fee `"450"` → `fee_amount: 450`; fee `""` → `fee_amount: null`.
  - `drops fee_basis and fee_per_date when the fee changes`: old fee `"1500.00"` with both present, raw `"1200"` → neither key in `data`.
  - `keeps them when the fee is the same amount`: old `"1500.00"`, raw `"1500"` → both kept.
  - `keeps them when another field changes`: edit `sessions` → both kept, `fee_amount` equals the old fee as a number.
  - `currency falls back`: `data.currency` absent and `currentCurrency: null` → `fee_currency: "EUR"`; `data.currency.value: "USD"` → `"USD"`.
  - `does not send terms_variant`: result has no `terms_variant` key.
  - `tags a copied-back value showflow`: `source: "showflow"` → `data.venue.source === "showflow"`.
- [ ] **Step 2: Run** `npx vitest run src/lib/hireOrders/inlineEdit.test.ts`. Expected: FAIL.
- [ ] **Step 3: Implement** with `feeCents` from `./feeBasis` for the fee comparison, matching `carryDerivedFeeFields` and `buildPatch` in `HireOrderEditPage.tsx` (lines 119-126 and 293-298).
- [ ] **Step 4: Run** the test again. Expected: PASS.
- [ ] **Step 5: Commit** `add inline field edit patch for draft hire orders`.

### Task 7: Edit hire order values in place

**Files:**
- Create: `src/components/hireOrders/InlineEditField.tsx`, `src/hooks/useInlineOrderEdit.ts`
- Modify: `src/components/hireOrders/OrderSlideOver.tsx`, `src/components/hireOrders/OrderFactsRail.tsx`, `src/pages/HireOrderDetailPage.tsx`
- Modify: `src/i18n/locales/en/hireOrdersPages.json`, `src/i18n/locales/de/hireOrdersPages.json`
- Test: `src/components/hireOrders/InlineEditField.test.tsx`, `src/components/hireOrders/OrderSlideOver.test.tsx`

**Interfaces:**
- Consumes: `applyInlineFieldEdit`, `InlineEditKey` (Task 6); `useUpdateHireOrderDraft` (existing).
- Produces:
```ts
export function useInlineOrderEdit(order: { id: string; data: unknown; fee_currency: string | null } | null): {
  editingKey: InlineEditKey | null;
  start: (key: InlineEditKey) => void;
  cancel: () => void;
  save: (key: InlineEditKey, raw: string, source?: "manual" | "showflow") => Promise<void>; // closes on success, stays open on error
  pending: boolean;
};
export function InlineEditField(props: {
  label: string; display: string; raw: string;
  inputType: "text" | "email" | "date" | "number";
  editable: boolean; editing: boolean; pending: boolean;
  onStart: () => void; onCancel: () => void; onSave: (raw: string) => void;
}): JSX.Element;
```

- [ ] **Step 1: Write the failing tests:**
  - `InlineEditField`: not editable → no button; editable → button named `Edit Fee` (key `inlineEdit.editField` = "Edit {{field}}"); editing → input prefilled with `raw`, Enter calls `onSave(value)`, Escape calls `onCancel`, Save disabled while `pending`.
  - `OrderSlideOver`, draft order: clicking `Edit Venue`, typing `Neue Halle`, Save → `updateHireOrderDraft` called (fake client) with `data.venue = {value:"Neue Halle", source:"manual"}`; issued order → no `Edit Venue` button; the Edit button reads `Edit all`; Void button still present.
  - `OrderSlideOver` shows the order's own venue when editable even if the linked date has another venue.
- [ ] **Step 2: Run** `npx vitest run src/components/hireOrders`. Expected: FAIL.
- [ ] **Step 3: Implement.** `OrderSlideOver`: for draft and ready orders, render artist, email, venue, date and the facts through `InlineEditField` with one `useInlineOrderEdit` (one field open at a time); artist, venue and date read the order's own value first for every status (decision 2); date displayed with `formatDateDMY`, fee with `formatMoney`, duration with `common.minutes`. `OrderFactsRail` takes an optional `edit` prop `{ editable, editingKey, pending, start, cancel, save, raw: Record<"fee"|"duration_min"|"sessions", string> }` and renders its three rows through `InlineEditField` when given; `HireOrderDetailPage` passes it when `canManage` and status is draft or ready. Rename `slideOver.edit` and `detailPage.edit` to "Edit all" / "Alles bearbeiten". New keys `inlineEdit.editField`, `inlineEdit.save` ("Save" / "Speichern"), `inlineEdit.cancel` ("Cancel" / "Abbrechen").
- [ ] **Step 4: Run** `npx vitest run src/components/hireOrders src/pages/HireOrderDetailPage.test.tsx` and `npx tsc -p tsconfig.app.json --noEmit`. Expected: PASS.
- [ ] **Step 5: Commit** `edit draft hire order values in place`.

### Task 8: Order and date mismatch warning

**Files:**
- Create: `src/lib/hireOrders/mismatch.ts`, `src/lib/hireOrders/mismatch.test.ts`, `src/components/hireOrders/OrderMismatchNotice.tsx`
- Modify: `src/components/hireOrders/InlineEditField.tsx` (optional `mismatch` slot), `src/components/hireOrders/OrderSlideOver.tsx`, `src/pages/HireOrderDetailPage.tsx`, both `hireOrdersPages.json` locales
- Test: `src/components/hireOrders/OrderSlideOver.test.tsx`, `src/pages/HireOrderDetailPage.test.tsx`

**Interfaces:**
- Consumes: `useInlineOrderEdit().save` with `source: "showflow"` (Task 7).
- Produces:
```ts
export type MismatchKey = "artist_name" | "venue" | "date";
export interface OrderMismatch { key: MismatchKey; orderValue: string; linkedValue: string }
export function orderMismatches(
  data: OrderData,
  linked: { artistName: string | null; venue: string | null; date: string | null },
): OrderMismatch[]; // in MismatchKey order
```

- [ ] **Step 1: Write the failing tests** in `mismatch.test.ts`: same values → `[]`; venue `"Halle 3"` vs `"Theater am Park"` → one mismatch with both values; `" Halle 3 "` vs `"Halle 3"` → `[]`; linked value `null` or `""` → no mismatch for that key; order value `""` → no mismatch; all three differ → three entries in key order.
- [ ] **Step 2: Run** `npx vitest run src/lib/hireOrders/mismatch.test.ts`. Expected: FAIL.
- [ ] **Step 3: Implement `orderMismatches`.**
- [ ] **Step 4: Write the failing component tests:**
  - `OrderSlideOver`, draft with venue mismatch: summary text `1 value on this hire order differs from the show date. Check it before you issue.`; under the venue `The show date says Theater am Park.`; clicking `Use Theater am Park` calls `updateHireOrderDraft` with `data.venue = {value:"Theater am Park", source:"showflow"}`.
  - `OrderSlideOver`, issued with venue mismatch: summary `Details changed after this hire order was sent. ...`; no `Use Theater am Park` button.
  - `OrderSlideOver`, no linked date and artist: no summary.
  - `HireOrderDetailPage`, draft with mismatch: the same summary line shows above the document.
- [ ] **Step 5: Implement.** `OrderMismatchNotice` renders the amber summary (`TONES` waiting tone, `AlertTriangle` icon). New keys under `mismatch`: `summaryOpen_one|_other` ("{{count}} value on this {{hireOrder}} differs from the {{showDate}}. Check it before you issue." / "{{count}} values …"), `summarySent` ("Details changed after this {{hireOrder}} was sent. The {{artist}} has the old ones on paper. To send the right ones, void this {{hireOrder}} and create a new one."), `dateSays` ("The {{showDate}} says {{value}}."), `profileSays` ("The {{artist}} profile says {{value}}."), `use` ("Use {{value}}"). German in Du form. Linked values: `order.artists?.name`, `order.show_dates?.venue`, `order.show_dates?.date` (dates shown with `formatDateDMY`). No notice for `void`.
- [ ] **Step 6: Run** `npx vitest run src/lib/hireOrders src/components/hireOrders src/pages/HireOrderDetailPage.test.tsx`. Expected: PASS.
- [ ] **Step 7: Commit** `warn when a hire order differs from its date`.

### Task 9: Full check

- [ ] **Step 1: Run** `npm run verify:fast`. Expected: lint, typecheck, build, unit tests with coverage and the Deno suite all pass.
- [ ] **Step 2: Check in the browser** (`npm run dev` against the local stack, admin login): open a date, click the rail chips, change a cast and a skill, confirm no Setup tab; on a narrow window use "Set up next cast" and see the pop-out; click a production name; edit a draft hire order's fee in the side panel and see the list and PDF reflect it after save.
- [ ] **Step 3: Commit** any fixes from the check.

### Task 10: Cast sheet header, click to edit (approved 2026-12-21)

**Files:** Modify `src/components/casts/CastDetailsSheet.tsx`, its test, `showsDetail.json` (en/de).

- [ ] **Step 1: Write the failing tests:** with `manage_casts`, clicking the button named `Change name` shows the edit form with the name field focused; clicking `Change description` shows it with the description field focused; there is no `Edit cast` button; without `manage_casts` neither button exists and the name is plain text.
- [ ] **Step 2: Implement.** `startEdit(focus: "name" | "description")`. The title and description become buttons (hover tint, pencil on hover) only when `canManage`; the `SheetTitle` keeps the name. Remove the Edit cast button and the `castDetails.editCast` key. New keys `castDetails.changeName`, `castDetails.changeDescription`. Escape in the form cancels.
- [ ] **Step 3: Run** the cast tests. Commit `edit a cast by clicking its name or description`.

### Task 11: Cities list, click the name to rename (approved 2026-12-21)

**Files:** Modify `src/components/settings/castsCoverage/CoveragePanel.tsx` and its test.

- [ ] **Step 1: Write the failing test:** with manage rights, the city name is a button named `Rename Berlin`; clicking it shows the rename field; there is no separate pencil button. Without rights, the name is plain text.
- [ ] **Step 2: Implement.** The name line becomes the rename trigger (reuses `coverage.renameCity` as its label, pencil on hover). The usage line under it stays plain text. Remove the pencil button.
- [ ] **Step 3: Run** the coverage tests. Commit `rename a city by clicking its name`.
