# Demo: run-of-show pop-out + language-neutral seed

Approved mockup: two windows. The app window (shared) shows only the DEMO badge,
outbox and bell. A pop-out window (private) holds the script, cues and operator
controls. No changelog (demo-only, see demo-mode memory).

## Part A: language-neutral seed (DB)

1. **Test first** (`supabase/tests/demo_mode.sql`): after `seed_demo_org(..., 'en')`
   no show/venue/city/category/sub_program contains `Spielzeit`, `Hauptbühne`,
   `Werkstatt`, `Zauberflöte`, `Sturm`, `Köln`; chat body, blocked reason and terms
   are English; with `'de'` they are German; hire-order `data.date` is ISO.
   Update the `Rheinbühne Köln GmbH` assertion.
2. **Migration** (via migration tool): `seed_demo_org(p_org, p_volume, p_actor, p_lang text default 'en')`,
   drop the old 3-arg signature, keep service_role-only grants.
   - `2026/27`, `Stage A`; shows `Hamlet, Carmen, Faust, Macbeth, La Bohème, Cabaret`
   - venues `Odeon, Apollo, Capitol, Atelier`; cities `Hamburg, Bonn, Düsseldorf, Aachen`
   - letterhead `Rheinbühne Hamburg GmbH`, Hamburg address and Amtsgericht
   - `p_lang` picks: chat message, blocked reason (`Holiday`/`Urlaub`),
     cancel reason, terms clause titles + bodies
   - hire-order `data.date` as `YYYY-MM-DD`; check the viewer formats it (fix there if it prints raw)
3. **Edge** `demo-ops`: `reset` and `flag_and_seed` accept `lang` (`en`|`de`, else 400,
   same as `cue`) and pass `p_lang`. Deno tests for both.
4. **Client**: `resetDemoOrg` / `useResetDemo` send `lang` from `useRuntimeLang()`.
   Reset button label shows it ("Reset in EN"). Update `scenes.test.ts` name list
   (`Der Sturm` → `Macbeth`).

## Part B: run-of-show pop-out (frontend)

5. **Channel** `src/lib/demo/channel.ts`: one `BroadcastChannel('showflow-demo-<orgId>')`
   with typed messages: `navigate(route)`, `viewAs(role|null)`, `openNotifications`,
   `showSend(orderNo)`, `popoutOpen`, `popoutClosed` (sent on `pagehide`), `ping/pong`.
   Unit tests for encode/decode and the listener.
6. **Pop-out route** `ROUTES.DEMO_RUN_OF_SHOW` (`/demo/run-of-show`), admin-only, no
   AppLayout chrome. Renders `RunOfShowRail` (variant `window`) plus the operator
   controls moved from `DemoBar` (scene select, view-as, prospect, volume, reset,
   sandbox link) and a **Dock back** button. No page mini (operator tool, not a module).
7. **Rail actions in the pop-out** go through the channel instead of local
   `navigate` / `setViewAsRole` / `window.dispatchEvent`. `goToScene` keeps writing
   `demo_state` (already shared via the DB).
8. **App window** listens on the channel: applies navigate/view-as, opens bell and
   outbox. While a pop-out is open (`popoutOpen`, confirmed by ping/pong on load),
   hide `RunOfShowRail` and the operator part of `DemoBar`; keep badge, outbox, bell.
   On `popoutClosed` or no pong, show them again.
9. **Pop out button** in the rail header: `window.open(route, 'showflow-run-of-show',
   'popup,width=380,height=820')`. If blocked, toast with the URL to open by hand.
10. i18n: new rail/pop-out copy through `t()` in the `demo` namespace (EN + DE, Du,
    no dashes). Leave the existing hardcoded rail strings as they are.
11. **Help**: no help center impact (sales-only tool).

## Verify

- `npm run verify:fast`, `supabase test db`, Deno suite.
- Extend `e2e/demo-mode.spec.ts`: pop out, fire a cue from the pop-out, assert the app
  window navigates and the bell opens; close pop-out, rail returns.
- Manual: reset in EN and DE, check Today, calendar, hire order PDF, chat.
- System map: no change. `docs/system-map.md` and `src/data/systemMap.ts` track triggers,
  crons and automations; demo-ops is a callable endpoint and no automation changed. The
  `lang` argument is documented in CLAUDE.md instead.
