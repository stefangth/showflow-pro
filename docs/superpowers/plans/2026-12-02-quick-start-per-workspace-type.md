# Quick Start per Workspace Type Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** A "Quick start" card on `/get-running` that takes a new org to its first ask in 5 steps (staffing, with an automatic "Everyone" team) or 6 steps (production, with a named main cast).

**Architecture:** The database owns the "Everyone" team and its add-only sync (triggers), plus a `create_main_cast` RPC. A pure model composes the per-kind step list and done-rules from a registry entry in `orgKind.ts`. A hook reads the inputs; the card and wizard reuse existing step bodies inside a generalised `WizardShell`, with three new bodies (Everyone note, Main cast, Send first ask).

**Tech Stack:** Postgres + pgTAP, Supabase JS, React 18 + React Query v5, react-i18next, Vitest + Testing Library, Playwright.

**Spec:** `docs/superpowers/specs/2026-12-02-quick-start-per-workspace-type-design.md`

## Global Constraints

- Card visibility: admin, or producer with **all** of `manage_productions`, `manage_show_dates`, `manage_casts`, `run_offer_engine`; org has `booking_flow` entitlement; not `is_demo`; step 6 not done (or done and the "First ask sent" message not yet closed).
- Step 6 proof = ≥ 1 `bookings` row or ≥ 1 `booking_audit_log` row for the org (same as the funnel's "First ask sent").
- Target date = earliest non-cancelled `show_dates` row dated today or later (Europe/Berlin, `berlinDateKey`) with `city_id` and `session_1` set.
- Everyone sync only adds rows, only while `casts.auto_sync = true` and `organizations.org_kind = 'staffing'`. It never updates or deletes.
- Sync stops (`auto_sync := false`) only on "Stop adding new people automatically" or a kind change away from staffing. Never turned back on automatically.
- Everyone is created only for staffing orgs with no casts; backfill only for staffing orgs with no casts **and** no `bookings`/`booking_audit_log` rows.
- `create_main_cast` never changes existing `cast_city_priority` rows; it inserts priority 1 only where a city has none.
- Every new security-definer function: `set search_path = public`, explicit role check raising `42501`, `revoke all … from public, anon`, `grant execute … to authenticated, service_role`.
- All copy through `t()`, EN + DE key parity, Du, vocabulary variables (`{{cast}}`, `{{artists}}`, `{{showDate}}`, …), no em/en dashes, no exclamation marks. No raw colours or arbitrary values (`eslint/ui-conventions.js`).
- What-happens-next wording comes from the booking-flow narration in `src/lib/bookingFlow.ts`; no hardcoded hours or "first N win".
- Do not regenerate `types.ts` (local CLI rewrites the whole file; see PR #396). New columns and RPCs are read through explicit row interfaces cast once in `src/data/**`, and RPCs are called as `"name" as never`, like `get_cron_health`.
- Stored cast name is `'Everyone'`; the UI shows `t("quickStart:everyone.name")` whenever `auto_kind = 'everyone'` and `name = 'Everyone'` (not renamed).

## Review Focus

1. **People arriving by bulk import** (`bulk_import_artists`, set-based insert): every new active artist joins Everyone, none twice. Test in Task 1 (pgTAP calls the RPC).
2. **An agency that ranked its own team first in a city, then adds staff and a new city**: its ranking is unchanged, new staff join Everyone, the new city gets Everyone first. Test in Task 1.
3. **A cancelled or past date, or one without a time**, is never the target date even when it is the earliest row. Test in Task 3.
4. **Dry run finds nobody** (everyone blocked, or no tier-1 cast in the city): "Send the ask" is disabled with the engine's reason and a fix link, never a no-op. Test in Task 6.
5. **Kind switches**: production → staffing with existing casts creates no Everyone; staffing → production turns `auto_sync` off. Test in Task 1.

---

## File structure

| File | Responsibility |
|---|---|
| `supabase/migrations/<ts>_everyone_team.sql` (via `supabase migration new everyone_team`) | `casts.auto_kind`/`auto_sync`, `ensure_everyone_team`, sync triggers, kind-change trigger, `set_everyone_manual`, backfill |
| `supabase/migrations/<ts>_create_main_cast.sql` | `create_main_cast` RPC |
| `supabase/tests/db/everyone_team.sql`, `supabase/tests/db/create_main_cast.sql` | pgTAP |
| `src/lib/orgKind.ts` | `QUICK_START` registry, **outside** the mirrored sentinel block |
| `src/lib/getRunning/quickStart.ts` (+ test) | Pure model: target date, per-step done, next step |
| `src/data/quickStart.ts` (+ test) | `fetchQuickStartInput`, `createMainCast`, `setEveryoneManual`, `fetchCastAutoFlags` |
| `src/hooks/useQuickStart.ts` | Query + visibility rules |
| `src/components/getRunning/v3/WizardShell.tsx` | Generalised over step keys and i18n namespace |
| `src/components/getRunning/quickStart/*` | `QuickStartCard`, `QuickStartWizard`, `EveryoneNote`, `MainCastStep`, `SendFirstAskStep`, `AutomaticCastPill` |
| `src/i18n/locales/{en,de}/quickStart.json` | New namespace |
| `src/components/settings/castsCoverage/*`, `src/components/shows/date/CockpitCastList.tsx`, coverage step body | "Automatic" pill, manual switch, suggestion |
| `src/lib/help/items.ts`, `docs/system-map.md`, `src/data/systemMap.ts` | Help + automation map |
| `e2e/quick-start.spec.ts` | One flow per kind |

---

### Task 1: The "Everyone" team in the database

**Files:** Create the `everyone_team` migration and `supabase/tests/db/everyone_team.sql`.

**Interfaces:**
- Produces: columns `casts.auto_kind text null check (auto_kind in ('everyone'))`, `casts.auto_sync boolean not null default false`, a partial unique index allowing one Everyone per org (`(org_id) where auto_kind = 'everyone'`); `public.ensure_everyone_team(p_org uuid) returns uuid` (security definer, internal: no grant to `authenticated`); `public.set_everyone_manual(p_org uuid) returns void` (admin, or producer with `manage_casts`); triggers on `artists` (after insert, after update of `status`), `cities` (after insert), `organizations` (after update of `org_kind`).

- [ ] **Step 1: Write the failing pgTAP test** (copy seeding and `pg_temp.act_as` from `supabase/tests/db/platform_onboarding_milestones.sql`). Each case is its own assertion:
  - staffing org, first active artist inserted → one cast with `auto_kind='everyone'`, `auto_sync` true, name `'Everyone'`, the artist a member, priority 1 in each existing city;
  - second active artist → member; still exactly one Everyone;
  - artist inserted `inactive` → not a member; then updated to `active` → member;
  - member set to `inactive` → still a member;
  - `bulk_import_artists` with 3 rows → 3 new members, no duplicates;
  - new city → Everyone priority 1 there;
  - agency cast created, ranked priority 1 in city X, Everyone moved to 2 → then a new artist and new city Y: X unchanged (agency 1, Everyone 2), the artist joins Everyone, Y has Everyone at 1, `auto_sync` still true;
  - `set_everyone_manual` as admin → `auto_sync` false; the next artist is not added; outsider → `42501`;
  - staffing → production kind change → `auto_sync` false;
  - production org first artist → no Everyone; production org with a cast switched to staffing, then a new artist → no Everyone;
  - staffing org that already has a cast, first artist → no Everyone.
- [ ] **Step 2:** `supabase test db supabase/tests/db/everyone_team.sql` → FAIL (column `auto_kind` does not exist).
- [ ] **Step 3: Write the migration.** Every sync insert is guarded (`where not exists` / `on conflict do nothing`), respecting `UNIQUE (city_id, priority)` and `cast_members` uniqueness. Triggers act only when the org is `staffing` and its Everyone has `auto_sync`. `ensure_everyone_team` creates nothing when the org has any cast. Backfill at the end: each staffing org with active artists, no casts, no `bookings` and no `booking_audit_log` rows → `ensure_everyone_team`, then add all active artists. Header comment states the add-only rule.
- [ ] **Step 4:** apply (`supabase migration up --local`), rerun → PASS; `supabase test db` full suite → only the five known local-state failures (PR #396 notes).
- [ ] **Step 5: Commit** `add automatic everyone team for staffing orgs`.

---

### Task 2: `create_main_cast` RPC

**Files:** Create the `create_main_cast` migration and `supabase/tests/db/create_main_cast.sql`.

**Interfaces:**
- Produces: `public.create_main_cast(p_org uuid, p_name text, p_artist_ids uuid[]) returns uuid` (the new cast id).

- [ ] **Step 1: Failing pgTAP:** admin creates "Main cast" with 2 artists → cast + 2 members; priority 1 in every city without one; a city whose priority 1 is another cast keeps it and gets no new row; producer without `manage_casts` → `42501`; outsider → `42501`; an artist from another org → `22023`; empty `p_artist_ids` → `22023`; blank `p_name` → `22023`.
- [ ] **Step 2:** run → FAIL.
- [ ] **Step 3:** write the function. Reuse the capability check that existing cast writes use (find it in the casts RLS policies or RPCs and call the same helper).
- [ ] **Step 4:** run → PASS.
- [ ] **Step 5: Commit** `add create main cast rpc`.

---

### Task 3: Pure model

**Files:** Modify `src/lib/orgKind.ts` (after the mirror's closing sentinel); create `src/lib/getRunning/quickStart.ts` + `.test.ts`.

**Interfaces:**
- Produces:
  ```ts
  export type QuickStartStepKey = "first_catalog" | "first_date" | "parts" | "people" | "main_cast" | "send";
  export const QUICK_START: Record<OrgKind, readonly QuickStartStepKey[]>;
  // staffing:   first_catalog, first_date, parts, people, send
  // production: first_catalog, first_date, parts, people, main_cast, send
  export interface QuickStartDate { id: string; showId: string; date: string; cityId: string | null; session1: string | null; status: string }
  export interface QuickStartInput {
    kind: OrgKind;
    activeShowIds: string[];
    dates: QuickStartDate[];                 // date >= today, any status
    showMainSlots: Record<string, number | null>;
    activeArtistCount: number;
    tier1StaffedCityIds: string[];           // cities whose priority-1 cast has >= 1 active member
    anyAskSent: boolean;
  }
  export interface QuickStartModel {
    steps: { key: QuickStartStepKey; done: boolean }[];
    targetDate: QuickStartDate | null;
    nextStep: QuickStartStepKey | null;       // null when all done
    firstAskSent: boolean;
  }
  export function pickTargetDate(dates: QuickStartDate[], today: string): QuickStartDate | null;
  export function composeQuickStart(input: QuickStartInput, today: string): QuickStartModel;
  ```
- [ ] **Step 1: Failing tests:** `pickTargetDate` skips cancelled, past (`date < today`), no city and no `session1`, and picks the earliest remaining (today counts); `composeQuickStart` done-rules per the spec table (`parts` uses the **target date's** show and needs `>= 1`; `main_cast` done when the target date's city is in `tier1StaffedCityIds`; `send` = `anyAskSent`; `first_date` = a target date exists; `first_catalog` = any active show; `people` = `activeArtistCount >= 1`); the staffing list has no `main_cast`; `nextStep` is the first not-done step; all done → `null`.
- [ ] **Step 2:** `npx vitest run src/lib/getRunning/quickStart.test.ts` → FAIL.
- [ ] **Step 3:** implement.
- [ ] **Step 4:** → PASS.
- [ ] **Step 5: Commit** `add quick start model`.

---

### Task 4: Data access and hook

**Files:** Create `src/data/quickStart.ts` + `.test.ts`, `src/hooks/useQuickStart.ts`.

**Interfaces:**
- Consumes: Task 3 types; Task 1 `set_everyone_manual`; Task 2 `create_main_cast`.
- Produces:
  ```ts
  fetchQuickStartInput(client, args: { orgId: string; kind: OrgKind; today: string }): Promise<QuickStartInput>
  createMainCast(client, args: { orgId: string; name: string; artistIds: string[] }): Promise<string>
  setEveryoneManual(client, args: { orgId: string }): Promise<void>
  export interface CastAutoRow { id: string; auto_kind: "everyone" | null; auto_sync: boolean }
  fetchCastAutoFlags(client, args: { orgId: string }): Promise<CastAutoRow[]>
  useQuickStart(): { model: QuickStartModel | null; visible: boolean; isLoading: boolean; dismiss: () => void }
  ```
  Query keys `["quick-start", orgId]` and `["casts", "auto", orgId]`. Mutations invalidate the `["quick-start"]` and `["casts"]` prefixes plus the board's own key (read it from `useGetRunningV3`).
- [ ] **Step 1: Failing tests** (`supabaseFake`): each fetch reads the expected tables filtered by `org_id` and maps to `QuickStartInput`; `anyAskSent` is true from one `booking_audit_log` row with no bookings; RPC wrappers pass args and rethrow errors.
- [ ] **Steps 2–4:** FAIL, implement, PASS. `visible` implements the Global Constraints card rule with `useCan`, `useEntitlements` (gate on `!isLoading`), `currentOrg.is_demo` and `useRailDismissed("quick-start", orgId)`.
- [ ] **Step 5: Commit** `add quick start data and hook`.

---

### Task 5: Generalise `WizardShell`

**Files:** Modify `src/components/getRunning/v3/WizardShell.tsx` and its test.

**Interfaces:**
- Produces: `WizardShell<K extends string>` with `steps: { key: K; done: boolean; block?: StepBlock; hidden?: boolean }[]`, `activeKey: K`, `onSelectStep(key: K)`, `phaseKey: GetRunningPhaseKey | "quick_start"`, and optional `i18nNs?: string` (default `"getRunningV3"`) used for its `wizard.*`, `phases.*`, `body.<key>.*` and `guide.<key>.*` keys. `"quick_start"` renders no phase number pill.
- [ ] **Step 1:** add a failing test rendering `phaseKey="quick_start"`, `i18nNs="quickStart"` and a 2-step list: heading from `quickStart:body.<key>.heading`, no phase pill, counter "Step 1 of 2".
- [ ] **Steps 2–4:** FAIL, implement, PASS; every existing `WizardShell` and `GetRunningBoardV3*` test still passes unchanged.
- [ ] **Step 5: Commit** `generalise wizard shell for the quick start`.

---

### Task 6: Quick start card, wizard and new steps

**Files:** Create `src/components/getRunning/quickStart/{QuickStartCard,QuickStartWizard,EveryoneNote,MainCastStep,SendFirstAskStep}.tsx` + tests; `src/i18n/locales/{en,de}/quickStart.json` (register the namespace like `getRunningV3`); modify `src/components/getRunning/v3/GetRunningBoardV3.tsx` (card above the board in `context="page"` only; the board heading reads "Everything else" while the card is visible).

**Interfaces:**
- Consumes: Tasks 3 to 5.
- Step bodies: `first_catalog` → `ProductionsStep`; `first_date` → a button opening `ShowDateFormDialog` (`mode="create"`, city creatable in place) plus a line that a time and a city are needed; `parts` → `SlotsStep`; `people` → `PeoplePanelBody` + `EveryoneNote` (staffing only); `main_cast` → `MainCastStep`; `send` → `SendFirstAskStep`.
- Copy keys under `quickStart:`: `card.*`, `everyone.*` (name, note, nudge, link, pill, tooltip), `mainCast.*`, `send.*`, `sent.*`, `body.<key>.*`, `guide.<key>.*`. Text per the spec's "Explained where it appears" and the approved mockup.
- [ ] **Step 1: Failing tests:**
  - the card is hidden when `visible` is false; reads "Send your first ask in 5 steps" for staffing and "in 6 steps" for production; chips mirror `steps`; Continue opens the wizard at `nextStep`;
  - `EveryoneNote` renders only for staffing and contains the localised Everyone name and the "ranked first in every city" sentence;
  - `MainCastStep`: name pre-filled from the vocabulary; Continue disabled with no member ticked; calls `createMainCast` with the ticked ids; shows "Already set: <name>" when `main_cast` is done;
  - `SendFirstAskStep`: shows the target date's facts, the tier-1 cast name and its active member count; runs `dryRunOfferTier` first; with 0 candidates the button is disabled and the engine's message and a fix link render; "Send the ask" calls `openOfferTier({ showDateId, tier: 1 })`; an error shows `toast.error` and the step stays not done; "Not yet" closes the wizard;
  - after `firstAskSent`: the card shows "First ask sent" with a Today link and a close button that calls `dismiss`;
  - `keyParity` and `copyLint` pass with the new namespace.
- [ ] **Steps 2–4:** FAIL, implement, PASS; `npx eslint --max-warnings 0` on the new files.
- [ ] **Step 5: Commit** `add quick start card and steps`.

---

### Task 7: "Automatic" label, manual switch, coverage suggestion

**Files:** Create `src/components/getRunning/quickStart/AutomaticCastPill.tsx` (+ test); modify the casts list under `src/components/settings/castsCoverage/`, `src/components/shows/date/CockpitCastList.tsx`, and the board's coverage step body (registered under key `coverage` in `stepRegistryV3`).

**Interfaces:**
- Consumes: `fetchCastAutoFlags`, `setEveryoneManual` (Task 4).
- Produces: `AutomaticCastPill({ autoSync }: { autoSync: boolean })` → `StatusPill tone="accent"` "Automatic" with the tooltip; renders nothing when false.
- [ ] **Step 1: Failing tests:** the pill appears next to Everyone in the settings list and the cockpit while `auto_sync`; the settings row menu offers "Stop adding new people automatically" with a confirm dialog, then calls `setEveryoneManual`; the coverage step shows the "Set up your own {{casts}}" suggestion first for a staffing org whose Everyone is automatic, and can still open the matrix; Everyone shows its localised name when not renamed.
- [ ] **Steps 2–4:** FAIL, implement, PASS.
- [ ] **Step 5: Commit** `label the automatic everyone team`.

---

### Task 8: Help, system map, end-to-end, verify

**Files:** `src/lib/help/items.ts`, `docs/system-map.md`, `src/data/systemMap.ts`, `e2e/quick-start.spec.ts`.

- [ ] **Step 1:** help items (EN + DE, Du): sending a first ask fast; what Everyone is, that it is ranked first in every city, how to add your own teams and stop the automation; the production main cast. `npx vitest run src/lib/help src/i18n` → PASS.
- [ ] **Step 2:** system map: entries for the Everyone triggers and the backfill (trigger → function → data → effect, with the add-only guard) in both files; the system map tests → PASS.
- [ ] **Step 3: E2E** `npx playwright test --config=e2e/playwright.config.ts e2e/quick-start.spec.ts`: a fresh staffing org (existing provisioning helpers) → five steps → ask sent → a `suggested` booking exists for a staff member; a fresh production org → six steps including the main cast → ask sent. Expected: PASS.
- [ ] **Step 4:** `npm run verify:fast` → all layers PASS; `npx supabase test db` → only the five known local-state failures.
- [ ] **Step 5:** live check on the local stack (a staffing and a production org, light and dark, narrow width), then **Commit** `document quick start and everyone team`.
