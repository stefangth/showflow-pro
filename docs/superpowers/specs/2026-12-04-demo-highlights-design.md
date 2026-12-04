# Demo highlights: point the screen at what matters

Status: approach picked by the owner (option A), doc awaiting approval.
Date: 2026-12-04. Related: `2026-08-16-demo-mode-design.md`.

## Intent

During a sales demo the presenter clicks through the run of show (scenes and
cues). The prospect watches the shared app window. Today a cue changes data
and a toast appears, but nothing on the page says *where* to look. The owner
wants the screen to point at what each scene is about and, above all, at what
a cue just changed, so the prospect sees the effect without the presenter
having to hunt for it with the mouse.

## Goals

- When a scene opens, its main spot on the page gets a quiet ring.
- When a cue runs, the rows or controls it changed get the ring, the existing
  arrival wash, and a short label naming the cue ("Changed by: Run clock to 17:00").
- Works the same whether the run of show is docked or popped out.
- The presenter can clear it at any time, and it clears itself.

## Non-goals

- No guided tour, no step-by-step coach marks for real customers.
- No new server work: no change to `demo-ops`, `run_demo_cue` or the schema.
- No highlight for operator-only chrome (Sandbox link, Reset, scene select).

## Anti-goals (a failure even if it works)

- Any highlight, label or listener visible in a non-demo org.
- A dimmed backdrop or anything that blocks the presenter's clicks.
- Focus stealing, or motion that ignores reduced-motion.
- Highlights that point at nothing (a renamed anchor) with no test catching it.

## Approaches considered

| | Approach | Trade-off | Verdict |
|---|---|---|---|
| A | Named spots (`data-demo-anchor`) declared per scene and cue, ring plus label, changed rows also washed | Covers every page and in-place changes; pages need a few anchor attributes | **Picked** |
| B | Changed rows only, via `useJustArrived` and cue target ids | Smallest build; nothing on scene open, no Settings/bell/calendar, misses rows that change in place | Rejected |
| C | Dimmed spotlight (tour style) | Impossible to miss; feels like training, hides context, blocks clicks | Rejected |

## Design

### 1. Anchors

- Pages mark spots with `data-demo-anchor="<name>"`, plus
  `data-demo-anchor-id="<uuid>"` for one row among many.
- Anchor names live in one typed registry, `src/lib/demo/anchors.ts`
  (`DemoAnchor` union), so scenes, cues and pages share the same strings.
- On a non-demo org the attributes are inert: nothing reads them.

### 2. What each scene and cue points at (proposal, owner to check)

`Scene` gains `spot?: DemoAnchor`. Cues get a `CUE_SPOTS` map. Ids come from
`demo_state.cue_targets`, which the RPC already writes.

| Scene / cue | Points at | Target ids |
|---|---|---|
| 1 Your morning | Today header counts (`today.header`) | none |
| 2 Work the dates board | The "needs you" group on the dates board (`bookings.needsYou`) | none |
| 3 Two offers run out | Done-for-you feed (`today.feed`) | none |
| cue `artist_accepts_offer` | Yasmin's feed row (`today.feedRow`) | booking id from `cue_targets.artist_accepts_offer` |
| cue `run_clock_to_1700` | The two at-risk date cards (`today.atRisk`) | show dates of the two bookings in `cue_targets.lapse_offers` |
| cue `drop_notifications` | The bell (`nav.bell`); it already opens itself | none |
| 4 The artist's side | New asks on the artist calendar (`availability.asks`) | none |
| 5 Contract, auto drafted | Today feed (`today.feed`) | none |
| cue `fill_date` | The filled date's feed row(s) (`today.feedRow`) | show date id from `cue_targets.fill_date` |
| cue `issue_hire_order` | The outbox button (`demo.outbox`) | none |
| 6 Your rules | Response window setting (`settings.responseWindow`) | none |
| 7 Leave the sandbox | No spot (the button is operator chrome) | none |

### 3. Drawing

- One `DemoSpotlight` layer, mounted inside `DemoProvider`, renders only when
  `isDemoOrg && canOperate` (the DemoBar gate) and the window is not the pop-out.
- It finds the anchor(s) by query selector, scrolls the first into view if it
  is off screen, and adds a class to the element itself (outline ring, no
  overlay element). This survives layout shifts and re-renders better than
  measuring boxes.
- Cue highlights also add the existing `.arrive-wash` class and a small label
  chip above the element. The label is real text from `CUE_LABELS`, bilingual.
- Ring colour, radius and label use tokens only (accent ring, `rounded-card`,
  `text-eyebrow`). New CSS goes next to the arrival block in `src/index.css`.
- If an anchor is not on the page (data not loaded yet), the layer retries
  for a short time on a mutation observer, then gives up silently.

### 4. Pop-out

- New channel message `{ type: "highlight", spot, ids, cue }` and
  `{ type: "clearHighlight" }`, validated in `isDemoMsg` like the others.
- The rail always goes through `relay()`, so docked and popped out behave the
  same. The app window draws; the pop-out never draws.
- The rail shows an "On screen" line with a Clear button for the current highlight.

### 5. Demo-only guarantee

- The layer, the CSS class and the channel listener all sit behind
  `isDemoOrg`. The listener re-checks before drawing (same rule as
  `events.ts`).
- Test: rendering a page with anchors in a non-demo org produces no ring and
  no label.

### 6. Accessibility and motion

- Ring and wash are decoration: `pointer-events: none`, no focus change,
  `aria-hidden` on the label chip; the toast already announces the cue.
- Label text meets 4.5:1 on its chip; ring meets 3:1 against the page.
- Reduced motion: no pulse, instant scroll, wash kept as a colour change only
  (same rule as `.arrive`).

### 7. Clearing

- A new scene or cue replaces the current highlight.
- A cue highlight fades after about 10 s. A scene spot clears on the first
  click in the app window, or after the same 10 s.
- Esc in the app window, the Clear button in the rail, Reset, and leaving the
  demo org all clear it.

## Constraints

- `docs/ui-conventions.md` and `src/components/ui` primitives; no raw values.
- Copy bilingual EN/DE via the `demo` i18n namespace, Du form, no dashes.
- No changelog entry (Demo Mode). No system map change (no automation change).
- E2E: extend `e2e/demo-mode.spec.ts` to assert the ring lands on the right
  element for scenes 3 and 5, docked and popped out.

## Left to the builder

- Mapping `lapse_offers` booking ids to show date ids: read from the bookings
  the Today query already has, or extend the client's demo_state read. No
  server change either way.
- Exact anchor element per page (which wrapper gets the attribute).
- A unit test that every `spot` in `SEASON_HANDOVER` and `CUE_SPOTS` is a
  registered `DemoAnchor`, and an e2e check that each scene's anchor exists.
