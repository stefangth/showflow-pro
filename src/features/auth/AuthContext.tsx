import { createContext, useContext, useEffect, useMemo, useRef, useState, type ReactNode } from 'react';
import { useQueryClient } from '@tanstack/react-query';
import { supabase } from '@/integrations/supabase/client';
import { setActiveOrg } from '@/integrations/supabase/activeOrg';
import type { User, Session } from '@supabase/supabase-js';
import type { AppRole } from '@/config/app.config';
import { fetchMyMemberships, type Membership, type Organization } from '@/data/orgs';
import { fetchIsSuperAdmin, fetchAllOrgs } from '@/data/platform';
import { claimMyInvitations } from '@/data/invitations';
import { realOrgs } from '@/lib/sample';
import { rolesForOrg, effectiveHasRole, effectiveOrgs } from './orgRoles';
import { REALTIME_INVALIDATIONS, createInvalidationBatcher } from './realtimeInvalidations';
import { resolveSessionIdentity, computeAuthReady, bootstrapAuth, type SessionIdentityHandlers } from './sessionState';
import { maybeDevAutoLogin } from './devAutoLogin';

export interface ViewAsUser {
  id: string;
  email: string;
  roles: AppRole[];
}

export interface AuthContextType {
  user: User | null;
  session: Session | null;
  roles: AppRole[];
  /** Org memberships for the signed-in user (all orgs). */
  memberships: Membership[];
  /** Organizations the user belongs to (deduped). */
  orgs: Organization[];
  /** The active organization (switcher selection), or null if the user has none. */
  currentOrg: Organization | null;
  /** True if the signed-in user is a platform (super) admin. */
  isSuperAdmin: boolean;
  /**
   * Switch the active org; persists the choice and refetches org-scoped data. An org this
   * client has not seen yet (just created) is loaded first. Resolves true once the org is
   * active; false, having changed nothing, when the org is still unknown after the reload.
   */
  switchOrg: (orgId: string) => Promise<boolean>;
  /** Re-fetch memberships/orgs for the signed-in user (e.g. after an org rename). Returns the fresh org list. */
  refreshOrgs: () => Promise<Organization[]>;
  loading: boolean;
  signIn: (email: string, password: string) => Promise<void>;
  signOut: () => Promise<void>;
  hasRole: (role: AppRole) => boolean;
  /** Set by EditorContext to simulate a different role in the UI. Never affects DB access. */
  viewAsRole: AppRole | null;
  setViewAsRole: (role: AppRole | null) => void;
  /** Set by editor toolbar to simulate a different user identity in the UI. Never affects DB access. */
  viewAsUser: ViewAsUser | null;
  setViewAsUser: (u: ViewAsUser | null) => void;
}

// Exported (only) so the shared test harness (src/test/renderWithProviders.tsx) can mount
// a lightweight test-only `AuthContext.Provider` — real `AuthProvider` performs a live
// Supabase auth bootstrap that has no place in a unit-test render. Application code should
// keep consuming `useAuth()`, never this context object directly.
export const AuthContext = createContext<AuthContextType | undefined>(undefined);

