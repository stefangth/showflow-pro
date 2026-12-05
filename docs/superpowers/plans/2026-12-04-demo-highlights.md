# Demo Highlights Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** In a demo org, ring the spot each run-of-show scene is about, and ring plus wash plus label the rows a cue just changed, in the shared app window, docked or popped out.

**Architecture:** Pages carry inert `data-demo-anchor` / `data-demo-ids` attributes. The rail (or `goToScene`) relays a `highlight` message; the app window turns it into a window event; one `DemoSpotlight` component, gated on demo org, marks matching elements with a `data-demo-spot` attribute that CSS styles. Cue target ids come from `demo_state.cue_targets`, resolved client side.

**Tech Stack:** React 18, TypeScript, Tailwind + `src/index.css`, react-i18next, TanStack Query, Supabase JS, Vitest + jsdom, Playwright.

**Spec:** `docs/superpowers/specs/2026-12-04-demo-highlights-design.md`

## Global Constraints

- Highlights, labels and listeners never act outside an `is_demo` org (`isDemoOrg(currentOrg)`), and only for `isSuperAdmin || roles.includes("admin")`.
- No change to `demo-ops`, `run_demo_cue`, migrations or `types.ts`.
- Token-only styling per `docs/ui-conventions.md`; no raw hex, `rgba()`, or arbitrary `[..]` values outside `src/components/ui` and `src/index.css`.
- All new copy in `src/i18n/locales/{en,de}/demo.json`, key-for-key, Du form, no em or en dashes, no exclamation marks.
- Never steal focus, never block pointer events (`pointer-events: none` on decoration).
- Reduced motion: no pulse, `scrollIntoView` with `behavior: "auto"`, wash kept as colour only.
- Cue highlight lifetime `DEMO_SPOT_CUE_MS = 10_000`; scene spot lifetime `DEMO_SPOT_SCENE_MS = 10_000` or first `pointerdown` in the app window.
- No changelog entry, no `docs/system-map.md` / `src/data/systemMap.ts` change.
- Tests import the real modules; Supabase via `src/test/supabaseFake.ts`, never `vi.mock` of the client.

## Review Focus

1. **React rewrites `className` on re-render.** A feed row's class flips when `useJustArrived` ends, which would wipe an added class. Expected: the highlight survives re-renders. Pinned by marking with the `data-demo-spot` attribute (React does not manage it) and Task 4's "survives a className change" test.
2. **The target row mounts late or remounts** (query refetch after the cue). Expected: it gets ringed when it appears, while the highlight is still live. Pinned by Task 4's "marks an element that mounts after the event" test.
3. **Two cues in quick succession.** Expected: the second replaces the first, and the first's timer must not clear the second. Pinned by Task 4's "a new highlight cancels the old timer" test.
4. **Leaving the demo org or switching org while a highlight is live.** Expected: all marks removed, no timers firing. Pinned by Task 4's "clears on org change" test.
5. **Anchor never appears** (empty feed, wrong page). Expected: silent no-op, no error, observer disconnected after `DEMO_SPOT_WAIT_MS = 3000`. Pinned by Task 4's "gives up quietly" test.

---

### Task 1: Anchor registry and scene/cue spots

**Files:**
- Create: `src/lib/demo/anchors.ts`
- Modify: `src/lib/demo/scenes.ts` (add `spot` to `Scene` and each scene; add `CUE_SPOTS`)
- Test: `src/lib/demo/scenes.test.ts`

**Interfaces:**
- Produces:
  - `export const DEMO_ANCHORS = ["today.header","today.feed","today.feedRow","today.atRisk","nav.bell","demo.outbox","bookings.needsYou","availability.asks","settings.responseWindow"] as const;`
  - `export type DemoAnchor = (typeof DEMO_ANCHORS)[number];`
  - `export function anchorProps(anchor: DemoAnchor, ids?: string[]): { "data-demo-anchor": DemoAnchor; "data-demo-ids"?: string }` (ids joined by a single space, attribute omitted when empty)
  - `Scene.spot?: DemoAnchor`
  - `export const CUE_SPOTS: Record<CueId, DemoAnchor>`

