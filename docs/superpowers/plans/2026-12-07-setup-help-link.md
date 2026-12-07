# Setup help link Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** A small "Stuck? We'll set it up with you" card at the bottom of the Get running board that opens a prefilled email to contact@showflow.pro, either to book a setup call or to send a sheet for import.

**Architecture:** One new presentational component, `SetupHelpCard`, plus a pure `buildSetupHelpMailto()` helper that builds the two `mailto:` URLs. The board renders the card once, after the phase rows. No dialog, no backend, no new table.

**Tech Stack:** React 18, react-i18next, Vitest + Testing Library.

**Spec (short design, approved with the mockup on 2026-12-07):**
- Card: Lifebuoy icon, title "Stuck? We'll set it up with you", body "Book a short setup call, or send us your sheet and we import it for you.", two outline buttons "Book a setup call" and "Send us your sheet". Both are plain `<a href="mailto:...">` links rendered through `Button asChild`.
- Each email goes to `APP_META.SETUP_HELP_EMAIL` (new constant, `contact@showflow.pro`). `APP_META.SUPPORT_EMAIL` stays `null`: filling it would also switch on the contact line on `SuspendedOrgScreen`, which was not decided.
- Email body names only: the workspace name, the workspace type (`ORG_KIND_LABELS[kind][lang].title`), and the titles of the visible steps that are not done. No user name, no email address, no ids.
- Shown only when: viewer is admin, org is not a demo org (`isDemoOrg`), org is not a sample org (`isSampleOrg`), and the board is not complete. Shown in both board contexts (page and Settings mirror).
- Approaches considered: (a) mailto links, picked: zero backend, the user sees the email before it goes; (b) a small dialog that then opens mailto: one more click for nothing; (c) an in-app form that sends via an edge function: needs a new template, throttling and a public endpoint, too heavy for "cheap".

## Global Constraints

- All copy through `t()` in the `getRunningV3` namespace, EN and DE key for key (`keyParity.test.ts`). German Du-form.
- No em or en dashes, no exclamation marks, no emoji (`copyLint.test.ts`). No bare "artist"/"show" nouns (`vocabularyLint.test.ts`); this copy needs none.
- UI primitives only (`Button`, `lucide-react` icon), token classes only, `text-control` for button text. No raw values (`eslint/ui-conventions.js`).
- The address lives only in `APP_META.SETUP_HELP_EMAIL`.

## Review Focus

