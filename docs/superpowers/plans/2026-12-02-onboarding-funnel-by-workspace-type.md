# Onboarding Funnel by Workspace Type Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** A super-admin "Onboarding" tab in the Platform console that shows, per org, which of nine onboarding steps it has reached and how long it has been stuck, plus a funnel per workspace type.

**Architecture:** One `security definer` RPC derives each org's nine milestone timestamps from tables that already exist. A pure TypeScript model turns rows into per-org progress and per-kind funnels (all rules live and are tested there). A thin tab renders the model with `src/components/ui` primitives.

**Tech Stack:** Postgres + pgTAP, Supabase JS, React 18 + React Query v5, Vitest + Testing Library, Tailwind tokens.

**Spec:** `docs/superpowers/specs/2026-12-02-onboarding-funnel-by-workspace-type-design.md`

## Global Constraints

- Super-admin only: the RPC raises `42501` unless `public.is_super_admin(auth.uid())`.
- Grant execute on the RPC to `authenticated` **and** `service_role`; revoke from `public, anon`.
- In scope: `organizations.is_demo = false and status <> 'suspended'`.
- A milestone is the earliest real timestamp that proves it. Never infer from absence. `org_memberships.created_at` never sets `admin_in` or `first_login` (except the `admin_in` fallback below).
- Thresholds: "For" tone `neutral` under 3 days, `waiting` from 3, `risk` from 14. Finished orgs use `confirmed` with the text "All steps done".
- Steps 7 and 8 are "not in use" when `booking_flow` is off; step 9 when `hire_orders` is off.
- Labels come from `VOCABULARY[kind].en` in `src/lib/orgKind.ts`; never hardcode "production"/"client".
- Copy: English only, no em or en dashes, no exclamation marks. Numbers render in `<Metric>`.
- No raw colours or arbitrary pixel values in feature code (`eslint/ui-conventions.js`, `--max-warnings 0`). Tones via `TONES`/`StatusPill`; shading via accent tint tokens.
- Do not hand-edit `src/integrations/supabase/types.ts`; regenerate, then `npm run sync:mirrors`.
- No changelog entry, no help-center entry, no new page mini (spec).

## Review Focus