- [ ] **Step 1: Write the failing tests** in `scenes.test.ts`:
  - `every scene spot and cue spot is a registered anchor`: for each `SEASON_HANDOVER` scene with `spot`, and each value of `CUE_SPOTS`, `expect(DEMO_ANCHORS).toContain(spot)`.
  - `scene spots follow the design table`: `expect(SEASON_HANDOVER.map((s) => s.spot)).toEqual(["today.header","bookings.needsYou","today.feed","availability.asks","today.feed","settings.responseWindow",undefined])`.
  - `cue spots follow the design table`: `expect(CUE_SPOTS).toEqual({ artist_accepts_offer: "today.feedRow", run_clock_to_1700: "today.atRisk", drop_notifications: "nav.bell", fill_date: "today.feedRow", issue_hire_order: "demo.outbox" })`.
  - `anchorProps joins ids and omits empty`: `anchorProps("today.feedRow", ["a","b"])` equals `{ "data-demo-anchor": "today.feedRow", "data-demo-ids": "a b" }`; `anchorProps("nav.bell")` has no `data-demo-ids` key.
- [ ] **Step 2: Run** `npx vitest run src/lib/demo/scenes.test.ts`. Expected: FAIL (module `anchors` not found).
- [ ] **Step 3: Implement** `anchors.ts` and the `scenes.ts` additions above.
- [ ] **Step 4: Run** the same command. Expected: PASS.
- [ ] **Step 5: Commit** `git commit -m "add demo anchor registry and scene spots"`

---

### Task 2: Resolve a cue's target ids

**Files:**
- Modify: `src/data/demo.ts` (add `cue_targets` to `DemoStateRow`; add `cueTargetSeeds`, `fetchCueHighlightIds`)
- Test: `src/data/demo.test.ts` (create if absent)

**Interfaces:**
- Produces:
  - `DemoStateRow.cue_targets: Record<string, unknown>` (the row is already read with `select("*")`)
  - `export function cueTargetSeeds(cue: CueId, targets: Record<string, unknown> | null): { bookingIds: string[]; showDateIds: string[] }`
    - `artist_accepts_offer` → `bookingIds: [targets.artist_accepts_offer]`
    - `run_clock_to_1700` → `bookingIds: targets.lapse_offers` (array of strings)
    - `fill_date` → `showDateIds: [targets.fill_date]`
    - `drop_notifications`, `issue_hire_order` → both empty
    - Non-string or missing values are dropped, never thrown on.
  - `export async function fetchCueHighlightIds(client: SupabaseClient<Database>, orgId: string, cue: CueId): Promise<string[]>`: reads `fetchDemoState`, takes the seeds, and when either list is non-empty selects `id, show_date_id` from `bookings` where `org_id = orgId` and (`id in bookingIds` or `show_date_id in showDateIds`) via `.or(...)`. Returns the de-duplicated union of seed ids, every returned `id` and every returned `show_date_id`. Returns `[]` with no bookings query when both seeds are empty.

- [ ] **Step 1: Write the failing tests:**
  - `cueTargetSeeds maps each cue` with `targets = { artist_accepts_offer: "b1", lapse_offers: ["b2","b3"], fill_date: "d9" }`: the five cues give the outputs listed above.
  - `cueTargetSeeds drops junk`: `cueTargetSeeds("run_clock_to_1700", { lapse_offers: [1, "b2", null] })` gives `{ bookingIds: ["b2"], showDateIds: [] }`; `cueTargetSeeds("fill_date", null)` gives both empty.
  - `fetchCueHighlightIds unions bookings and dates`: fake `demo_state` returns `cue_targets: { lapse_offers: ["b2","b3"] }`, fake `bookings` returns `[{ id: "b2", show_date_id: "d1" }, { id: "b3", show_date_id: "d2" }]`; result sorted equals `["b2","b3","d1","d2"]`, and the recorded bookings call filtered on `org_id`.
  - `fetchCueHighlightIds skips the bookings read for spot-only cues`: for `drop_notifications` the fake records no `bookings` call and the result is `[]`.
- [ ] **Step 2: Run** `npx vitest run src/data/demo.test.ts`. Expected: FAIL.
- [ ] **Step 3: Implement** the three additions in `src/data/demo.ts`.
- [ ] **Step 4: Run** the same command. Expected: PASS.
- [ ] **Step 5: Commit** `git commit -m "resolve demo cue target ids from cue_targets"`

---

### Task 3: Highlight messages over the channel

**Files:**
- Modify: `src/lib/demo/channel.ts`, `src/lib/demo/events.ts`, `src/features/demo/DemoContext.tsx`
- Test: `src/lib/demo/channel.test.ts`, `src/features/demo/DemoContext.test.tsx`