export function AuthProvider({ children }: { children: ReactNode }) {
  const queryClient = useQueryClient();
  const [user, setUser] = useState<User | null>(null);
  const [session, setSession] = useState<Session | null>(null);
  const [memberships, setMemberships] = useState<Membership[]>([]);
  const [currentOrgId, setCurrentOrgId] = useState<string | null>(
    () => localStorage.getItem('showflow.currentOrg'),
  );
  const [isSuperAdmin, setIsSuperAdmin] = useState(false);
  const [allOrgs, setAllOrgs] = useState<Organization[]>([]);
  const [viewAsRole, setViewAsRole] = useState<AppRole | null>(null);
  const [viewAsUser, setViewAsUserState] = useState<ViewAsUser | null>(null);
  // Readiness is DERIVED, not an imperatively-toggled flag: `bootstrapped` flips
  // once the initial session check settles, and `identityUserId` is the user id
  // identity is currently loaded for. `loading` below is computed from these so
  // no render can treat a half-loaded identity as authoritative. See sessionState.ts.
  const [bootstrapped, setBootstrapped] = useState(false);
  const [identityUserId, setIdentityUserId] = useState<string | null>(null);
  // Tracks whether any real resolution has landed, so a failed initial-session
  // bootstrap can't clobber a good signed-in state an auth event already set.
  const resolvedRef = useRef(false);
  // User ids we've already run the invite self-heal for this session, so
  // claim_my_invitations fires once per user (first resolution) instead of on
  // every token refresh / org switch — it's a server-side no-op after the first call.
  const claimedInvitesRef = useRef<Set<string>>(new Set());

  const setViewAsUser = (u: ViewAsUser | null) => {
    setViewAsUserState(u);
    if (u) setViewAsRole(null);
  };

  const membershipOrgs = useMemo<Organization[]>(() => {
    const byId = new Map<string, Organization>();
    for (const m of memberships) if (m.organizations) byId.set(m.organizations.id, m.organizations);
    return Array.from(byId.values());
  }, [memberships]);

  const orgs = effectiveOrgs(isSuperAdmin, allOrgs, membershipOrgs);
  // Fallback prefers a real org: a shared sample workspace is only entered on purpose.
  const currentOrg = orgs.find((o) => o.id === currentOrgId) ?? realOrgs(orgs)[0] ?? orgs[0] ?? null;
  // Latest org list for async callers (switchOrg) whose render closure may be stale.
  const orgsRef = useRef<Organization[]>(orgs);
  useEffect(() => { orgsRef.current = orgs; }, [orgs]);
  /** Roles are scoped to the active org, so hasRole() keeps its signature. */
  const roles = rolesForOrg(memberships, currentOrg?.id ?? null);

  // Mirror the active org onto every PostgREST request, so the org_isolation policy
  // can narrow rows server-side (see integrations/supabase/activeOrg.ts). Tracks the
  // DERIVED currentOrg, not currentOrgId, because the latter is null until a switch
  // and the effective org falls back to orgs[0]. Assigned during render rather than
  // in an effect: effects run after children mount, so the first query of a newly
  // entered org would otherwise go out under the previous org's header. The setter
  // is an idempotent write to a module variable, so a double render is harmless.
  setActiveOrg(currentOrg?.id ?? null);

  // `loading` for route guards: true until identity is resolved for the current
  // user. Derived so the sign-in / account-switch flash is impossible by
  // construction (user changes → not ready until identity catches up), not raced
  // away by toggling a flag at the right moment. See computeAuthReady.
  const loading = !computeAuthReady(bootstrapped, user?.id ?? null, identityUserId);

  const switchOrg = async (orgId: string): Promise<boolean> => {
    // currentOrg is derived from `orgs`, and falls back to orgs[0] for an id it does not
    // contain. An org created after identity loaded (a fresh demo org entered from the
    // platform console) is not in the cached list, so selecting it would silently keep
    // the previous org. Load it first, and refuse (writing nothing) if it is still unknown,
    // so a failed or foreign lookup can never land the user in a different tenant.
    if (!orgsRef.current.some((o) => o.id === orgId)) {
      const fresh = await refreshOrgs();
      if (!fresh.some((o) => o.id === orgId)) return false;
    }
    setCurrentOrgId(orgId);
    localStorage.setItem('showflow.currentOrg', orgId);
    // An impersonated user is an identity inside the org being LEFT: their roles are
    // membership-scoped, and they would not appear in the new org's user list, so the
    // UI offers no way to clear a stale one. Reset here rather than at each call site —
    // the sidebar switcher, the editor toolbar, the platform console's "enter org" and
    // the suspended-org screen all route through this function.
    setViewAsUserState(null);
    queryClient.invalidateQueries();
    return true;
  };

  const refreshOrgs = async (): Promise<Organization[]> => {
    if (!user?.id) return orgsRef.current;
    return loadIdentity(user.id, { preserveOnError: true });
  };

  /** Fetch memberships + super-admin status (+ all orgs for super-admins); default the active org. */
  const loadIdentity = async (
    userId: string,
    opts: { preserveOnError?: boolean } = {},
  ): Promise<Organization[]> => {
    // Best-effort self-heal (once per user per session): reconcile any pending invitations
    // for this user's email BEFORE reading memberships, so an invitee who arrived via
    // recovery/plain-login (never hitting /accept-invite) still lands with membership +
    // artist profile. Skipped on later resolutions (token refresh, org switch) since it's a
    // no-op then. Never blocks bootstrap.
    if (!claimedInvitesRef.current.has(userId)) {
      try {
        await claimMyInvitations(supabase);
        // Mark done only AFTER it succeeds, so a transient failure retries on the next
        // identity resolution instead of silently disabling self-heal for the session.
        claimedInvitesRef.current.add(userId);
      } catch { /* non-fatal; will retry on the next resolution */ }
    }
    let fetchedMemberships: Membership[] = [];
    let fetchedSuper = false;
    let fetchedAll: Organization[] = [];
    let failed = false;
    try {
      fetchedMemberships = await fetchMyMemberships(supabase, userId);
    } catch {
      failed = true;
    }
    try {
      const su = await fetchIsSuperAdmin(supabase, userId);
      fetchedAll = su ? await fetchAllOrgs(supabase) : [];
      fetchedSuper = su;
    } catch {
      failed = true;
    }
    // A refresh of a live session must not downgrade it on a transient error: keep every
    // piece of identity state as it is and report the list already known. Only the initial
    // load falls back to empty (no membership / not a super-admin).
    if (failed && opts.preserveOnError) return orgsRef.current;
    setMemberships(fetchedMemberships);
    if (fetchedMemberships.length > 0) {
      setCurrentOrgId((prev) => prev
        ?? fetchedMemberships.find((m) => m.organizations && !m.organizations.sample_kind)?.org_id
        ?? fetchedMemberships[0]?.org_id ?? null);
    }
    setIsSuperAdmin(fetchedSuper);
    setAllOrgs(fetchedAll);
    // The list the state above now resolves to, for callers that must not read a stale
    // closure. Written here, not only in the sync effect, so a switchOrg continuing right
    // after refreshOrgs already sees it and does not fetch again.
    const byId = new Map<string, Organization>();
    for (const m of fetchedMemberships) if (m.organizations) byId.set(m.organizations.id, m.organizations);
    const fresh = effectiveOrgs(fetchedSuper, fetchedAll, Array.from(byId.values()));
    orgsRef.current = fresh;
    return fresh;
  };

  /** Reset all identity + impersonation state for a signed-out session. */
  const clearIdentity = () => {
    setMemberships([]);
    setCurrentOrgId(null);
    setIsSuperAdmin(false);
    setAllOrgs([]);
    localStorage.removeItem('showflow.currentOrg');
    setViewAsRole(null);
    setViewAsUserState(null);
    localStorage.removeItem('showflow_editor_mode');
  };

  /**
   * Flip readiness once identity has settled for `userId` (null when signed out).
   * Called from resolveSessionIdentity's finally — strictly after loadIdentity /
   * clearIdentity — so `loading` only clears when identity for the current user
   * is in place (isSuperAdmin/currentOrg populated), never mid-load.
   */
  const markResolved = (userId: string | null) => {
    resolvedRef.current = true;
    setIdentityUserId(userId);
    setBootstrapped(true);
  };

  useEffect(() => {
    // session/user are set synchronously (plain setters are lock-safe). The
    // async identity load runs inside resolveSessionIdentity, which calls
    // markResolved once it settles. Guards read the DERIVED `loading` (see
    // computeAuthReady), so the moment `user` changes they show the spinner
    // until identity for that user is loaded — no flag to sequence, no flash.
    const identityHandlers: SessionIdentityHandlers = { loadIdentity: async (id) => { await loadIdentity(id); }, clearIdentity, markResolved };
    // Flipped on unmount so the bootstrap's retry/backoff loop stops touching
    // state against a dead provider (StrictMode double-invoke, HMR, test remounts).
    let cancelled = false;

    const { data: { subscription } } = supabase.auth.onAuthStateChange(
      (_event, session) => {
        setSession(session);
        setUser(session?.user ?? null);
        // Defer only the identity load: it issues Supabase calls, which can
        // deadlock if run synchronously inside the auth state-change callback.
        setTimeout(() => { void resolveSessionIdentity(session, identityHandlers); }, 0);
      }
    );

    // Initial-session bootstrap, hardened against a stalled auth lock. Under
    // multi-tab contention getSession() can time out or hang; awaiting it once
    // with no catch (the old code) stranded the guards on the spinner forever.
    // bootstrapAuth retries with backoff and, failing that, degrades to
    // signed-out so the app can never spin indefinitely. See sessionState.ts.
    void bootstrapAuth({
      getSession: async () => (await supabase.auth.getSession()).data.session,
      applySession: (session) => {
        setSession(session);
        setUser(session?.user ?? null);
      },
      resolve: (session) => resolveSessionIdentity(session, identityHandlers),
      // Abandon the bootstrap once the provider unmounts, or once any real
      // resolution has landed (e.g. an onAuthStateChange event beat the retries)
      // — so a slow attempt can neither clobber a good signed-in state nor keep
      // retrying. onAuthStateChange stays subscribed, so the app self-heals the
      // moment the lock frees.
      shouldAbort: () => cancelled || resolvedRef.current,
      // Last resort when the session can never be established (a deadlocked
      // cross-tab auth lock): settle as signed-out so the guards leave the
      // spinner instead of hanging forever. bootstrapAuth only calls this when
      // shouldAbort() is false, so it never clobbers an already-resolved state.
      degrade: () => {
        setSession(null);
        setUser(null);
        clearIdentity();
        markResolved(null);
      },
    });

    // DEV-ONLY: auto sign-in on the local Vite dev server when opted in via
    // `VITE_DEV_AUTOLOGIN=true` (+ VITE_DEV_AUTOLOGIN_EMAIL/PASSWORD in .env), so
    // gated routes render without the login screen. `import.meta.env.DEV` is
    // statically false in every production build, so Vite dead-strips this whole
    // block (and the credential reads) from deployed bundles — it can never run
    // on a hosted server. onAuthStateChange (subscribed above) picks up the
    // resulting session. See devAutoLogin.ts for the full safety model.
    if (import.meta.env.DEV) {
      void maybeDevAutoLogin(supabase.auth, {
        optedIn: import.meta.env.VITE_DEV_AUTOLOGIN === 'true',
        email: import.meta.env.VITE_DEV_AUTOLOGIN_EMAIL as string | undefined,
        password: import.meta.env.VITE_DEV_AUTOLOGIN_PASSWORD as string | undefined,
      });
    }

    return () => {
      cancelled = true;
      subscription.unsubscribe();
    };
  }, []);

  // Realtime: global cache invalidation for all queried tables
  useEffect(() => {
    if (!user) return;
    // Bursts (a demo reset, a bulk import) are batched so each refetch can finish.
    const batcher = createInvalidationBatcher((key) => {
      void queryClient.invalidateQueries({ queryKey: key });
    });
    const channels = REALTIME_INVALIDATIONS.map(({ table, keys }) =>
      supabase
        .channel(`rt-${table}`)
        .on('postgres_changes', { event: '*', schema: 'public', table }, () => batcher.push(keys))
        .subscribe()
    );
    return () => {
      batcher.dispose();
      channels.forEach(ch => supabase.removeChannel(ch));
    };
  }, [user, queryClient]);

  const signIn = async (email: string, password: string) => {
    const { error } = await supabase.auth.signInWithPassword({ email, password });
    if (error) throw error;
  };

  const signOut = async () => {
    setViewAsRole(null);
    setViewAsUserState(null);
    localStorage.removeItem('showflow_editor_mode');
    const { error } = await supabase.auth.signOut();
    if (error) throw error;
  };

  const hasRole = (role: AppRole) =>
    effectiveHasRole({ isSuperAdmin, viewAsUser, viewAsRole, roles, role });

  return (
    <AuthContext.Provider value={{ user, session, roles, memberships, orgs, currentOrg, isSuperAdmin, switchOrg, refreshOrgs, loading, signIn, signOut, hasRole, viewAsRole, setViewAsRole, viewAsUser, setViewAsUser }}>
      {children}
    </AuthContext.Provider>
  );
}

/** Returns the effective user id for identity-scoped queries (impersonation-aware). */
export function useEffectiveUserId(): string | undefined {
  const ctx = useContext(AuthContext);
  if (!ctx) throw new Error('useEffectiveUserId must be used within AuthProvider');
  return ctx.viewAsUser?.id ?? ctx.user?.id;
}

export function useAuth() {
  const ctx = useContext(AuthContext);
  if (!ctx) throw new Error('useAuth must be used within AuthProvider');
  return ctx;
}