1. Org or step names with `&`, `?`, `#`, spaces or umlauts: the mailto must stay a valid URL. Test: subject and body round-trip through `URL` / `decodeURIComponent` unchanged.
2. A board where every remaining step is hidden (dates-source switch): the "steps still open" line must list only visible, not-done steps. Test: a hidden not-done step is not named.
3. Producer viewer on an unfinished board: no card (they can't act on setup alone). Test below.
4. Sample org reached by an admin of a real org: no card. Test below.
5. German UI: email subject/body come out in German. Test: `lang = "de"` gives the German workspace type title.

---

### Task 1: Config constant and mailto builder

**Files:**
- Modify: `src/config/app.config.ts` (`APP_META`, add `SETUP_HELP_EMAIL: 'contact@showflow.pro'` with a one-line doc comment)
- Create: `src/lib/getRunning/setupHelpMailto.ts`
- Test: `src/lib/getRunning/setupHelpMailto.test.ts`

**Interfaces:**
- Produces: `buildSetupHelpMailto(to: string, subject: string, body: string): string`. Returns `mailto:<to>?subject=<enc>&body=<enc>` using `encodeURIComponent` for both (never `URLSearchParams`, which writes spaces as `+` that mail apps show literally).
- Produces: `openStepKeys(model: GetRunningModelV3): GetRunningStepKey[]`, the keys of visible (`visibleSteps`) not-done steps across all phases, in board order. The component turns keys into titles with `t(\`steps.${key}.title\`)`.

- [ ] Step 1: write failing tests: `buildSetupHelpMailto` starts with `mailto:contact@showflow.pro?subject=`; subject `"Setup call: A & B #1"` and body with a newline decode back exactly via `decodeURIComponent`; no `+` in output for a space. `openStepKeys` returns only not-done, not-hidden keys in order (one done, one hidden, two open → the two open).
- [ ] Step 2: `npx vitest run src/lib/getRunning/setupHelpMailto.test.ts`, expect FAIL (module missing).
- [ ] Step 3: implement both functions and the config constant.
- [ ] Step 4: re-run, expect PASS.
- [ ] Step 5: commit `add setup help mailto builder`.

### Task 2: SetupHelpCard component and copy

**Files:**
- Create: `src/components/getRunning/v3/board/SetupHelpCard.tsx`
- Test: `src/components/getRunning/v3/board/SetupHelpCard.test.tsx`
- Modify: `src/i18n/locales/en/getRunningV3.json`, `src/i18n/locales/de/getRunningV3.json` (new `setupHelp` block)

**Interfaces:**
- Consumes: Task 1 functions, `APP_META.SETUP_HELP_EMAIL`, `useAuth()` (`currentOrg`, `hasRole`), `isDemoOrg`, `isSampleOrg`, `useLanguage()`, `ORG_KIND_LABELS`, `DEFAULT_ORG_KIND`.
- Produces: `export function SetupHelpCard({ model }: { model: GetRunningModelV3 }): JSX.Element | null`, root `data-testid="setup-help-card"`.

Copy (EN / DE), keys under `setupHelp`:
- `title`: "Stuck? We'll set it up with you" / "Du hängst fest? Wir richten es mit dir ein"
- `body`: "Book a short setup call, or send us your sheet and we import it for you." / "Buch einen kurzen Einrichtungs-Call, oder schick uns deine Tabelle und wir importieren sie für dich."
- `call`: "Book a setup call" / "Einrichtungs-Call buchen"
- `import`: "Send us your sheet" / "Tabelle schicken"
- `mail.callSubject`: "Setup call: {{org}}" / "Einrichtungs-Call: {{org}}"
- `mail.callIntro`: "Hi Showflow team,\n\nwe would like a short setup call. Two times that suit us:\n\n1.\n2.\n" / "Hallo Showflow Team,\n\nwir hätten gern einen kurzen Einrichtungs-Call. Zwei Zeiten, die uns passen:\n\n1.\n2.\n"
- `mail.importSubject`: "Please import our data: {{org}}" / "Bitte importiert unsere Daten: {{org}}"
- `mail.importIntro`: "Hi Showflow team,\n\nplease import our data for us. Our sheet:\n[attach the file to this email, or paste a link here]\n" / "Hallo Showflow Team,\n\nbitte importiert unsere Daten für uns. Unsere Tabelle:\n[hänge die Datei an diese E-Mail an, oder füge hier einen Link ein]\n"
- `mail.facts`: "Workspace: {{org}}\nWorkspace type: {{kind}}\nSteps still open: {{steps}}" / "Arbeitsbereich: {{org}}\nArt des Arbeitsbereichs: {{kind}}\nNoch offene Schritte: {{steps}}"
- `mail.noSteps`: "none" / "keine"

Body = intro + "\n" + facts. Steps joined with ", ". Card layout as in the mockup: `rounded-card border border-border bg-card px-4 py-3`, flex row that wraps, `LifeBuoy` icon `h-4 w-4 text-muted-foreground`, title `text-control font-semibold`, body `text-xs text-muted-foreground`, two `Button variant="outline" size="sm"` with `asChild` around `<a>`.

- [ ] Step 1: failing tests (mock `useAuth` via `renderWithProviders` options as other board tests do): renders for an admin on an unfinished model; renders nothing for producer, for `is_demo: true`, for `sample_kind: "production"`, and for `model.complete === true`. Call link `href` decodes to subject "Setup call: Aurora & Co" and a body containing "Workspace type: Live production" and "Steps still open: " plus the open step titles; a hidden step title is absent; the decoded body contains no `@` (no user email leaks; the test user has an email set). Import link subject is "Please import our data: Aurora & Co". With German language active, the import body contains "Live-Produktion".
- [ ] Step 2: `npx vitest run src/components/getRunning/v3/board/SetupHelpCard.test.tsx`, expect FAIL.
- [ ] Step 3: implement component and both JSON blocks.
- [ ] Step 4: re-run plus `npx vitest run src/i18n`, expect PASS (key parity, copy lint, vocabulary lint).
- [ ] Step 5: commit `add setup help card to get running`.

### Task 3: Mount on the board, help item, verify

**Files:**
- Modify: `src/components/getRunning/v3/GetRunningBoardV3.tsx` (render `<SetupHelpCard model={model} />` directly after the phase-rows `div`, before the producer footer; only in the main return, not in the loading, nothing-to-set-up or retired early returns)
- Modify: `src/components/getRunning/v3/GetRunningBoardV3.test.tsx` (one test: admin, unfinished board shows `setup-help-card`)
- Modify: `src/lib/help/items.ts` (new item `A2.5`, role admin, stage 2, status `new`, surface "Get running board", updated `2026-12-07`; q "Can someone help us set up?" / "Kann uns jemand beim Einrichten helfen?"; a: "Yes. At the bottom of Get running, the card "Stuck? We'll set it up with you" opens an email to us. Book a short setup call, or send us your sheet and we import it for you." / "Ja. Ganz unten auf Get running öffnet die Karte "Du hängst fest? Wir richten es mit dir ein" eine E-Mail an uns. Buch einen kurzen Einrichtungs-Call, oder schick uns deine Tabelle und wir importieren sie für dich.")

- [ ] Step 1: add the failing board test, run it, expect FAIL.
- [ ] Step 2: mount the card and add the help item; run `npx vitest run src/components/getRunning src/lib/help`, expect PASS.
- [ ] Step 3: `npm run verify:fast`, expect all green.
- [ ] Step 4: commit `mount setup help card, add help item`, push, open PR to `main` with body via `--body-file`. PR notes: "No mini." is not needed (Get running mini unchanged, the card is extra chrome); help center: item A2.5 added; no changelog entry (folded into the next release notes by the owner).
