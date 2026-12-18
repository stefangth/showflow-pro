# Sport workspace type (PR 1) Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Add `sport` as a third workspace type (`org_kind`) with its approved English and German vocabulary, its own starter catalog, and every per-kind German sentence, without changing what production or staffing orgs see.

**Architecture:** Reuse the existing `org_kind` mechanism: one vocabulary table per kind and language in `src/lib/orgKind.ts` (mirrored to the edge), i18next `defaultVariables` swapped by `VocabularyBridge`, and German per-kind sibling keys selected by `$t(ns:path.key_{{kind}})`. The guard tests are generalised from the hard-coded production/staffing pair to `ORG_KINDS`, so they fail until every `_sport` sibling exists. The database accepts `sport` and seeds a sport starter catalog.

**Tech Stack:** React 18, TypeScript, react-i18next 23, Vitest, Supabase Postgres (migrations + pgTAP), Deno edge functions, Playwright.

**Spec:** `docs/superpowers/specs/2026-12-18-sport-workspace-type-design.md`

## Global Constraints

- Production and staffing render byte-identically in EN and DE (Task 2's stability test is the gate).
- Sport behaves like production: backups visible, `QUICK_START.sport` = production's six steps, no automatic "Everyone" team.
- Sport vocabulary, exactly (EN / DE): event(s) / Event(s); game(s) / Spiel(e); contractor(s) / Auftragnehmer; season(s) / Saison(s); roster(s) / Kader; standby(s) / Ersatz, Ersatzleute; role(s) / Rolle(n); contract(s) / Vertrag, Verträge; roleProducer "Game ops" / "Game Ops"; runOfShow "game day rundown" / "Spieltag-Ablauf" (plural "game day rundowns" / "Spieltag-Abläufe").
- DE genders for sport: Event n, Spiel n, Auftragnehmer m, Saison f, Kader m, Ersatz m, Rolle f, Vertrag m, Spieltag-Ablauf m, Game Ops used article-free or as "das Game-Ops-Team".
- New vocab key only `runOfShow` (four forms). Venue, fee and city are unchanged.
- Copy rules: no em/en dashes, no exclamation marks, no emoji, German Du-form.
- Schema changes go through a new migration file; never edit existing migrations or `types.ts` by hand. Never hand-edit a mirror target; run `npm run sync:mirrors`.
- Commits: imperative, lowercase, ≤72 chars, ending with `Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>`.

## Review Focus

1. **German article and noun mismatch under sport** ("der Spiel", "die Kader", "einen Event"): a German sport user reads correct grammar on every screen. Pinned by Task 3's `sportGrammar.test.ts`, run in every German task.
2. **German singular equals plural** ("1 Auftragnehmer" / "3 Auftragnehmer" with a verb that must agree): count sentences read correctly in both forms. Pinned by Task 3's plural render case.
3. **A literal `{{runOfShow}}` or `{{...}}` printed** in emails, PDFs, Help, glossary or minis, which do not go through i18next. Pinned by Task 4's interpolation test over Help, minis and the email and PDF copy maps.
4. **A sport org seeing the theatre sample or the theatre starter catalog**: the sample card stays hidden, a new sport org gets sport roles, and its roster reads "Stammkader" once it chooses German without ever overwriting an admin's own name. Pinned by Task 1 and Task 1b pgTAP assertions.
5. **A code branch keyed on kind that misroutes sport** (`kind !== "staffing"` stays correct; a two-entry lookup would be `undefined`). Pinned by Task 1's typecheck: every kind-keyed map is `Record<OrgKind, ...>`.

---

### Task 1: Registry, database and starter catalog

**Files:**
- Modify: `src/lib/orgKind.ts` (registry block and `QUICK_START`)
- Generated: `supabase/functions/_shared/orgKind.ts` (via `npm run sync:mirrors`)
- Modify: `src/lib/orgKind.test.ts`
- Modify: `src/data/emailTemplates.ts:29`, `src/components/settings/emailTemplates/EmailPreviewPane.tsx:22` (type `kind?: OrgKind`; the preview toggle lists `ORG_KINDS` with `ORG_KIND_LABELS`)
- Create: `supabase/migrations/<timestamp>_sport_org_kind.sql`
- Create: `supabase/tests/sport_org_kind.test.sql`
- Modify: `e2e/org-kind.spec.ts` (`setKind` type → `OrgKind`)

**Interfaces:**
- Produces: `OrgKind = "production" | "staffing" | "sport"`; `ORG_KINDS = ["production", "staffing", "sport"]`; `VocabKey` gains `"runOfShow" | "runsOfShow" | "RunOfShow" | "RunsOfShow"`; `VOCABULARY.sport.{en,de}`; `QUICK_START.sport`. SQL: `organizations.org_kind` accepts `'sport'`; `set_org_kind` and `provision_org` accept `'sport'`; app setting `starter_catalog_template_sport`; `seed_org_starter_catalog(_org)` picks the template by `org_kind`.

- [ ] **Step 1: Write the failing registry tests** in `src/lib/orgKind.test.ts`:
  - `expect(ORG_KINDS).toEqual(["production", "staffing", "sport"])`, `isOrgKind("sport") === true`, `coerceOrgKind("sport") === "sport"`.
  - `VOCABULARY.sport.en` matches `{ show: "event", shows: "events", Show: "Event", Shows: "Events", showDate: "game", showDates: "games", ShowDate: "Game", ShowDates: "Games", artist: "contractor", artists: "contractors", Artist: "Contractor", Artists: "Contractors", production: "season", productions: "seasons", Production: "Season", Productions: "Seasons", cast: "roster", casts: "rosters", Cast: "Roster", Casts: "Rosters", understudy: "standby", understudies: "standbys", Understudy: "Standby", Understudies: "Standbys", skill: "role", skills: "roles", Skill: "Role", Skills: "Roles", hireOrder: "contract", hireOrders: "contracts", HireOrder: "Contract", HireOrders: "Contracts", roleProducer: "Game ops", runOfShow: "game day rundown", runsOfShow: "game day rundowns", RunOfShow: "Game day rundown", RunsOfShow: "Game day rundowns", kind: "sport" }`.
  - `VOCABULARY.sport.de` matches the German column of Global Constraints, with `Understudies: "Ersatzleute"`, `artists/Artists: "Auftragnehmer"`, `casts/Casts: "Kader"`, `RunsOfShow: "Spieltag-Abläufe"`, `kind: "sport"`.
  - The `runOfShow` forms for production and staffing are `run of show / runs of show / Run of show / Runs of show` (EN) and `Ablaufplan / Ablaufpläne / Ablaufplan / Ablaufpläne` (DE).
  - `ORG_KIND_LABELS.sport.en` = `{ title: "Sports", desc: "Games, contractors, rosters and seasons." }`; `.de` = `{ title: "Sport", desc: "Spiele, Auftragnehmer, Kader und Saisons." }`.
  - `QUICK_START.sport` equals `QUICK_START.production`.

- [ ] **Step 2: Run** `npx vitest run src/lib/orgKind.test.ts`. Expected: FAIL on the sport assertions.

- [ ] **Step 3: Implement the registry** in `src/lib/orgKind.ts` (inside the mirror sentinels except `QUICK_START`), then `npm run sync:mirrors`. Change both email preview `kind` types to `OrgKind`, and render the preview toggle options from `ORG_KINDS`.

- [ ] **Step 4: Run** `npx vitest run src/lib/orgKind.test.ts && npm run sync:mirrors:check && npx tsc -p tsconfig.app.json --noEmit && npx tsc -p tsconfig.tools.json --noEmit`. Expected: PASS. Fix every type error by giving sport an explicit entry in a `Record<OrgKind, ...>`; list each in the PR. Note: the i18n guard tests are not yet generalised, so they still pass here.

- [ ] **Step 5: Write the failing pgTAP test** `supabase/tests/sport_org_kind.test.sql`:
  - `update organizations set org_kind = 'sport'` succeeds; `'circus'` throws `23514`.
  - `set_org_kind(org, 'sport')` as an org admin succeeds.
  - `provision_org(..., p_org_kind => 'sport')` creates an org whose `skills` names equal `{Anthem singer, Half time act, MC, DJ, Mascot, Dance team}` and whose casts are exactly one row named `Main roster`.
  - `provision_org(..., p_org_kind => 'staffing')` still gets the eight theatre skills and `Main Cast`.
  - `sample_available('sport', 'en')` returns false.
  - A new sport org with an active artist gets no cast with `auto_kind = 'everyone'`.

- [ ] **Step 6: Run** `supabase test db`. Expected: FAIL on the sport assertions.

- [ ] **Step 7: Write the migration.** It does the following:
  - Widens `organizations_org_kind_check` to `('production','staffing','sport')` and updates its column comment.
  - Re-creates `set_org_kind` and `provision_org` from their bodies in `20261007120000_revert_werkbank_fundament.sql`, with `'sport'` added to the accepted list; keep their grants.
  - Inserts the global `starter_catalog_template_sport` app setting: `{"skills":["Anthem singer","Half time act","MC","DJ","Mascot","Dance team"],"cities":[],"casts":[{"name":"Main roster","description":"Default roster"}]}`.
  - Re-creates `seed_org_starter_catalog` to read `starter_catalog_template_sport` when the org's kind is sport, else `starter_catalog_template`.
  - Adds `starter_catalog_template_sport` to the admin-only branch of the app-setting capability function wherever `starter_catalog_template` is listed (latest: `20260725121149_app_setting_capability_pdf_template_keys.sql`).
  - The seeded roster is "Main roster" for every org: `provision_org` has no language yet. Task 1b renames it to "Stammkader" when the org first chooses German (owner decision, 2026-12-18).

- [ ] **Step 8: Run** `supabase test db` and `deno test --allow-all --node-modules-dir=none supabase/functions/`. Expected: PASS.

- [ ] **Step 9: Commit** `add sport workspace type to registry and database`.

### Task 1b: Rename the starter roster to "Stammkader" when a sport org chooses German

**Files:**
- Create: `supabase/migrations/<timestamp>_sport_starter_roster_de.sql` (timestamp after Task 1's)
- Modify: `supabase/tests/sport_org_kind.test.sql`
- Modify: `docs/system-map.md` and `src/data/systemMap.ts` (one entry for the new trigger, same PR, per the system-map rule)

**Interfaces:**
- Consumes: Task 1's seeded cast `name = 'Main roster'`, `description = 'Default roster'`.
- Produces: trigger function `public.sport_starter_roster_de()`, fired `AFTER INSERT OR UPDATE OF value ON public.app_settings` for `key = 'org_language'`.

Org language is the `app_settings` row `(org_id, key = 'org_language', value)`, written by `setOrgLanguage` in `src/data/settings.ts`.

- [ ] **Step 1: Write the failing pgTAP cases**:
  - A sport org provisioned, then `org_language` set to `"de"`: its cast is named `Stammkader`, with description `Standardkader`.
  - The same org set back to `"en"` and then to `"de"` again: still exactly one cast, still `Stammkader` (idempotent, no duplicate).
  - A sport org whose admin renamed the roster to `A-Team` before choosing German: it stays `A-Team`.
  - A sport org that already has a cast named `Stammkader` next to `Main roster`: nothing is renamed (no unique clash).
  - A production org with a cast named `Main roster` choosing German: no rename.
  - `org_language` set to `"en"`: no rename.
- [ ] **Step 2: Run** `supabase test db`. Expected: FAIL.
- [ ] **Step 3: Write the migration.** The function is `SECURITY DEFINER`, `set search_path = public`. It acts only when `new.org_id is not null` and `new.value = '"de"'::jsonb` and the org's `org_kind = 'sport'`. It runs `update casts set name = 'Stammkader', description = 'Standardkader' where org_id = new.org_id and name = 'Main roster' and description = 'Default roster' and not exists (a cast named 'Stammkader' in that org)`. Attach the trigger `AFTER INSERT OR UPDATE OF value`. Check the sample read-only guard cannot be tripped: sample orgs never get the seeded roster, so the update matches no row there.
- [ ] **Step 4: Run** `supabase test db`. Expected: PASS. Add the system-map entry: trigger `app_settings` org_language → `sport_starter_roster_de` → casts rename → "German starter roster name, sport only, one-shot".
- [ ] **Step 5: Commit** `name the sport starter roster in german`.

### Task 2: Generalise the per-kind guards and pin production and staffing

**Files:**
- Modify: `src/i18n/keyParity.test.ts` (sibling regex and twin check derive from `ORG_KINDS`: a German base key that nests `$t(ns:base_{{kind}})` must have one sibling per kind)
- Modify: `src/i18n/translationCompleteness.test.ts:250-256` (`siblingsOf` returns one key per `ORG_KINDS` entry)
- Modify: `src/i18n/kindVariants.test.ts` (add `add_sport: "Neue Saison"`, `count_sport_one/other: "{{count}} Spiel" / "{{count}} Spiele"`, and a case asserting the sport sibling and `"Deine Saisons"`)
- Create: `src/i18n/vocabularyStable.test.ts`

**Interfaces:**
- Consumes: `ORG_KINDS`, `applyVocabulary(i18n, kind, lang)` from `src/features/i18n/vocabulary.ts`.
- Produces: `vocabularyStable.test.ts`, gated on `VOCAB_DIFF=1`, which **fails** on any difference. For each of production and staffing and each language, it renders every key on `origin/main`, using a fresh i18next instance loaded from `git show origin/main:` locale files and `origin/main`'s `VOCABULARY`. It then renders the same key in the working tree and compares the two.

- [ ] **Step 1:** Make the edits to the three existing tests and write `vocabularyStable.test.ts`.
- [ ] **Step 2: Run** `npx vitest run src/i18n/keyParity.test.ts src/i18n/translationCompleteness.test.ts src/i18n/kindVariants.test.ts`. Expected: keyParity and translationCompleteness FAIL, listing every missing `_sport` sibling (about 300). kindVariants PASSES. Save the failing key list to the gitignored `.superpowers/sport-siblings.txt` for Tasks 5 to 8.
- [ ] **Step 3: Run** `VOCAB_DIFF=1 npx vitest run src/i18n/vocabularyStable.test.ts`. Expected: PASS (nothing changed yet).
- [ ] **Step 4: Commit** `require a german sibling per workspace type` (the red guard tests are intended; Tasks 5 to 8 turn them green. Mark them `it.fails` only if CI must stay green between commits, and remove that in Task 8).

### Task 3: German sport grammar gate

**Files:**
- Create: `src/i18n/sportGrammar.test.ts`

**Interfaces:**
- Produces: `sportGrammar.test.ts`. Under `applyVocabulary(i18n, "sport", "de")`, it renders every German key (count keys with `count` 1 and 3), every Help item, the glossary and every mini (both via `interpolateVocabulary(text, VOCABULARY.sport.de)`). It fails on any rendered string that matches a banned pattern, and it prints the offending key.

- [ ] **Step 1: Write the test** with these banned patterns (case-insensitive, word-bounded):
  - Wrong articles before the neuter nouns: `\b(der|die|den|dem|einen|eine|keine|deine|seine|ihre)\s+(Spiel|Event)\b`.
  - Wrong articles before the masculine nouns: `\b(die|das|eine|keine)\s+(Auftragnehmer|Kader|Vertrag|Ersatz|Spieltag-Ablauf)\b` (exempt `die Auftragnehmer` and `die Kader`, which are valid plurals, when followed by a plural verb: allow `die (Auftragnehmer|Kader)\s+(sind|haben|werden|können|bekommen|sehen)`).
  - Wrong articles before the feminine nouns: `\b(der|den|dem|das|einen|ein|keinen|deinen)\s+(Saison|Rolle)\b`.
  - Wrong dative plural: `\bmit\s+Spiele\b` and `\bin\s+Spiele\b`.
  - A leftover placeholder: `\{\{(?!count|[a-z]+Name|[a-z]+Title)\w+\}\}`.

  Also add one positive case: `i18n.t` of a known count key, for example `bookings` slot count, gives "1 Spiel" and "3 Spiele".
- [ ] **Step 2: Run** `npx vitest run src/i18n/sportGrammar.test.ts`. Expected: FAIL. It prints the current offenders (base keys resolving to a missing `_sport` sibling, and production-gendered German strings).
- [ ] **Step 3: Commit** `add german sport grammar gate`.

### Task 4: Run of show as a vocabulary word

**Files:**
- Modify: English locale files that mention "run of show" (`grep -rli "run of show" src/i18n/locales/en`, 7 namespaces, about 36 mentions)
- Modify: German locale files with "Ablaufplan" forms (about 52 mentions)
- Modify: `src/i18n/vocabularyScan.ts:12,17` (add `runs? of show` to `NOUN`; remove `/\brun of show\b/gi` from `IGNORE`)
- Modify: `src/lib/help/items.ts`, `src/lib/minis/pages/*.ts`, `src/lib/emailTemplates/emailCopy.ts`, `src/lib/hireOrders/pdf/pdfCopy.ts` (only where they name the module)
- Create: `src/features/i18n/runOfShowVocabulary.test.ts`

**Interfaces:**
- Consumes: the `runOfShow` vocab keys from Task 1.

- [ ] **Step 1: Write the failing test** `runOfShowVocabulary.test.ts`:
  - Under sport EN, the run of show page title key (`runOfShow` namespace page title, the nav label in `common.json`, and `bookings.json:171` tab title) renders "Game day rundown".
  - Under production EN it renders "Run of show".
  - Every Help item and mini rendered with `interpolateVocabulary` under all three kinds contains no `{{`.
  - `resolveEmailCopy` and `resolveHireOrderCopy` output under the sport table contains no `{{`.
- [ ] **Step 2: Run it.** Expected: FAIL. Also run `npx vitest run src/i18n/vocabularyLint.test.ts`. Expected: FAIL, listing every bare "run of show".
- [ ] **Step 3: Replace the words in English.** Each user-visible module name becomes `{{runOfShow}}`, `{{runsOfShow}}`, `{{RunOfShow}}` or `{{RunsOfShow}}`, matching case and number. Allowlist with a reason only machine values (keys and identifiers that are not shown).
- [ ] **Step 4: Replace the words in German.**
  - **Bare nouns:** where "Ablaufplan" stands without an article or adjective ending, use the variable.
  - **Articles and adjectives:** where it carries an article or adjective ending, keep the base key and add a `_sport` sibling *only if* the sport sentence differs beyond the noun. Both nouns are masculine, so usually the variable plus the same article is enough.
  - **Genitive -s:** "des Ablaufplans" needs a sibling ("des Spieltag-Ablaufs"), because there is no case form.
- [ ] **Step 5: Run** `npx vitest run src/features/i18n src/i18n/vocabularyLint.test.ts src/i18n/copyLint.test.ts && VOCAB_DIFF=1 npx vitest run src/i18n/vocabularyStable.test.ts`. Expected: PASS, with zero stability differences.
- [ ] **Step 6: Commit** `name the run of show module through the vocabulary`.

### Tasks 5 to 8: German `_sport` siblings, one batch per task

Each task adds a `_sport` sibling (and `_sport_one` / `_sport_other` for plurals) for every `_staffing` sibling in its files. Each sibling is written for the sport genders in Global Constraints, carries the same runtime placeholders as its `_production` twin, and no vocabulary variable.

| Task | Files (`src/i18n/locales/de/`) | Siblings |
|---|---|---|
| 5 | `showsDetail.json` | 69 |
| 6 | `onboarding.json`, `getRunning.json`, `getRunningV3.json`, `quickStart.json` | 91 |
| 7 | `hireOrdersPages.json`, `bookings.json`, `bookingCopy.json`, `today.json`, `productions.json`, `settingsCastsCoverage.json`, `settingsSkills.json` | 85 |
| 8 | `artists.json`, `availability.json`, `dashboard.json`, `chats.json`, `settingsBookingFlow.json`, `settingsAirtable.json`, `runOfShow.json`, `common.json`, `help.json` | 35 |

Per task:
- [ ] **Step 1: Run** `npx vitest run src/i18n/keyParity.test.ts src/i18n/translationCompleteness.test.ts src/i18n/sportGrammar.test.ts`. Expected: FAIL, listing this batch's missing keys among others.
- [ ] **Step 2: Add the siblings** for this batch's files.
- [ ] **Step 3: Run the same command.** Expected: no failures left for this batch's namespaces. Then run `npx vitest run src/i18n` for copyLint and Du-form. Expected: PASS.
- [ ] **Step 4: Commit** `add german sport wording for <namespaces>`.

**Task 8 extra steps:**
- [ ] German strings in Help, glossary (`src/i18n/terms.ts`) and minis that `sportGrammar` still flags: reword them article-free so they read correctly under all three kinds. Then re-run the stability test (production and staffing must not change; where rewording would change them, the sentence moves to a kind-specific variant using the existing `byKind` pattern if present, else stays and is listed in the PR for the owner).
- [ ] Remove any `it.fails` added in Task 2. Run `npx vitest run src/i18n src/lib src/features`. Expected: all PASS, including keyParity, translationCompleteness and sportGrammar.
- [ ] Commit `finish german sport wording`.

### Task 9: Sport in the UI, end to end, and release

**Files:**
- Modify: `e2e/org-kind.spec.ts` (new test: admin switches to Sports in Settings; the sidebar reads "Games & Bookings", "Seasons", "Contractors"; restore production)
- Modify: `src/lib/help/items.ts` (one EN + DE item: "Choosing the Sports workspace type", Du-form, vocabulary-neutral)
- Modify: `public/changelog.md`, regenerate `public/changelog.json` with `deno run --allow-read --allow-write scripts/changelog-to-json.ts`
- Modify: `package.json` version and `APP_META.VERSION` in `src/config/app.config.ts` (next minor after the current `2.0.0` on the merge day, folded into a same-day release if one exists)
- Check: `docs/system-map.md` + `src/data/systemMap.ts`. If provisioning or starter-catalog seeding is mapped, note the per-kind template; if not, no change.

- [ ] **Step 1: Write the e2e test.** Run `npx playwright test --config=e2e/playwright.config.ts e2e/org-kind.spec.ts` against the local stack (`npm run local:up`). Expected: FAIL only if a sidebar label is wrong, else PASS. Fix any label.
- [ ] **Step 2:** Add the Help item and the changelog entry:
  > `- **Sports workspace type** — Pick Sports in Settings and ShowFlow talks about games, contractors, rosters and seasons, and calls the run of show your game day rundown.`

  (Use a colon in place of the dash if the changelog lint flags it; the house form is `- **Title** — description`.)
- [ ] **Step 3: Run** `npm run verify:fast` and `VOCAB_DIFF=1 npx vitest run src/i18n/vocabularyStable.test.ts`. Expected: all green; zero stability differences.
- [ ] **Step 4: Visual check.** Start `npm run dev` on the local stack, switch an org to Sports and screenshot the sidebar, Shows & Bookings, a date page and the run of show in EN and DE for the PR description.
- [ ] **Step 5: Commit** `add sports workspace type release notes and e2e`.
