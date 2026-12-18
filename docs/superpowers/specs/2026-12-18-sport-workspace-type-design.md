# Sport workspace type: design

**Date:** 2026-12-18 · **Status:** approved by the owner, 2026-12-18 (including the calls after the builder check).
**Builds on:** `2026-09-14-org-kind-workspace-type-design.md` (the `org_kind` mechanism) and
`2026-12-03-shared-sample-workspace-design.md` (shared read-only sample orgs).
**Source of the words:** the landing-page repo, `showflow-pro.landingpage/docs/industry-vocabulary.md`
(16 Dec 2026). That doc lists what the marketing site now promises in three industries: Theatre,
Staffing and Sports.

## Intent

The marketing site now has a full Sports version (`/features?for=sports`): game days,
contractors, rosters, arenas, a game day rundown. A sports customer who signs up today lands in
an app that talks about shows, artists and casts. The owner wants the app to offer the same words
the site promises, so a sports customer finds their own language inside the product.

Success: an org set to **Sport** reads, in English and German, like it was built for game
presentation teams. Its sample workspace shows a believable sports season. Production and
staffing orgs see no change at all.

## Decisions (owner, 2026-12-18)

| Question | Decision |
|---|---|
| Scope | Add a third workspace type `sport`. **Staffing stays exactly as it is**, even where the landing doc uses different staffing words (Crew member, Crew pool, Job). |
| Approach | A full third `org_kind`, the same pattern as `staffing`. Not a "sports words" switch on top of production. |
| Sample workspaces | Yes: two new shared read-only sample orgs, sport EN and sport DE. |
| Delivery | Two PRs. PR 1: the type, all copy (EN + DE), emails, hire-order PDFs. PR 2: the two sport sample workspaces. |
| Words | The table below, approved as shown. |

## Sport vocabulary (approved)

| App concept (vocab key) | Production today | Sport EN | Sport DE | DE gender |
|---|---|---|---|---|
| `show` (what a date belongs to) | show | event | Event | n |
| `showDate` (the booked thing) | date | game | Spiel | n |
| `artist` | artist | contractor | Auftragnehmer | m |
| `production` (catalog group) | production | season | Saison | f |
| `cast` | cast | roster | Kader | m |
| `understudy` | understudy | standby | Ersatz | m |
| `skill` | skill | role | Rolle | f |
| `hireOrder` | contract | contract | Vertrag | m |
| `roleProducer` | Production Team | Game ops | Spielleitungsteam | n (owner decision 2026-12-18; replaces "Game Ops") |
| `runOfShow` (new key, module name) | run of show | game day rundown | Spieltag-Ablauf | m |

Plurals: events, games, contractors, seasons, rosters, standbys, roles, contracts /
Events, Spiele, Auftragnehmer, Saisons, Kader, Ersatzleute, Rollen, Verträge.
German plural "Auftragnehmer" equals the singular; "Kader" too. Sentences that count must
still read correctly (`{{count}} Auftragnehmer`).

Two deliberate departures from the landing doc, approved by the owner:
- The catalog menu is **Seasons**, not "Rosters", because "roster" already means the group of
  eligible people.
- **Skills become "roles"** ("Anthem singer", "Half time"). The doc does not name skills.

## Goals

- `sport` is a valid workspace type everywhere one can be chosen: Platform → New organization,
  Platform → Organizations edit, Settings → Organization, Get running.
- Every vocabulary-driven string renders the sport words for a sport org, in EN and DE,
  including emails, the hire-order PDF, Help, the glossary, page minis and role labels.
- The run of show module is called "Game day rundown" for sport orgs.
- PR 2: a sport org's Get running sample entry opens a sport sample in the visitor's language.

## Non-goals

- No change to staffing words or behaviour. Aligning staffing with the landing doc is a
  separate, later decision.
- No change to production rendering. Production must stay byte-identical
  (`VOCAB_DIFF=1 npx vitest run src/i18n/vocabularyDiff.test.ts`).
- No new vocabulary keys beyond `runOfShow`. In particular **venue stays "venue"** for sport
  (the landing doc says "arena"); "Fee" stays "Fee". Adding `venue` is a later, separate step.
