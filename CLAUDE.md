# CLAUDE.md: Showflow Pro

Rules for AI coding agents and new developers. This file is loaded into every agent
session, so it holds rules and traps only. Detail lives elsewhere:

- Where things live, file by file: [`docs/architecture.md`](docs/architecture.md)
- Edge functions (catalogue, deploy, auth): [`supabase/functions/CLAUDE.md`](supabase/functions/CLAUDE.md), loaded automatically in that folder
- Why things are the way they are: [`docs/adr/README.md`](docs/adr/README.md), "Key decisions (operational summary)". Read it before changing data model, auth, tenancy, sync, booking or compliance behaviour.
- Domain guide (roles, data model, booking flow): [`docs/app-logic.md`](docs/app-logic.md)
- Env vars, PostHog, auto-login, test accounts: [`docs/runbooks/environment-setup.md`](docs/runbooks/environment-setup.md)
- Cutting a release (version bump, changelog): [`docs/runbooks/release.md`](docs/runbooks/release.md)
- Local Supabase stack: [`docs/runbooks/local-development-stack.md`](docs/runbooks/local-development-stack.md)

Do **not** put secrets, API keys, sprint goals or task lists here. Living project state
goes in `memory.md`. Keep this file short: add a line when an agent repeats a mistake,
and put detail in the docs above.

---

## UI work: read this before writing a component

`docs/ui-conventions.md` is the spec. It wins over `Design System/`, which is brand
history and describes an older product framing (ADR 0012). Do not take conventions,
copy voice or component behaviour from that folder.

Hard rules, in order of how often they are broken:

1. **Check `src/components/ui` first.** 58 primitives exist. If one is close, use it with
   `className`. Do not write a local version. The eight most-reimplemented patterns are
   primitives too: `Eyebrow`, `StatusPill`, `StatusDot`, `KpiTile`, `EmptyState`,
   `Metric`, `CountChip`, `PageHeader`. `Token` is the only way to render Geist Mono in
   feature code, and only a machine token earns it (rule 8). `src/components/ui` is
   shadcn: do not edit by hand, regenerate via shadcn.
2. **No raw values.** No hex, no `rgba()`, no `text-[13px]`, no `rounded-[10px]`, no
   `bg-foreground/[0.04]` outside `src/components/ui`. `eslint/ui-conventions.js` fails
   the build on them. Use the `fontSize` scale (`text-control` etc.), the radius scale
   (`rounded-chip|field|control|card|icon|pill`) and semantic colour tokens
   (`bg-background`, `text-foreground`, `border-border`). Tint washes are
   `bg-hover-tint` / `bg-well-tint` / `bg-accent-tint`; `bg-muted` and `bg-foreground/N`
   washes are lint-banned.
3. **13px is the control size.** Buttons, inputs, table cells, nav rows. 14 is body.
   11 is the eyebrow.
4. **Uppercase text is `<Eyebrow>`.** Never hand-write
   `text-[11px] font-semibold uppercase tracking-[1.6px]`.
5. **Status colour comes from `TONES`.** Never a local tone map. Amber is waiting, red is
   risk.
6. **No dashes in copy.** Em and en dashes fail CI in both languages. Use a period, a
   colon, or "to" for a range. No exclamation marks, no emoji. German is Du-form.
7. **Plain language in the UI, domain terms in code.** The label is "Waiting on you";
   the identifier is `hold`. New user-facing terms go in `src/i18n/terms.ts`.
8. **Numbers are `<Metric>`.** Geist Sans, tabular figures, always. Mono is only for
   machine tokens: ids, reference numbers, keys, scopes, function names, status codes,
   versions. Those are `<Token>`. If a person reads it aloud as a quantity, a date, or
   a time, it is a `<Metric>`. One exception: the run of show plan strip sets its values
   in mono through `<Metric size="plan">` (`docs/ui-conventions.md` section 3).

Also:

- **Accent stops `accent-50` to `900` do NOT take opacity modifiers.** `bg-accent-500/20`
  silently renders solid (the vars are hex, not HSL channels). Use a solid stop or a
  dedicated token.
- **Week starts on Monday everywhere.** Pass `weekStartsOn={1}` to `Calendar`/`DayPicker`;
  hand-built grids pad with `(monthStart.getDay() + 6) % 7`.