**Interfaces:**
- Consumes: `DemoAnchor`, `DEMO_ANCHORS` (Task 1).
- Produces:
  - `DemoMsg` gains `{ type: "highlight"; spot: DemoAnchor; ids: string[]; label: string | null; kind: "scene" | "cue" }` and `{ type: "clearHighlight" }`.
  - `events.ts`: `export const DEMO_HIGHLIGHT_EVENT = "demo:highlight"`, `export const DEMO_CLEAR_HIGHLIGHT_EVENT = "demo:clear-highlight"`, `export type DemoHighlightDetail = Omit<Extract<DemoMsg, { type: "highlight" }>, "type">`.
  - `applyInApp` dispatches those events for the two new messages.
  - `goToScene(id)` additionally relays `highlight` with the scene's `spot`, `ids: []`, `label: null`, `kind: "scene"` when the scene has a spot, else `clearHighlight`. `reset()` relays `clearHighlight`.

- [ ] **Step 1: Write the failing tests:**
  - `channel.test.ts`, `isDemoMsg accepts a valid highlight`: `{ type:"highlight", spot:"today.feed", ids:["a"], label:"x", kind:"cue" }` is true; `{ type:"clearHighlight" }` is true.
  - `isDemoMsg rejects a bad highlight`: unknown `spot` (`"body"`), `ids` not all strings, `kind:"other"`, `label: 3` each false.
  - `DemoContext.test.tsx`, `goToScene dispatches the scene spot in the app window`: in a demo org, listen for `DEMO_HIGHLIGHT_EVENT`, call `goToScene("build-routing")`, expect detail `{ spot:"bookings.needsYou", ids:[], label:null, kind:"scene" }`.
  - `goToScene on a spotless scene clears`: `goToScene("leave-sandbox")` fires `DEMO_CLEAR_HIGHLIGHT_EVENT`.
- [ ] **Step 2: Run** `npx vitest run src/lib/demo/channel.test.ts src/features/demo/DemoContext.test.tsx`. Expected: FAIL.
- [ ] **Step 3: Implement** the union members, the `isDemoMsg` cases (spot must be in `DEMO_ANCHORS`), the events, the `applyInApp` cases, and the `goToScene` / `reset` relays.
- [ ] **Step 4: Run** the same command. Expected: PASS.
- [ ] **Step 5: Commit** `git commit -m "relay demo highlights between windows"`

---

### Task 4: DemoSpotlight and its styles

**Files:**
- Create: `src/components/demo/DemoSpotlight.tsx`
- Modify: `src/index.css` (new block after the arrival block), `src/components/layout/AppLayout.tsx` (mount next to `<DemoBar />`)
- Test: `src/components/demo/DemoSpotlight.test.tsx`

**Interfaces:**
- Consumes: `DEMO_HIGHLIGHT_EVENT`, `DEMO_CLEAR_HIGHLIGHT_EVENT`, `DemoHighlightDetail` (Task 3); `useDemo().isDemoOrg`, `useDemo().isPopoutWindow`; `useAuth()` for `roles`, `isSuperAdmin`, `currentOrg`.
- Produces:
  - `export function DemoSpotlight(): null`
  - `export const DEMO_SPOT_CUE_MS = 10_000`, `DEMO_SPOT_SCENE_MS = 10_000`, `DEMO_SPOT_WAIT_MS = 3_000`
  - DOM contract: matched elements get `data-demo-spot="scene" | "cue"` and, for cues with a label, `data-demo-label="<label>"`. Selector is `[data-demo-anchor="<spot>"]`, narrowed when `ids` is non-empty to elements whose `data-demo-ids` (space separated) contains any id.

Behaviour (the tests pin each line):
- Renders nothing and attaches no listeners unless `isDemoOrg && canOperate && !isPopoutWindow`.
- On highlight: clear previous marks and timers, mark matches, `scrollIntoView({ block: "nearest", behavior: reduced ? "auto" : "smooth" })` on the first, where `reduced` is `matchMedia("(prefers-reduced-motion: reduce)").matches`.
- A `MutationObserver` on `document.body` re-marks matches (new or remounted) while the highlight is live; if nothing matched after `DEMO_SPOT_WAIT_MS`, disconnect and stop.
- Clears on: lifetime timer, `DEMO_CLEAR_HIGHLIGHT_EVENT`, `Escape` keydown, a `pointerdown` (scene highlights only), `currentOrg.id` change, unmount.
- CSS in `src/index.css` `@layer utilities`: `[data-demo-spot]` gets `position: relative`, an inset ring `outline: 2px solid hsl(var(--primary)); outline-offset: -2px`, `border-radius: inherit`; `[data-demo-spot="cue"]` also gets the `arrive-wash` animation; `[data-demo-label]::before` shows `content: attr(data-demo-label) / ""` (empty alt text, so screen readers skip it; the toast announces the cue) as a small pill at top right inside the element, `pointer-events: none`, using `bg-primary` / `text-primary-foreground` colours via `hsl(var(--primary))` and `hsl(var(--primary-foreground))`, the font size the `text-eyebrow` key resolves to in `tailwind.config.ts` (read it there, do not hardcode a new value). Under `prefers-reduced-motion: no-preference` only, add a single 600ms ring pulse.

