import { describe, it, expect, vi, beforeEach } from "vitest";
import { act, render, waitFor } from "@testing-library/react";
import { QueryClientProvider } from "@tanstack/react-query";
import type { Session } from "@supabase/supabase-js";
import { createTestQueryClient } from "@/test/queryClient";

// AuthContext drives supabase.auth directly, which supabaseFake does not model.
const session = {
  user: { id: "u-1", email: "admin@acme.test" },
  access_token: "t",
} as unknown as Session;

vi.mock("@/integrations/supabase/client", () => ({
  supabase: {
    auth: {
      onAuthStateChange: () => ({ data: { subscription: { unsubscribe: () => {} } } }),
      getSession: () => Promise.resolve({ data: { session } }),
      signOut: () => Promise.resolve({ error: null }),
    },
    channel: () => ({ on: () => ({ subscribe: () => ({}) }) }),
    removeChannel: () => {},
  },
}));

const fetchMemberships = vi.hoisted(() => vi.fn());
vi.mock("@/data/orgs", () => ({
  fetchMyMemberships: fetchMemberships,
}));
fetchMemberships.mockImplementation(async () => [
    { org_id: "org-1", role: "admin", organizations: { id: "org-1", name: "Acme", slug: "acme", status: "active" } },
    { org_id: "org-2", role: "admin", organizations: { id: "org-2", name: "Beta", slug: "beta", status: "active" } },
]);
const platform = vi.hoisted(() => ({
  isSuperAdmin: false,
  failAllOrgs: false,
  allOrgs: [] as { id: string; name: string; slug: string; status: string }[],
}));
vi.mock("@/data/platform", () => ({
  fetchIsSuperAdmin: vi.fn(async () => platform.isSuperAdmin),
  fetchAllOrgs: vi.fn(async () => {
    if (platform.failAllOrgs) throw new Error("boom");
    return platform.allOrgs;
  }),
}));

import { AuthProvider, useAuth } from "./AuthContext";

let ctx: ReturnType<typeof useAuth>;

function Probe() {
  ctx = useAuth();
  return null;
}

async function renderAuth() {
  render(
    <QueryClientProvider client={createTestQueryClient()}>
      <AuthProvider>
        <Probe />
      </AuthProvider>
    </QueryClientProvider>,
  );
  await waitFor(() => expect(ctx.currentOrg?.id).toBe("org-1"));
}

beforeEach(() => {
  localStorage.setItem("showflow.currentOrg", "org-1");
  platform.isSuperAdmin = false;
  platform.failAllOrgs = false;
  platform.allOrgs = [];
  fetchMemberships.mockClear();
});

describe("switchOrg", () => {
  it("drops the impersonated user, whose identity belongs to the org being left", async () => {
    await renderAuth();
    act(() => ctx.setViewAsUser({ id: "u-9", email: "someone@acme.test", roles: ["producer"] }));
    expect(ctx.viewAsUser).not.toBeNull();

    await act(async () => { await ctx.switchOrg("org-2"); });

    await waitFor(() => expect(ctx.currentOrg?.id).toBe("org-2"));
    expect(ctx.viewAsUser).toBeNull();
  });

  it("still records the newly active org", async () => {
    await renderAuth();

    await act(async () => { await ctx.switchOrg("org-2"); });

    await waitFor(() => expect(ctx.currentOrg?.id).toBe("org-2"));
    expect(localStorage.getItem("showflow.currentOrg")).toBe("org-2");
  });

  it("enters an org created after identity loaded, instead of falling back to the first org", async () => {
    const org = (id: string, name: string) => ({ id, name, slug: id, status: "active" });
    platform.isSuperAdmin = true;
    platform.allOrgs = [org("org-1", "Acme")];
    await renderAuth();

    // A demo org is created while the console is open: the cached list has never seen it.
    platform.allOrgs = [org("org-1", "Acme"), org("org-3", "Fresh demo")];
    await act(async () => { await ctx.switchOrg("org-3"); });

    expect(ctx.currentOrg?.id).toBe("org-3");
  });

  it("switchOrg returns false and keeps the current org when the id is still unknown after refresh", async () => {
    await renderAuth();

    let result: boolean | undefined;
    await act(async () => { result = await ctx.switchOrg("org-9"); });

    expect(result).toBe(false);
    expect(ctx.currentOrg?.id).toBe("org-1");
    expect(localStorage.getItem("showflow.currentOrg")).toBe("org-1");
  });

  it("switchOrg to a known org does not refetch identity", async () => {
    await renderAuth();
    const before = fetchMemberships.mock.calls.length;

    let result: boolean | undefined;
    await act(async () => { result = await ctx.switchOrg("org-2"); });

    expect(result).toBe(true);
    expect(fetchMemberships.mock.calls.length).toBe(before);
  });

  const org = (id: string, name: string) => ({ id, name, slug: id, status: "active" });

  it("refreshOrgs keeps identity state and returns the known list when the fetch fails", async () => {
    platform.isSuperAdmin = true;
    platform.allOrgs = [org("org-1", "Acme"), org("org-2", "Beta")];
    await renderAuth();
    await waitFor(() => expect(ctx.orgs).toHaveLength(2));
    const before = ctx.orgs;

    platform.failAllOrgs = true;
    let returned: unknown;
    await act(async () => { returned = await ctx.refreshOrgs(); });

    expect(returned).toEqual(before);
    expect(ctx.isSuperAdmin).toBe(true);
    expect(ctx.orgs).toEqual(before);
    expect(ctx.memberships).toHaveLength(2);
    expect(ctx.currentOrg?.id).toBe("org-1");
  });

  it("switchOrg returns false and keeps the super-admin in place when the refresh fails", async () => {
    platform.isSuperAdmin = true;
    platform.allOrgs = [org("org-1", "Acme")];
    await renderAuth();

    platform.failAllOrgs = true;
    let result: boolean | undefined;
    await act(async () => { result = await ctx.switchOrg("org-3"); });

    expect(result).toBe(false);
    expect(ctx.isSuperAdmin).toBe(true);
    expect(ctx.currentOrg?.id).toBe("org-1");
    expect(localStorage.getItem("showflow.currentOrg")).toBe("org-1");
  });

  it("switchOrg right after refreshOrgs does not refetch identity", async () => {
    platform.isSuperAdmin = true;
    platform.allOrgs = [org("org-1", "Acme")];
    await renderAuth();

    platform.allOrgs = [org("org-1", "Acme"), org("org-3", "Fresh")];
    const before = fetchMemberships.mock.calls.length;
    let result: boolean | undefined;
    await act(async () => {
      await ctx.refreshOrgs();
      result = await ctx.switchOrg("org-3");
    });

    expect(result).toBe(true);
    expect(ctx.currentOrg?.id).toBe("org-3");
    expect(fetchMemberships.mock.calls.length - before).toBe(1);
  });
});