- Loading: React Query `isLoading`/`isError`, never ad-hoc `useState` flags. `Skeleton`
  for loading cards, `Alert variant="destructive"` for page errors, `sonner` toasts for
  mutation results.

If you believe a rule is wrong, change `docs/ui-conventions.md` in the same PR and say so
in the description. Do not route around it.

### Design first, then build: get approval before any user-facing change

Before implementing anything a user will see (UI, copy, email), show the owner a visual
mockup and wait for explicit approval. Internal refactors and test-only changes are exempt.

1. **Start from the current code.** Read the components, copy and tokens that exist today
   (or screenshot the running app) and render the "before" faithfully from that. Design
   the change on top of it. Only design from scratch, or from an older prototype or
   `Design System/`, when the owner explicitly asks for it.
2. **Show it.** A compact before/after mockup: inline for small changes, a separate page
   for bigger ones. Offer options and say which one you recommend.
3. **Wait for a yes.** Do not write implementation code until the owner approves. The
   approved mockup is then the spec.

---

## What this project is

**Showflow Pro** is an artist booking SaaS for live show productions. Producers schedule
shows and dates; artists declare availability; the system suggests, soft-books and
confirms bookings. Multi-tenant (pooled RLS, ADR-0003), product-agnostic: never couple
client logic to a specific tenant or production brand.

Stack: React 18, Vite 5, TypeScript 5, Tailwind v3 + shadcn/ui, react-router v6,
TanStack Query v5 (all server state), react-hook-form + zod, Supabase (external project,
**not** Lovable Cloud: Postgres, Auth, Edge Functions on Deno, Realtime), sonner.

---

## Build / test / lint

**npm only.** `package-lock.json` is authoritative. `npm ci` to install; `npm install`
only when changing deps, committing `package.json` and the lockfile together. Never
create `bun.lock*`, `yarn.lock` or `pnpm-lock.yaml`. (Deno lockfiles for edge functions
are separate.)

```bash
npm run dev            # Vite on :8080, against the LOCAL Supabase stack (see below)
npm run build
npm run lint           # zero-warning gate (--max-warnings 0)
npx vitest run         # unit tests
npm run test:coverage  # what CI runs: same suite + coverage thresholds
npm run verify:fast    # Docker-free: lint, typecheck, build, unit+coverage, Deno
npm run verify:full    # adds pgTAP + Playwright; needs the local stack
npm run scan:secrets
```

**Type-check all three projects.** None covers the others:

```bash
npx tsc -p tsconfig.app.json --noEmit    # src/
npx tsc -p tsconfig.tools.json --noEmit  # e2e/, scripts/*.test.ts, build configs
deno check --node-modules-dir=none supabase/functions/*/index.ts  # edge runtime
```

CI (`.github/workflows/ci.yml`) is the enforced gate and runs everything on each PR push.
It runs vitest once, under `--coverage` (thresholds only apply there): do not add a second
uninstrumented run. There are no git hooks; the verify scripts are run by hand.

**`npm run dev` targets a LOCAL Supabase stack, not production.** Production is the
explicit `npm run dev:prod` (check the `▶ Supabase: LOCAL|PRODUCTION` banner). Each
session: `npm run local:up` (migrations + `seed.sql`; logins `admin@` / `producer@` /
`artist@example.com`, password `showflow-dev`), then `npm run dev`. `local:down` stops,
`local:reset` re-seeds. One-time setup: OrbStack + `npm run local:setup`.

---

## Git

- Branches: `feature/<desc>`, `fix/<desc>`, `claude/<desc>`. Claude Code sessions use the
  branch given at session start.
- Commits: imperative, lowercase, 72 chars max (`add artist availability calendar`).
- Releases: follow [`docs/runbooks/release.md`](docs/runbooks/release.md). Never hand-edit
  `public/changelog.json` (regenerate it); never mention super-admin or platform-admin
  work in the changelog.

---

## Conventions

### Naming

- Files: `PascalCase.tsx` for components/pages, `camelCase.ts` for hooks/utils,
  `kebab-case` for shadcn primitives. Pages default-export; everything else named exports.
- DB: `snake_case`. Routes: constants in `ROUTES` (`src/config/app.config.ts`), kebab-case
  URLs. Never hardcode route strings.
