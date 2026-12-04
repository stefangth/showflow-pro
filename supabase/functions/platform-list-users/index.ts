import { preflight, json } from "../_shared/http.ts";
import { requireSuperAdmin } from "../_shared/auth.ts";
import { realDeps, type Deps } from "../_shared/deps.ts";

interface MembershipRow { org_id: string; user_id: string; role: string; sample_until?: string | null }
interface OrgRow { id: string; name: string; sample_kind?: string | null }
interface ArtistRow { id: string; name: string; user_id: string | null; org_id: string }
interface ProfileRow { user_id: string; display_name: string | null }
interface InvitationRow { org_id: string; email: string; status: string }

export async function handle(req: Request, deps: Deps): Promise<Response> {
  if (req.method === "OPTIONS") return preflight();
  try {
    const auth = await requireSuperAdmin(deps, req);
    if (!auth.ok) return auth.response;
    const admin = deps.admin;

    const { data: page, error: listErr } = await admin.auth.admin.listUsers({ page: 1, perPage: 1000 });
    if (listErr) throw listErr;
    const truncated = page.users.length >= 1000;

    const [{ data: mships }, { data: orgs }, { data: artists }, { data: profiles }, { data: invites }] = await Promise.all([
      admin.from("org_memberships").select("org_id, user_id, role, sample_until"),
      admin.from("organizations").select("id, name, sample_kind"),
      admin.from("artists").select("id, name, user_id, org_id"),
      admin.from("profiles").select("user_id, display_name"),
      // Bounded + deterministic: the user page is capped at 1000, so cap the pending-invite
      // scan rather than reading every pending invitation platform-wide. Newest-first so that,
      // past the cap, it is the oldest (least relevant) pending invites that fall off rather
      // than an arbitrary PostgREST row order. Only invites matching a user on this page are
      // ever used downstream.
      admin.from("org_invitations").select("org_id, email, status").eq("status", "pending")
        .order("created_at", { ascending: false }).limit(5000),
    ]);
    const M = (mships ?? []) as unknown as MembershipRow[];
    const orgRows = (orgs ?? []) as unknown as OrgRow[];
    const orgName = new Map(orgRows.map((o) => [o.id, o.name]));
    // Shared sample orgs are not customer orgs: omit them from every user's list, and hide
    // the synthetic sample logins (only seats are in sample orgs, none is a visitor seat).
    // A real visitor holding a sample seat (sample_until set) stays listed as an account.
    const sampleOrgIds = new Set(orgRows.filter((o) => o.sample_kind != null).map((o) => o.id));
    const A = (artists ?? []) as unknown as ArtistRow[];
    const nameByUser = new Map(((profiles ?? []) as unknown as ProfileRow[]).map((p) => [p.user_id, p.display_name]));
    // Pending, not-yet-accepted invitations keyed `org_id|lower(email)`. Membership is created at
    // invite time, so a still-pending invitee already has an org_memberships row and shows in the
    // roster; this set is the only thing that distinguishes them from a fully-onboarded member.
    const pendingInvite = new Set(
      ((invites ?? []) as unknown as InvitationRow[]).map((i) => `${i.org_id}|${(i.email ?? "").toLowerCase()}`),
    );
    const now = deps.now().getTime();

    const visible = page.users.filter((u) => {
      const seats = M.filter((x) => x.user_id === u.id);
      if (seats.length === 0) return true;
      return !seats.every((m) => sampleOrgIds.has(m.org_id) && m.sample_until == null);
    });

    const users = visible.map((u) => {
      const byOrg = new Map<string, { org_id: string; org_name: string; roles: string[]; artist: { id: string; name: string } | null; invitePending: boolean }>();
      const emailKey = (u.email ?? "").toLowerCase();
      for (const m of M.filter((x) => x.user_id === u.id && !sampleOrgIds.has(x.org_id))) {
        const e = byOrg.get(m.org_id) ?? { org_id: m.org_id, org_name: orgName.get(m.org_id) ?? "Unknown", roles: [], artist: null, invitePending: false };
        e.roles.push(m.role);
        const art = A.find((a) => a.org_id === m.org_id && a.user_id === u.id);
        e.artist = art ? { id: art.id, name: art.name } : null;
        if (emailKey && pendingInvite.has(`${m.org_id}|${emailKey}`)) e.invitePending = true;
        byOrg.set(m.org_id, e);
      }
      const banned = (u as { banned_until?: string | null }).banned_until ?? null;
      return {
        id: u.id, email: u.email ?? null, display_name: nameByUser.get(u.id) ?? null,
        created_at: u.created_at, last_sign_in_at: u.last_sign_in_at ?? null,
        suspended: !!banned && new Date(banned).getTime() > now,
        memberships: Array.from(byOrg.values()),
      };
    });
    return json({ users, truncated });
  } catch (e) {
    console.error("platform-list-users error", e);
    return json({ error: (e as Error).message }, 500);
  }
}

if (import.meta.main) Deno.serve((req) => handle(req, realDeps()));
