# Inline term explainers

Status: pattern approved by the owner from the mockup (option 2: explain the
word where it stands). Date: 2026-12-04. Size: a small change, Today first.

## Intent

Users meet product words ("at risk", "waiting on answers", "filling on their
own") without a definition in reach. The owner wants an explainer that is
always reachable and keeps the UI clean: the word itself opens a short
definition, with a link to the Help glossary for more. The pattern is for
every page; Today is first.

## Goals

- One control, `<Term term="atRisk">At risk</Term>`, in
  `src/components/help/Term.tsx`.
- The word keeps its look (font, size, colour, case) and gets a dotted
  underline. It is a real button: click, tap, Enter and Space open it; Escape
  closes it; screen readers hear "Explain At risk" / "Erklärung: Gefährdet".
- The popover shows the term's label, a short definition, and "More in Help",
  which goes to `/help#glossary-<term>`; the Help page scrolls to that card
  and focuses it.
- The text comes from the Help glossary (`src/lib/help/glossary.ts`), so a
  rule is written once. An entry may carry a `short` text for the popover;
  without it the full definition is shown.

## Non-goals

- No hover-only behaviour, no tooltip primitive (touch cannot hover).
- No side panel or page-wide glossary drawer (option 1, not picked).
- Pages other than Today come later, one at a time.

## Today

- Header: "filling on their own" / "füllen sich von selbst" (new glossary
  term `fillingOnOwn`).
- At-risk card badge: "At risk" / "Gefährdet".
- Calm card badge: "Waiting on answers" / "Wartet auf Antworten".

Sentences carry the word as `<term>…</term>` inside the translation and
render through `Trans`, so word order stays right in both languages.

## Approaches

| | Approach | Verdict |
|---|---|---|
| A | Inline word opens a popover (option 2) | Picked by the owner |
| B | Explainer panel beside the main list | Rejected: more UI |
| C | Hover tooltip | Rejected: not reachable on touch or keyboard |

## Rules for later pages

`docs/ui-conventions.md` gets one rule: a product word a new user might not
know is wrapped in `<Term>` the first time it appears on a page, and its text
lives in the Help glossary. Help center impact: three glossary entries and
anchors.

## Tests

`Term`: opens on click and on Enter, accessible name, vocabulary filled in,
link target. Help glossary: each card has its anchor. Today: the three words
are explainer buttons.
