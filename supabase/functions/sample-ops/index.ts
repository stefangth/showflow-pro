import { preflight, json } from "../_shared/http.ts";
import { requireCronSecret, requireSuperAdmin } from "../_shared/auth.ts";
import { realDeps, type Deps } from "../_shared/deps.ts";
import { FEATURE_KEYS } from "../_shared/entitlements.ts";
import { SAMPLE_PAIRS, type SampleKind, type SampleLang } from "../_shared/sample.ts";

/**
 * Operations on the four shared read-only sample workspaces. One endpoint, action-dispatched
 * (today only `reseed`), driven nightly by the `sample-reseed` cron (X-Cron-Secret) or run by
 * a platform super-admin.
 *
 * `reseed` is idempotent: it first provisions any sample missing for a (kind, lang) pair,
 * then calls reseed_sample_orgs(force), which rewrites every sample whose content is not from
 * today's Berlin date or the current seed version (or all of them with force).
 *
 * Each sample org needs a synthetic artist login so the seed can attach its named artist to
 * a real auth user. That user can never sign in: it is banned for ~100 years, email-confirmed, and given a random password nobody ever sees (never logged,
 * never returned). All org/membership/entitlement/sample_state writes happen inside the
 * provision_sample_org RPC, which sets the transaction-local write switch for the guard.
 */

const SYNTHETIC_BAN = "876000h";

interface ReseedBody { action?: string; force?: boolean }

function randomPassword(): string {
  const bytes = new Uint8Array(32);
  crypto.getRandomValues(bytes);
  return Array.from(bytes, (b) => b.toString(16).padStart(2, "0")).join("");
}

/**
 * Every module is on in a sample, but language_packages only for the German samples: an
 * English sample that carried it would let a German browser flip the UI to German over
 * English content.
 */
const featuresFor = (lang: SampleLang): string[] =>
  FEATURE_KEYS.filter((k) => lang === "de" || k !== "language_packages");

const syntheticEmail = (kind: SampleKind, lang: SampleLang) => `sample-${kind}-${lang}@example.com`;

/** Create (or, after an earlier half-finished run, find) the banned login for one pair. */
async function ensureSyntheticUser(deps: Deps, kind: SampleKind, lang: SampleLang): Promise<string | null> {
  const email = syntheticEmail(kind, lang);
  const { data, error } = await deps.admin.auth.admin.createUser({
    email,
    password: randomPassword(),
    email_confirm: true,
    ban_duration: SYNTHETIC_BAN,
    app_metadata: { showflow_sample: true },
  });
  if (!error && data?.user?.id) return data.user.id;

  // Already registered (a previous provision failed after the user was created and the
  // cleanup did not run): reuse the user instead of failing forever, but ONLY a login this
  // function created (marked in app_metadata, which users cannot edit). Anyone else holding
  // the address, e.g. a person invited to it by mistake, is never linked or banned.
  const { data: existing } = await deps.admin.rpc("get_user_id_by_email", { p_email: email });
  if (typeof existing === "string" && existing) {
    const { data: found } = await deps.admin.auth.admin.getUserById(existing);
    const meta = (found?.user as { app_metadata?: Record<string, unknown> } | null)?.app_metadata;
    if (meta?.showflow_sample === true) {
      const { error: banErr } = await deps.admin.auth.admin.updateUserById(existing, { ban_duration: SYNTHETIC_BAN });
      if (!banErr) return existing;
      console.error("sample-ops: re-banning the synthetic user failed", { kind, lang, error: banErr.message });
      return null;
    }
    console.error("sample-ops: the synthetic address belongs to a login this function did not create", { kind, lang });
    return null;
  }
  console.error("sample-ops: creating the synthetic user failed", { kind, lang, error: error?.message });
  return null;
}

export async function handle(req: Request, deps: Deps): Promise<Response> {
  if (req.method === "OPTIONS") return preflight();
  try {
    // pg_cron sends X-Cron-Secret; a super-admin may run it by hand with a JWT.
    const auth = req.headers.get("X-Cron-Secret")
      ? await requireCronSecret(deps, req)
      : await requireSuperAdmin(deps, req);
    if (!auth.ok) return auth.response;

    let body: ReseedBody = {};
    try { body = await req.json(); } catch { /* empty body is handled by the action check */ }
    if (body?.action !== "reseed") return json({ error: "Unknown action" }, 400);
    const force = body.force === true;

    const { data: existingRows, error: listErr } = await deps.admin
      .from("organizations").select("sample_kind, sample_lang").not("sample_kind", "is", null) as unknown as {
        data: Array<{ sample_kind: string; sample_lang: string }> | null; error: { message: string } | null;
      };
    if (listErr) return json({ error: `sample lookup failed: ${listErr.message}` }, 500);
    const have = new Set((existingRows ?? []).map((r) => `${r.sample_kind}/${r.sample_lang}`));

    let provisioned = 0;
    let failed = 0;
    for (const { kind, lang } of SAMPLE_PAIRS) {
      if (have.has(`${kind}/${lang}`)) continue;
      const userId = await ensureSyntheticUser(deps, kind, lang);
      if (!userId) { failed += 1; continue; }
      const { error } = await deps.admin.rpc("provision_sample_org", {
        p_kind: kind, p_lang: lang, p_artist_user_id: userId, p_features: featuresFor(lang),
      });
      if (error) {
        console.error("sample-ops: provision_sample_org failed", { kind, lang, error: error.message });
        // Do not leave an orphan login behind: the next run creates a fresh one.
        await deps.admin.auth.admin.deleteUser(userId);
        failed += 1;
        continue;
      }
      provisioned += 1;
    }

    const { data: reseeded, error: reseedErr } = await deps.admin.rpc("reseed_sample_orgs", { p_force: force });
    if (reseedErr) {
      console.error("sample-ops: reseed_sample_orgs failed", { error: reseedErr.message });
      return json({ ok: false, provisioned, error: `reseed failed: ${reseedErr.message}` }, 500);
    }
    const reseededCount = typeof reseeded === "number" ? reseeded : 0;

    // reseed_sample_orgs swallows a per-org failure so one broken sample cannot stop the
    // others. Ask which samples are still not from today (or the current seed version), so
    // a failed reseed reaches cron health instead of leaving a stale sample behind a 200.
    const { data: staleRows, error: staleErr } = await deps.admin.rpc("sample_stale_samples");
    if (staleErr) {
      console.error("sample-ops: stale check failed", { error: staleErr.message });
      return json({ ok: false, provisioned, reseeded: reseededCount, error: `stale check failed: ${staleErr.message}` }, 500);
    }
    const stale = Array.isArray(staleRows) ? (staleRows as string[]) : [];
    if (stale.length > 0) {
      console.error("sample-ops: samples left stale after the reseed", { stale });
      return json({ ok: false, provisioned, reseeded: reseededCount, stale }, 500);
    }

    // A pair that could not be provisioned must reach the health console: a 500 shows as
    // a failing cron, while the work that did succeed above stays done.
    if (failed > 0) return json({ ok: false, provisioned, reseeded: reseededCount, failed }, 500);
    return json({ ok: true, provisioned, reseeded: reseededCount });
  } catch (e) {
    console.error("sample-ops error", e);
    return json({ error: (e as Error).message }, 500);
  }
}

if (import.meta.main) Deno.serve((req) => handle(req, realDeps()));
