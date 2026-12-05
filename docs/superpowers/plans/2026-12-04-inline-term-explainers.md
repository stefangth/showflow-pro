# Inline Term Explainers Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** A `<Term>` control that explains a product word where it stands, used on Today for three words.

**Architecture:** `Term` wraps the existing `Popover` primitive; its text comes from `GLOSSARY` (new optional `short`), labels from `TERMS`, vocabulary through `interpolateVocabulary`. Help glossary cards get `glossary-<term>` anchors; `HelpPage` scrolls to the hash. Today's copy marks words with `<term>` and renders through `Trans`.

**Tech Stack:** React, Radix Popover, react-i18next `Trans`, Vitest.

**Spec:** `docs/superpowers/specs/2026-12-04-inline-term-explainers-design.md`

## Global Constraints

- EN and DE, Du form, no em or en dashes, vocabulary variables, token-only classes.
- Accessible name: en "Explain {{label}}", de "Erklärung: {{label}}" (`common:term.explain`); link: en "More in Help", de "Mehr in der Hilfe" (`common:term.moreInHelp`).
- New term `fillingOnOwn`: en "Filling on its own", de "Füllt sich von selbst".

## Review Focus

1. Inside an `<Eyebrow>` the button keeps uppercase and colour. Pinned by a class check in the Term test.
2. Clicking the term inside a card does not trigger the card's own actions. Pinned: Term stops propagation (test).
3. A `Trans` string missing its `<term>` tag still renders its text. Pinned: Today header test reads the full sentence.
4. Hash for a term with no glossary card does nothing harmful. Pinned in the Help test.
5. German sentence keeps its word order. Pinned by the DE copy in the header test.

### Task 1: Glossary text and anchors
- [ ] Test: `glossary.test.ts` checks `fillingOnOwn`, and `short` on `atRisk`, `waitingOnAnswers`, `fillingOnOwn`; `HelpGlossary` test: every card has `id="glossary-<term>"`.
- [ ] Add `short?: Record<Lang,string>` to `GlossaryEntry`, entries, ids; `HelpPage` scrolls to and focuses `#glossary-*`. Commit `anchor the help glossary`.

### Task 2: `Term`
- [ ] Test (`Term.test.tsx`): button named "Explain At risk"; click and Enter open a dialog with label, short text, vocabulary filled, link to `/help#glossary-atRisk`; click does not bubble.
- [ ] Implement; commit `add inline term explainers`.

### Task 3: Today
- [ ] Tests: header sub has a "Explain Filling on its own" button and the full sentence; at-risk and waiting badges have their buttons.
- [ ] Copy with `<term>` tags (en, de); `Trans` in `TodayHeader`, `AtRiskDateCard`, `WaitingDateCard`; rule in `docs/ui-conventions.md`. Commit `explain today's words where they stand`.

### Task 4: Gates
- [ ] `npx vitest run`, typecheck, lint, demo e2e (Today copy changed). Fresh review.