- **The `producer` role displays as "Production Team"** via `ROLE_LABELS`/`roleLabel()`.
  Always compare against the literal `'producer'`, never the display string.

### Data

- Supabase reads/writes live in `src/data/<domain>.ts` as `fetchX(client, args)` /
  `mutateX(client, args)`. Hooks in `src/hooks/` are thin wrappers. Reuse an existing hook
  before writing a new query. Never call Supabase from a component effect when a query will do.
- **Query keys are `['domain', 'sub-key', ...params]`.** A mutation invalidates the whole
  domain prefix (`['bookings']`, `['blocked-dates']`), never individual sub-keys.
- Realtime is on for primary tables (`src/features/auth/realtimeInvalidations.ts`).
- Notifications: the `notifications` table has a boolean `read`, no `payload`, no
  `read_at`. Create them from edge functions or server-side code only.
- Roles live in membership tables, never on `profiles` and never checked via `localStorage`.

### Mirrored files

Some files exist in both the frontend and the edge runtime. **`scripts/mirrors.manifest.json`
is the source of truth.** If a file opens with `// GENERATED FILE. Do not edit.`, edit its
source and run `npm run sync:mirrors` (`sync:mirrors:check` fails CI on drift). SQL twins
are NOT generated and must be kept in sync by hand in the same commit:
`public.is_feature_enabled()` (for `src/lib/entitlements.ts`) and
`public.capability_default()` (for `src/lib/capabilities.ts`). Also hand-maintained:
`src/lib/hireOrders/types.ts` and the hire-order consent text
(`SignHireOrderDialog.tsx` / `generate-hire-orders/index.ts`).

Entitlements (`src/lib/entitlements.ts`) say a module *exists* for an org; capabilities
(`src/lib/capabilities.ts`, `useCan(action)`) say who may *use* it. Several modules ship
DARK (`booking_flow` gating, `hire_orders`, `run_of_show`, `language_packages`): never
assume a module is on for every org.

**Cross-repo files.** `public/changelog.md`/`.json` and `public/trust.json` (built from
`src/lib/trust/facts.ts`) are fetched by the landing-page repo: don't rename or move them.
Every Trust Center string must be traceable to code here or a published artefact.

### New page / route checklist

1. Add a constant to `ROUTES` in `src/config/app.config.ts`.
2. Create `src/pages/YourPage.tsx` with a default export.
3. Register in `src/App.tsx` with `<ProtectedRoute requiredRoles={[...]}>`.
4. Add a nav item in `src/components/layout/` with matching role gating and a `labelKey`.
5. **Page mini.** Add a `PageKey` + bilingual `MiniDef` at `src/lib/minis/pages/<page>.ts`
   (reuse `TERMS`), register it in `src/lib/minis/index.ts`, build its token-only
   illustration at `src/components/minis/illustrations/<Page>Mini.tsx` (add to `ART`),
   and drop `<PageMini page="<page>" />` at the header/body seam. No mini? Say "No mini."
   with a reason in the PR. Spec: `docs/superpowers/specs/2026-08-14-page-minis-design.md`.
6. **Help center.** If the change alters what a user would ask or how the app answers,
   update `src/lib/help/items.ts` (EN + DE, Du) in the SAME PR, or write
   "No help center impact." in the PR description.

### i18n

- All user-facing strings go through `t('...')` (typed keys). New surfaces are authored
  through `t()` from day one, keys added to the right domain namespace in the same PR.
  Weekday headers stay on `dfLocale()` in `src/lib/dates.ts`.
- English is canonical; German must match key for key (`keyParity.test.ts`).
- Domain terms come from `src/i18n/terms.ts` `TERMS`; never re-translate inline.
- **Copy never says "artist" or "show".** It says `{{artist}}` / `{{Show}}`, filled from
  the org's workspace type (`src/lib/orgKind.ts`). `vocabularyLint.test.ts` fails CI on a
  bare noun. Runtime variables never reuse a vocabulary key name (use `showTitle`,
  `artistName`). German articles use `_production` / `_staffing` siblings
  (`kindVariants.test.ts`).
- Rollout status and the `language_packages` gate: [`docs/architecture.md`](docs/architecture.md).

### TypeScript