- [ ] **Step 1: Write the failing tests** (render with `renderWithProviders`, demo org fixture with admin role, fake timers):
  - `marks the anchor for a scene highlight`: DOM has `<div data-demo-anchor="today.feed">`; dispatch highlight `{ spot:"today.feed", ids:[], label:null, kind:"scene" }`; element has `data-demo-spot="scene"` and no `data-demo-label`.
  - `narrows to ids and sets the label for a cue`: two `today.feedRow` rows with `data-demo-ids="b1"` and `"b2"`; dispatch `{ spot:"today.feedRow", ids:["b2"], label:"Changed by: Artist accepts", kind:"cue" }`; only the second has `data-demo-spot="cue"` and the label.
  - `survives a className change`: after marking, rerender the row with a different `className`; the attribute is still there.
  - `marks an element that mounts after the event`: dispatch first, then append the anchor; after a microtask it is marked.
  - `a new highlight cancels the old timer`: cue A, advance 9s, cue B, advance 2s; B is still marked; advance to 10s after B; nothing is marked.
  - `clears on Escape, on the clear event, and on pointerdown for scenes only`: three cases.
  - `clears on org change`: rerender with another org; marks gone.
  - `gives up quietly`: dispatch for an absent anchor, advance `DEMO_SPOT_WAIT_MS`; no throw, observer disconnected (spy on `disconnect`).
  - `does nothing outside a demo org`: non-demo org fixture, dispatch; anchor never marked.
  - `does nothing in the pop-out window`: `isPopoutWindow` true; anchor never marked.
- [ ] **Step 2: Run** `npx vitest run src/components/demo/DemoSpotlight.test.tsx`. Expected: FAIL.
- [ ] **Step 3: Implement** `DemoSpotlight`, the CSS block, and mount `<DemoSpotlight />` in `AppLayout.tsx` beside `<DemoBar />`.
- [ ] **Step 4: Run** the test file, then `npm run lint`. Expected: PASS, zero warnings.
- [ ] **Step 5: Commit** `git commit -m "add demo spotlight that rings anchored elements"`

---

### Task 5: Put the anchors on the pages

**Files (one `{...anchorProps(...)}` spread each):**
- `src/components/today/TodayHeader.tsx`: root `<div>` → `anchorProps("today.header")`
- `src/components/today/DoneForYouFeed.tsx`: card root → `anchorProps("today.feed")`; each row → `anchorProps("today.feedRow", row.bookingIds)`
- `src/components/today/AtRiskDateCard.tsx`: card root → `anchorProps("today.atRisk", [item.showDateId])`
- `src/components/layout/AppLayout.tsx`: bell `<Button aria-label="Notifications">` → `anchorProps("nav.bell")`
- `src/components/demo/DemoOutbox.tsx`: outbox trigger `<Button>` → `anchorProps("demo.outbox")`
- `src/components/calendar/surface/NeedsYouLens.tsx`: the needs-you list root → `anchorProps("bookings.needsYou")`
- the artist calendar's new-asks group (the container that lists pending offers with `OfferResponseButtons` on `ROUTES.AVAILABILITY`) → `anchorProps("availability.asks")`
- `src/components/settings/bookingFlow/FlowTimeline.tsx`: the wrapper around the `windowHours` input → `anchorProps("settings.responseWindow")`
- Test: `src/components/today/DoneForYouFeed.test.tsx`, `src/components/today/AtRiskDateCard.test.tsx`

**Interfaces:**
- Consumes: `anchorProps` (Task 1).

- [ ] **Step 1: Write the failing tests:**
  - `DoneForYouFeed` `feed rows carry their booking ids as demo ids`: a fixture row with `bookingIds: ["b1","b2"]` renders an element with `data-demo-anchor="today.feedRow"` and `data-demo-ids="b1 b2"`.
  - `AtRiskDateCard` `card carries its show date as demo id`: `data-demo-anchor="today.atRisk"`, `data-demo-ids` equals the fixture `showDateId`.
- [ ] **Step 2: Run** `npx vitest run src/components/today`. Expected: FAIL.
- [ ] **Step 3: Add** all eight spreads.
- [ ] **Step 4: Run** `npx vitest run src/components/today && npx tsc -p tsconfig.app.json --noEmit`. Expected: PASS, no type errors.
- [ ] **Step 5: Commit** `git commit -m "mark demo anchors on today, nav, bookings, availability, settings"`