- No per-slot job labels ("Anthem", "Half time" as slot badges). That is open question 1 in the
  landing doc and is not decided.
- No behaviour change per kind beyond what is listed under Behaviour.
- No marketing-site changes.

## Anti-goals

- A production or staffing org must never see a sport word, and vice versa.
- No German sentence may render with a wrong article or case for the sport nouns
  (for example "der Spiel", "mit Spiele").
- No email or PDF may print a literal `{{...}}` placeholder.
- No dashes, exclamation marks or emoji in copy; German is Du-form (existing lint gates).

## Behaviour

Sport behaves like **production**, not staffing:
- Backup (understudy/standby) controls stay visible, as for production.
- Quick start steps are the production list (`QUICK_START.sport` = production's six steps,
  including `main_cast` "pick your main roster").
- Sport orgs do **not** get the automatic "Everyone" team; that trigger stays
  `org_kind = 'staffing'` only (`everyone_team_guards` migration and `EveryoneNote`).
- Every place that branches on `staffing` today keeps its current behaviour for sport by
  falling into the production branch. The builder lists each branch in the PR.

## Approaches considered

1. **Full third `org_kind` (chosen).** Same mechanism as staffing: a vocabulary table per
   language, German per-kind sibling sentences, its own samples. Most work, but it reuses a
   proven pattern and every existing guard test (key parity, vocab lint, kind variants,
   translation completeness) covers sport automatically once it is in `ORG_KINDS`.
2. **Sport as a word overlay on production** (a flag, no new kind). Looks cheaper, but German
   still needs its own sentences for the different noun genders, and samples, emails and PDFs
   would each need a second switch. Same work, messier model. Rejected.

## How it is built

### PR 1: the type and all copy

**Database (migration).**
- Add `'sport'` to the allowed workspace types: the `organizations_org_kind_check` constraint
  (last set by `20261007120000_revert_werkbank_fundament.sql`), and whatever the
  `set_org_kind` RPC and `provision-org` validate against.
- Do **not** yet widen `organizations_sample_kind_check`; that is PR 2.
- Regenerate types if any signature changes; `npm run sync:mirrors`.

**Starter catalog for new sport orgs (owner decision (a)).** Today every new org, of any
kind, is seeded from one platform template (`starter_catalog_template`: eight theatre skills
and a "Main Cast" cast) by `seed_org_starter_catalog`. Sport gets its own template: roles
Anthem singer, Half time act, MC, DJ, Mascot, Dance team; one roster "Main roster"
(a German-language org gets "Stammkader"; role names stay as listed, they are proper role
names the org edits freely). `seed_org_starter_catalog` picks the template by the org's kind,
so production and staffing keep today's template unchanged. Only new orgs are seeded;
switching an existing org to Sport does not add or remove catalog rows.
The German name comes from the `sport_starter_roster_de` trigger, which fires when the
org's `org_language` setting is written as "de". `provision_org` takes no language and
always seeds "Main roster", so a new org is English until an admin first chooses German;
that write renames the untouched seeded roster. An admin who already renamed or edited it
keeps their own name.

**Registry (`src/lib/orgKind.ts`, mirrored to `_shared/orgKind.ts`).**
- `OrgKind` gains `"sport"`; `ORG_KINDS`, `isOrgKind`, `ORG_KIND_LABELS`
  (EN "Sports" / "Games, contractors, rosters and seasons."; DE "Sport" /
  "Spiele, Auftragnehmer, Kader und Saisons."), `VOCABULARY.sport.{en,de}`,
  `QUICK_START.sport`.
- New vocab key `runOfShow` / `runsOfShow` / `RunOfShow` / `RunsOfShow` in every table.
  Production and staffing values are today's words exactly (EN "run of show",
  DE "Ablaufplan"), so their rendering does not change.

**Copy.**
- English: the module name becomes `{{runOfShow}}` (and forms) wherever it is user-visible
  (about 36 places in 7 namespaces). Everything else already uses vocab variables.
