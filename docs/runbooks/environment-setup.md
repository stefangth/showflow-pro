# Environment setup

Environment variables for local work and builds. Moved here from `CLAUDE.md`.
For the local Supabase stack see [local-development-stack.md](local-development-stack.md).

## Supabase

Create a `.env` file at the repo root with:

```
VITE_SUPABASE_URL=https://<project-id>.supabase.co
VITE_SUPABASE_PUBLISHABLE_KEY=<anon-key>
VITE_SUPABASE_PROJECT_ID=<project-id>
```

These are public values (anon key, not service role). Never commit `.env`. The service role key is used only inside edge functions via `Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')`.

## PostHog

**Optional PostHog analytics.** Set `VITE_POSTHOG_KEY` (the public `phc_…` project key) to enable product analytics; `VITE_POSTHOG_HOST` defaults to EU Cloud (`https://eu.i.posthog.com`) — override only for US Cloud or self-hosted. Leaving `VITE_POSTHOG_KEY` unset keeps PostHog fully dark (the integration no-ops), which is the default for local/dev. PostHog is **consent-gated**: `src/features/analytics/AnalyticsBridge.tsx` (mounted inside `ConsentProvider`) feeds the GDPR `ConsentChoices` into the pure `applyConsent` state machine in `src/features/analytics/posthog.ts`. PostHog is not initialized until a visitor opts into `analytics` or `errorTracking`; `analytics` → autocapture + browser-history pageviews, `sessionReplay` → session recording, `errorTracking` → exception capture (`capture_exceptions`), and withdrawing all consent opts out + resets the distinct id. `AnalyticsIdentityBridge` identifies consented authenticated users with their Supabase UUID and `$email` only; no names or profile fields. `AppErrorBoundary` routes caught React render errors through the same error-tracking consent gate. PostHog is the disclosed processor for **all three** categories (`CookieConsentDialog` + privacy policy EN/DE name PostHog, 12-month retention) — there is no Sentry integration, so never reintroduce Sentry-labelled copy for `errorTracking`. Never add a bare `posthog.init()` — route every capture-state change through `applyConsent`.

**PostHog source maps.** Production Vite builds upload source maps only when all server-only variables are present: `POSTHOG_API_KEY` (a personal key with error-tracking write and organization-read scopes), `POSTHOG_PROJECT_ID=246246`, and `POSTHOG_HOST` (EU: `https://eu.posthog.com`; US: `https://us.posthog.com`). The public runtime host and management host must use the same region (`eu.i.posthog.com` ↔ `eu.posthog.com`, or US equivalents). The Rollup plugin deletes uploaded source maps from the build artifact. Vercel supplies `VERCEL_GIT_COMMIT_SHA` for the release version; builds outside Vercel fall back to `package.json`'s version. Missing build variables skip upload safely. Never expose `POSTHOG_API_KEY` through a `VITE_` variable.

## Local dev auto-login

**Optional local dev auto-login.** To skip the login screen while running `npm run dev`, set `VITE_DEV_AUTOLOGIN=true` plus `VITE_DEV_AUTOLOGIN_EMAIL` / `VITE_DEV_AUTOLOGIN_PASSWORD` (a real account for this project's Supabase) in your gitignored `.env` — `AuthProvider` then auto-signs-in on mount so gated routes render. It's an ordinary password sign-in (RLS is unchanged) and the whole path is guarded by `import.meta.env.DEV`, so it is dead-stripped from production builds and can never run on a deployed server. Keep these vars unset in any hosting provider. See `src/features/auth/devAutoLogin.ts`. (When running against the LOCAL stack, these are already set for you in the committed `.env.development` — autologin as the seeded `admin@example.com` — so you don't need them in `.env`; see the [local-development-stack runbook](docs/runbooks/local-development-stack.md).)

## Test accounts and first super-admin

Onboarding is invite-only, so there is no public signup. **Bootstrap the first super-admin** once per environment — the only setup step that needs SQL — per the runbook at `docs/runbooks/first-super-admin-bootstrap.md`: create the auth user (Supabase dashboard), then `insert into public.platform_admins (user_id) select id from auth.users where lower(email) = lower('owner@example.com')`. Sign in and you land in the **Platform console**, where **Organizations → New organization** provisions an org (seeds its starter catalog + emails the first admin an `/accept-invite?token=` link) with no SQL. That admin then invites producers/artists from **Admin → Invites**; each invitee accepts via the emailed link. There is no automated seeding function.

Suggested emails:
- `test-admin@showflowpro.com`
- `test-producer@showflowpro.com`
- `test-artist@showflowpro.com`

**Rotate or remove before any production deploy.**