---

### Task 6: Fire cue highlights from the rail, with an "On screen" line

**Files:**
- Modify: `src/components/demo/RunOfShowRail.tsx`, `src/i18n/locales/en/demo.json`, `src/i18n/locales/de/demo.json`
- Test: `src/components/demo/RunOfShowRail.test.tsx`

**Interfaces:**
- Consumes: `fetchCueHighlightIds` (Task 2), `CUE_SPOTS` (Task 1), `relay` and the `highlight` / `clearHighlight` messages (Task 3).
- Produces: i18n keys in `demo.highlight`:
  - en: `"changedBy": "Changed by: {{cue}}"`, `"onScreen": "On screen"`, `"clear": "Clear"`
  - de: `"changedBy": "Geändert durch: {{cue}}"`, `"onScreen": "Auf dem Bildschirm"`, `"clear": "Ausblenden"`

Behaviour:
- In `handleCue`'s `onSuccess`, when `result.affected > 0` and the reseed generation still matches: `const ids = await fetchCueHighlightIds(supabase, currentOrg.id, cueId)` (on error use `[]`, never toast), then `relay({ type:"highlight", spot: CUE_SPOTS[cueId], ids, label: t("highlight.changedBy", { cue }), kind:"cue" })`. Relay after `refreshApp()` so the refetch is already under way.
- Rail state `onScreen: string | null`: set to the cue label on a cue highlight, to the scene title on scene change when the scene has a spot, `null` on Clear, reset, volume reseed. Cleared by its own `DEMO_SPOT_CUE_MS` timer so it matches the app window.
- In the active scene block, when `onScreen` is set: an `<Eyebrow>` "On screen", the text, and a `Button size="sm" variant="outline"` "Clear" that relays `clearHighlight` and sets `onScreen` to null.

- [ ] **Step 1: Write the failing tests:**
  - `a successful cue relays a highlight with ids`: fake `run_demo_cue` result `{ affected: 1 }`, fake `demo_state.cue_targets = { artist_accepts_offer: "b1" }`, fake bookings `[{ id:"b1", show_date_id:"d1" }]`; after clicking "Artist accepts", `relay` was called with `{ type:"highlight", spot:"today.feedRow", ids: expect.arrayContaining(["b1","d1"]), label:"Changed by: Artist accepts", kind:"cue" }`.
  - `a cue that changed nothing relays no highlight`: `{ affected: 0, reason: "already_done" }`; no `highlight` relay.
  - `Clear relays clearHighlight and hides the line`.
  - `id lookup failure still highlights the spot`: bookings fake errors; relay called with `ids: []`.
- [ ] **Step 2: Run** `npx vitest run src/components/demo/RunOfShowRail.test.tsx`. Expected: FAIL.
- [ ] **Step 3: Implement** the relay, the `onScreen` state, the line and the keys (EN and DE).
- [ ] **Step 4: Run** `npx vitest run src/components/demo src/i18n`. Expected: PASS (includes `keyParity`, `copyLint`, `vocabularyLint`).
- [ ] **Step 5: Commit** `git commit -m "highlight what a demo cue changed from the rail"`

---

### Task 7: End-to-end check and full gate

**Files:**
- Modify: `e2e/demo-mode.spec.ts`

- [ ] **Step 1: Add assertions to the existing tests:**
  - Test 3 (Artist accepts): after the cue, `page.locator('[data-demo-spot="cue"][data-demo-anchor="today.feedRow"]')` has count ≥ 1 and contains "Yasmin".
  - Test 4 (Run clock to 17:00): `[data-demo-spot="cue"][data-demo-anchor="today.atRisk"]` has count 2.
  - Test 2 (scene 2): `[data-demo-spot="scene"][data-demo-anchor="bookings.needsYou"]` is visible.
  - Test 7 (Fill the date): `[data-demo-spot="cue"][data-demo-anchor="today.feedRow"]` count ≥ 1.
  - Test 11 (pop out): firing "Artist accepts" from the pop-out marks the row in the app page, and the pop-out page has no `[data-demo-spot]`.
  - New test 12: every scene with a spot, after `goToScene`, has its `[data-demo-anchor="<spot>"]` present on the page (guards against renamed anchors).
- [ ] **Step 2: Run** `npm run verify:fast`. Expected: all green.
- [ ] **Step 3: Run** `npm run local:up` then `npx playwright test --config=e2e/playwright.config.ts e2e/demo-mode.spec.ts --retries=0`. Expected: all pass.
- [ ] **Step 4: Commit** `git commit -m "check demo highlights end to end"`