- German: every base key whose value is `$t(ns:path.key_{{kind}})` (about 300, listed by
  `grep _staffing src/i18n/locales/de`) gets a `key_sport` sibling, written for the sport
  genders above. German run of show mentions (about 52) that need an article become per-kind
  siblings too.
- Help, glossary, minis: they substitute with `interpolateVocabulary`. Any German string there
  that only works for production genders gets a sport-safe rewording.
- `TERMS` / `termLabel` and `roleLabel` / `roleDescription` pick up sport through the table.
- Emails (`emailCopy.ts`) and hire-order PDF (`pdfCopy.ts`) read the table already; check
  their German sentences render correctly under sport. The email preview's kind toggle
  (`src/data/emailTemplates.ts`, `EmailPreviewPane`) gains `sport`.
- Noun scanner gains "run of show" as a counted noun so a bare mention fails CI.

**Tests (test-first).** Registry key-parity test covers sport; `kindVariants` and
`translationCompleteness` fail until every `_sport` sibling exists; a render test per changed
surface asserts sport words; `vocabularyDiff` proves production unchanged; an e2e or component
check that a sport org's sidebar reads Games & Bookings / Seasons / Contractors.

**Release.** No changelog entry or version bump (part of 2.0.0, owner 2026-12-18). Help center: add a line on choosing the Sports workspace type (EN + DE).

### PR 2: sport sample workspaces

- Widen `organizations_sample_kind_check` to include `sport`; `SampleKind` in
  `_shared/sample.ts` gains `sport` with `en` and `de` entries.
- A `seed_sport_sample` migration, modelled on `seed_staffing_sample`: one season of home games
  at an arena, events such as League game and Derby night, rosters (Anthem, Half time,
  Mascot), contractors with synthetic names and `@example.com` addresses, standbys, a game day
  rundown per game (Pregame, Intros, Game; cue columns PA, Light, Board), some offers out,
  some games fully booked, contracts. Dates derive from "today" like the other samples.
- `reseed_sample_org` handles `sport`; the nightly `sample-reseed` cron picks the two new orgs
  up through `sample-ops`.
- Get running's sample entry routes a sport org to the sport sample in its language.
- `sample_readonly_guard` pgTAP and the sample e2e cover the new orgs.

## Calls made after the builder check (Claude, for the owner to check)

- **Who may pick Sport:** the same people who pick a workspace type today (super-admin at
  provisioning and in Platform; org admins in Settings and Get running). `set_org_kind` and
  `provision_org` both widen their accepted list to include `sport`.
- **Sample entry between PR 1 and PR 2:** for a sport org the Get running sample entry is
  **hidden** in PR 1. Falling back to the production sample would show a sport customer
  shows and artists. PR 2 turns it on.
- **Run of show in German:** production, staffing ("Ablaufplan") and sport ("Spieltag-Ablauf")
  are all masculine, so a German sentence gets a `_sport` sibling only where the wording
  actually differs, not for every mention. No new case forms.
- **Production byte-identical:** the builder confirms `vocabularyDiff` covers the namespaces
  touched by the `runOfShow` rewrite and extends it if not.
- **Branches on kind:** every check on `'staffing'`, every `!== 'production'` check and every
  lookup keyed by kind is reviewed. Where kinds are keyed, use an exhaustive
  `Record<OrgKind, ...>` so TypeScript forces a choice for sport. Each is listed in the PR.
- **event vs game:** the table is the source of truth (`show` = event, `showDate` = game).
  Existing copy already uses the keys for those meanings; the builder fixes any string that
  reads wrong under sport.
- **Same singular and plural in German** (Auftragnehmer, Kader): no new mechanism; a sentence
  that reads wrong gets reworded or a sibling.
- **Release:** no changelog entry and no version bump; owner decision 2026-12-18: this ships as part of 2.0.0.

## Left to the builder

- Exact German sibling wording, reviewed by the owner at PR time (as for staffing).
- Whether a given German sentence is reworded article-free or gets a sibling.
- Sample data details (names, count of games, which are at risk), within the anti-goals.
- The list of `staffing` branches and confirming each falls through to production for sport.