1. **An org with only `organizations` created** (no invites, no rows): current step is `admin_in`, "For" counts days since `org_created`, nothing else shows done. Test in Task 2 and Task 1 (all nulls).
2. **A pending admin invite with its membership already created** (PR #239 behaviour): `admin_in` stays null. Test in Task 1.
3. **Steps reached out of order** (people added before any date): current step is the lowest unreached step; "For" counts from the latest reached timestamp, not from the current step's predecessor. Test in Task 2.
4. **Both modules off and steps 1 to 6 reached:** finished, sorted last, excluded from cells 7 to 9 denominators. Test in Task 2.
5. **A bad or future `org_kind` value from the RPC:** coerced with `coerceOrgKind`, so it lands in the production funnel instead of crashing the tab. Test in Task 3.

---

## File structure

| File | Responsibility |
|---|---|
| `supabase/migrations/<ts>_platform_onboarding_milestones.sql` (create via `supabase migration new platform_onboarding_milestones`) | The RPC |
| `supabase/tests/db/platform_onboarding_milestones.sql` | pgTAP proof of every milestone source and the guard |
| `src/lib/platform/onboardingFunnel.ts` (+ `.test.ts`) | Step registry, per-org progress, sort, funnel. Pure. |
| `src/data/platform.ts` (+ `platform.test.ts`) | `fetchOnboardingMilestones` |
| `src/components/platform/onboarding/OnboardingFunnel.tsx` | One strip per kind, captions below |
| `src/components/platform/onboarding/OnboardingDots.tsx` | Nine dots with tooltips |
| `src/components/platform/OnboardingTab.tsx` (+ `.test.tsx`) | Queries, table, row click to `EditOrgDialog` |
| `src/pages/PlatformPage.tsx` | Sixth tab after "Organizations" |

---

### Task 1: RPC `platform_onboarding_milestones` with pgTAP

**Files:**
- Create: `supabase/migrations/<ts>_platform_onboarding_milestones.sql`
- Create: `supabase/tests/db/platform_onboarding_milestones.sql`

**Interfaces:**
- Produces: `public.platform_onboarding_milestones()` returning table
  `(org_id uuid, name text, org_kind text, booking_flow_enabled boolean, contracts_enabled boolean, org_created_at timestamptz, admin_in_at timestamptz, first_catalog_at timestamptz, first_date_at timestamptz, first_people_at timestamptz, first_login_at timestamptz, first_ask_at timestamptz, first_yes_at timestamptz, first_contract_at timestamptz)`, ordered by `organizations.created_at desc`.

- [ ] **Step 1: Write the failing pgTAP test.** Copy the seeding and `pg_temp.act_as` pattern from `supabase/tests/db/platform_console.sql` (insert under `session_replication_role = replica`; entitlement rows per `supabase/tests/db/org_entitlements.sql`). Seed: one super-admin, one normal user, and orgs:
  - `full`: production, all nine milestones seeded with known distinct timestamps; two shows/dates/artists/bookings so "earliest" is tested; one admin invite accepted at T2, one artist invite accepted at T6, one producer invite accepted earlier than T6 (must not count); one booking with `offered_at` null and `created_at` earlier than another booking's `offered_at` (fallback wins); `booking_audit_log` row `new_status='soft_booked'` at T8a and a booking `confirmed_at` at T8b > T8a; one `hire_orders` row `issued_at` T9 and a draft with `issued_at` null.
  - `bare`: staffing, created only, plus an admin `org_memberships` row and a **pending** admin invitation (`accepted_at` null).
  - `legacy`: an admin membership and **no** admin invitation at all.
  - `demo` (`is_demo = true`) and `susp` (`status = 'suspended'`).
  - `off`: `booking_flow` and `hire_orders` entitlements disabled.

  Assertions (`plan(14)`):
  ```sql
  -- guard
  throws_ok('SELECT * FROM public.platform_onboarding_milestones()', '42501', NULL, 'non-super-admin refused');
  -- scope
  is((select count(*)::int from m where name in ('demo','susp')), 0, 'demo and suspended excluded');
  -- full: each column equals its seeded earliest timestamp (one is() per column, 9 total)
  is((select admin_in_at from m where name='full'), T2, ...);  -- etc. first_login_at = T6 (producer invite ignored)
  -- first_ask_at = the null-offered booking's created_at; first_yes_at = T8a; first_contract_at = T9
  -- bare
  ok((select admin_in_at is null and first_catalog_at is null from m where name='bare'), 'pending invite + membership is not admin_in');
  -- legacy
  is((select admin_in_at from m where name='legacy'), <membership created_at>, 'legacy fallback to membership');
  -- off
  ok((select not booking_flow_enabled and not contracts_enabled from m where name='off'), 'module flags reported');
  ```
  (`m` = `public.platform_onboarding_milestones()` called as the super-admin.)

- [ ] **Step 2: Run it to see it fail.** Run: `npx supabase test db` (local stack up: `npm run local:up`). Expected: FAIL, function does not exist.

- [ ] **Step 3: Write the migration.** `language plpgsql stable security definer set search_path = public`, guard identical to `platform_org_stats` (`20261006…` / latest definition). Column rules, all scalar subqueries per org:
  - `admin_in_at`: `min(accepted_at)` from `org_invitations` where `role='admin'`; if the org has **no** admin invitation rows at all, `min(created_at)` from `org_memberships where role='admin'`. Comment the fallback.
  - `first_login_at`: `min(accepted_at)` from `org_invitations where role='artist'`.
  - `first_ask_at`: `min(coalesce(offered_at, created_at))` from `bookings`.
  - `first_yes_at`: `least(min(booking_audit_log.created_at where new_status in ('soft_booked','confirmed')), min(bookings.confirmed_at))` (`least` ignores nulls).
  - `first_contract_at`: `min(issued_at)` from `hire_orders`.
  - `booking_flow_enabled` / `contracts_enabled`: `public.is_feature_enabled(o.id, 'booking_flow' | 'hire_orders')`.
  - Others: `min(created_at)` of `shows`, `show_dates`, `artists`.
  End with `revoke all … from public, anon; grant execute … to authenticated, service_role;`.

- [ ] **Step 4: Run it to see it pass.** `npx supabase test db`. Expected: all tests PASS, including the existing `platform_console.sql`.

- [ ] **Step 5: Regenerate types.** `npx supabase gen types typescript --local > src/integrations/supabase/types.ts`, then `npm run sync:mirrors`. Check `npm run sync:mirrors:check` and `npx tsc -p tsconfig.app.json --noEmit` pass. Discard any unrelated `__InternalSupabase` marker diff noise only if CI's CLI would not produce it (see memory note); otherwise keep the generated file as is.

- [ ] **Step 6: Commit** migration, pgTAP file, `types.ts`, `supabase/functions/_shared/database.types.ts`: `add platform onboarding milestones rpc`.

---

### Task 2: Pure model `onboardingFunnel.ts`

**Files:**
- Create: `src/lib/platform/onboardingFunnel.ts`, `src/lib/platform/onboardingFunnel.test.ts`

**Interfaces:**
- Produces:
  ```ts
  export type StepKey = 'org_created' | 'admin_in' | 'first_catalog' | 'first_date' | 'first_people'
    | 'first_login' | 'first_ask' | 'first_yes' | 'first_contract';
  export type StepModule = 'booking_flow' | 'hire_orders';
  export const ONBOARDING_STEPS: readonly { key: StepKey; module?: StepModule }[]; // spec order 1..9
  export function stepLabel(key: StepKey, kind: OrgKind): string;
  export interface MilestoneRow {
    org_id: string; name: string; org_kind: OrgKind;
    booking_flow_enabled: boolean; contracts_enabled: boolean;
    at: Record<StepKey, string | null>; // ISO timestamps
  }
  export type StepState = 'done' | 'current' | 'todo' | 'off';
  export interface OrgProgress {
    row: MilestoneRow;
    steps: { key: StepKey; state: StepState; at: string | null }[];
    current: StepKey | null;      // null when finished
    daysStuck: number | null;     // null when finished
    tone: Tone;                   // from src/components/ui/tones.ts
    finished: boolean;
  }
  export function orgProgress(row: MilestoneRow, now: Date): OrgProgress;
  export function sortProgress(list: OrgProgress[]): OrgProgress[];
  export interface FunnelCell { key: StepKey; label: string; reached: number; eligible: number; share: number } // share 0..1
  export interface KindFunnel { kind: OrgKind; orgCount: number; cells: FunnelCell[] }
  export function funnelByKind(rows: MilestoneRow[]): KindFunnel[];
  ```

- [ ] **Step 1: Write failing tests** (fixed `now = new Date('2026-12-02T12:00:00Z')`, a `row()` builder with all `at` null except `org_created`):
  - `stepLabel`: `('first_catalog','production')` → `"First production"`; `('first_catalog','staffing')` → `"First client"`; `('first_date','staffing')` → `"First shift"`; `('first_contract','staffing')` → `"First work order"`; `('first_contract','production')` → `"First contract"`; fixed labels `"Org created"`, `"Admin signed in"`, `"First people added"`, `"Someone has a login"`, `"First ask sent"`, `"First yes"`.
  - Only created 5 days ago → `current 'admin_in'`, `daysStuck 5`, `tone 'waiting'`, step 1 `done`, step 2 `current`, rest `todo`.
  - 2 days → `tone 'neutral'`; 14 days → `'risk'`; 13 days → `'waiting'`.
  - Out of order: steps 1 to 3 and 5 reached, latest at step 5 (2 days ago), step 4 null → `current 'first_date'`, `daysStuck 2`, step 5 `done`.
  - `booking_flow_enabled=false`, `contracts_enabled=false`, steps 1 to 6 reached → `finished true`, `current null`, `daysStuck null`, `tone 'confirmed'`, steps 7 to 9 `off`.
  - Contracts off, steps 1 to 8 reached → finished; step 9 `off`.
  - All nine reached → finished.
  - `sortProgress`: stuck orgs by `daysStuck` desc, ties by `name` asc, finished last.
  - `funnelByKind`: two production orgs (one with contracts off) and one staffing org → kinds in `ORG_KINDS` order, only kinds with ≥1 org; production `first_contract` cell `eligible 1`; `share = reached / eligible`, and `share 0` when `eligible 0`; staffing cell labels use staffing words.

- [ ] **Step 2: Run to see them fail.** `npx vitest run src/lib/platform/onboardingFunnel.test.ts` → FAIL (module not found).

- [ ] **Step 3: Implement.** `stepLabel` returns `` `First ${VOCABULARY[kind].en[vocabKey]}` `` for steps 3, 4 and 9 (`vocabKey` = `production`, `showDate`, `hireOrder`, the lower-case singular forms) and a fixed string for the other six. Days = `Math.floor((now - latestReachedAt) / 86_400_000)` where `latestReachedAt` is the max over `done` steps.

- [ ] **Step 4: Run to see them pass.** Same command → PASS.

- [ ] **Step 5: Commit** `add onboarding funnel model`.

---

### Task 3: Data access `fetchOnboardingMilestones`

**Files:**
- Modify: `src/data/platform.ts` (beside `fetchPlatformOrgStats`), `src/data/platform.test.ts`

**Interfaces:**
- Consumes: Task 1 RPC; `MilestoneRow`, `StepKey` from Task 2.
- Produces: `fetchOnboardingMilestones(client: SupabaseClient<Database>): Promise<MilestoneRow[]>`.

- [ ] **Step 1: Failing tests** with `supabaseFake` seed `'rpc:platform_onboarding_milestones'`: (a) maps `first_date_at` etc. into `at.first_date`; (b) `org_kind: 'werkbank'` → `'production'`; (c) an RPC error rejects with that error.
- [ ] **Step 2:** `npx vitest run src/data/platform.test.ts` → FAIL.
- [ ] **Step 3: Implement** with one `as unknown as` cast after the error check, mapping each `${key}_at` column into `at`.
- [ ] **Step 4:** same command → PASS.
- [ ] **Step 5: Commit** `fetch onboarding milestones`.

---

### Task 4: Onboarding tab UI

**Files:**
- Create: `src/components/platform/onboarding/OnboardingFunnel.tsx`, `src/components/platform/onboarding/OnboardingDots.tsx`, `src/components/platform/OnboardingTab.tsx`, `src/components/platform/OnboardingTab.test.tsx`

**Interfaces:**
- Consumes: Task 2 model, Task 3 fetcher, `fetchPlatformOrgStats` + `EditOrgDialog` (`org: OrgStat | null`, `onClose`).
- Produces: `OnboardingFunnel({ funnels }: { funnels: KindFunnel[] })`, `OnboardingDots({ progress }: { progress: OrgProgress })`, `OnboardingTab()`.

Layout per spec "The screen" and the owner-approved mockups: one card per `KindFunnel` titled with `ORG_KIND_LABELS[kind].en.title` and "`N` orgs"; a 9-column grid of boxes holding `<Metric size="body">` count and share as a whole percent; captions in a second 9-column row **below** the boxes. Box shading: pick one of the accent tint tokens by share band (≥75%, ≥40%, >0%, 0%) via a lookup in the component; no inline styles. Dots: `done` accent dot, `current` `TONES.waiting.dot`, `todo` muted, `off` muted at reduced opacity; each wrapped in `Tooltip` with text `"<label> · <Mon D>"` for done, `"<label> · waiting N days"` for current, `"<label> · not yet"`, `"<label> · not in use"`. Dates via the existing helpers in `src/lib/dates.ts`. Table columns: Organization, Type, Progress, Stuck at, For. Query keys: `["platform","onboarding-milestones"]` and the existing `["platform","org-stats"]`.

- [ ] **Step 1: Failing tests** (mock `@/data/platform` like `OrganizationsTab.test.tsx`, stub `./EditOrgDialog` to render `org?.name`, pin time with `vi.setSystemTime('2026-12-02T12:00:00Z')`):
  - renders a "Live production" and a "Staffing agency" card when both kinds have orgs; only "Live production" when staffing has none.
  - staffing captions include "First client" and "First shift".
  - rows appear in sort order; the stuck row shows "First people added" and "23 days".
  - a finished row shows "All steps done".
  - hovering (focus) the current dot shows "waiting 23 days".
  - clicking a row opens the stubbed `EditOrgDialog` with that org's name.
  - loading renders `Skeleton`; an RPC error renders an `Alert` with the error message.
- [ ] **Step 2:** `npx vitest run src/components/platform/OnboardingTab.test.tsx` → FAIL.
- [ ] **Step 3: Implement** the three components.
- [ ] **Step 4:** same command → PASS; `npm run lint` → 0 warnings.
- [ ] **Step 5: Commit** `add platform onboarding tab`.

---

### Task 5: Wire the tab, verify live

**Files:**
- Modify: `src/pages/PlatformPage.tsx` (new `TabsTrigger value="onboarding"` "Onboarding" right after "Organizations", matching `TabsContent`)

- [ ] **Step 1:** Add the trigger and content.
- [ ] **Step 2:** `npm run verify:fast` → all layers green. `npx supabase test db` → green.
- [ ] **Step 3: Live check.** `npm run local:reset`, `npm run dev`, sign in as the seeded super-admin (or `admin@example.com` if it is the platform admin in `seed.sql`), open Platform → Onboarding. Hand-count one seeded org's milestones with SQL against the local DB and compare with its dots and the funnel numbers. Check light and dark mode. Screenshot for the PR.
- [ ] **Step 4: Commit** `show onboarding tab in platform console`.