- Derive types from `Database` in `src/integrations/supabase/types.ts` (see `src/types/index.ts`).
- **`any` is banned** (lint error). When supabase-js can't infer a joined row, define a
  local row `interface` and cast once (`as unknown as Row[]`) right after the error check,
  only in `src/data/**`, hook `queryFn`s and `supabase/functions/**`. Test stubs use
  `src/test/castHelpers.ts` or `supabase/functions/_shared/testing.ts`, never per-site casts.

### Testing

Rationale: ADR-0002.

- **Test first.** New logic starts with a failing test; bug fixes start with a failing
  regression test.
- **Tests import the real module.** Never re-implement production logic in a test. Hard
  to import means extract it.
- Frontend: test `src/data/*` with the fake client in `src/test/supabaseFake.ts`; hooks and
  components with `src/test/renderWithProviders.tsx` + `src/test/fixtures.ts`. **Never
  hand-roll `vi.mock('@/integrations/supabase/client')`.**
- Edge: `handle(req, deps)` + `makeFakeDeps(...)`; see `supabase/functions/CLAUDE.md`.
- Layers: Vitest (`npx vitest run`), pgTAP (`supabase test db`, `supabase/tests/`), Deno
  (`deno test --allow-all supabase/functions/`), Playwright
  (`npx playwright test --config=e2e/playwright.config.ts`).
- Co-locate tests beside the file. Test behaviour, not internals.

### Database changes

- **Never hand-edit `supabase/migrations/` or `src/integrations/supabase/types.ts`.**
  Schema changes go through the migration tool.
- **The merge applies migrations. You do not.** Merging to `main` applies every pending
  migration to production; that is the only writer to `schema_migrations`.
- **If you must apply out of band, rename the file in the same commit.** MCP
  `apply_migration` records its own timestamp. A production version with no matching local
  file makes `supabase db push` abort wholesale, silently blocking every later deploy. Read
  back the recorded version and `git mv` the file to match (keeping its order).
  `scripts/check-migrations.mjs` enforces this.
- **Seed data goes in `supabase/seed.sql`**, never a migration: synthetic,
  `@example.com` only, idempotent.
- **Nullable RPC args:** generated types mark them non-null. Do not widen `types.ts`;
  declare a widened args type in `supabase/functions/_shared/rows.ts` and cast at `.rpc()`
  (`scripts/generatedTypes.test.ts` guards this).
- **Regenerating the types:** `supabase gen types typescript --project-id <id> > src/integrations/supabase/types.ts`,
  then `npm run sync:mirrors`. Verify with `sync:mirrors:check`, `tsc -p tsconfig.app.json`,
  and `deno check --node-modules-dir=none` on touched edge functions.
- **Every new table:** RLS on with explicit policies; tenant reads via
  `is_org_member(auth.uid(), org_id)`, writes via `has_org_role(...)`, plus the RESTRICTIVE
  `org_isolation` policy. Never `WITH CHECK (true)` on log/audit tables.
- **Every tenant table has its own `org_id`** (not just a parent FK) and attaches the
  `zz_sample_readonly_guard` trigger in the same migration.
- `updated_at` columns get the `update_updated_at_column()` trigger.
- **Any automation change** (cron, trigger, edge function wiring) updates both
  `docs/system-map.md` and `src/data/systemMap.ts` in the same PR.

---

## Booking workflow (domain rules)

Gated behind the `booking_flow` entitlement (RLS + edge `requireFeature` + UI
`ModuleGate`). When disabled, data freezes read-only (ADR README).

- States: `suggested → soft_booked → confirmed`, or `cancelled` from any state.
- DB-enforced: at most one active booking per `(show_date_id, artist_id)`
  (`bookings_active_artist_date_uniq`); artist and show_date must share an org
  (`derive_org_id_for_booking()` trigger). Don't rely on app-side dedup alone.
- Offers come from the `open-offer-tier` edge function. Response window (default 48h),
  digest hours (Berlin time) and other engine settings live in `app_settings`
  (Settings → Booking Engine), not in code. `expire-offers` runs hourly.
- Artists may only declare availability on dates from `useArtistEligibleDates`.
- Understudies (`is_understudy = true`) auto-promote when the primary cancels.
- Email provider: Resend.
