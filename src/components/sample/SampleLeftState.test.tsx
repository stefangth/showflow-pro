import { beforeEach, describe, expect, it, vi } from "vitest";
import { fireEvent, waitFor } from "@testing-library/react";
import { MemoryRouter } from "react-router-dom";
import { render, screen } from "@/test/renderWithProviders";
import { createFakeSupabase } from "@/test/supabaseFake";
import { SampleLeftState } from "@/components/sample/SampleLeftState";
import { SAMPLE_RETURN_KEY } from "@/lib/sample";

const { client } = vi.hoisted(() => ({ client: {} as Record<string, unknown> }));
vi.mock("@/integrations/supabase/client", () => ({ supabase: client }));
vi.mock("sonner", () => ({ toast: { success: vi.fn(), error: vi.fn(), info: vi.fn(), warning: vi.fn() } }));
import { toast } from "sonner";

const org = (id: string, sample: string | null) =>
  ({ id, name: id, slug: id, status: "active", is_demo: false, sample_kind: sample, org_kind: "production", org_kind_set_at: null });
const sample = org("sample-1", "production");
const real = org("real-1", null);

type Fake = { calls: { table: string; args: unknown[] }[] };

function setup(opts: { orgs?: unknown[]; error?: boolean } = {}) {
  const fake = createFakeSupabase({
    "rpc:open_sample": opts.error ? { data: null, error: { message: "nope", code: "42501" } } : { data: "sample-1", error: null },
  } as never);
  for (const k of Object.keys(client)) delete client[k];
  Object.assign(client, fake);
  const switchOrg = vi.fn().mockResolvedValue(undefined);
  const refreshOrgs = vi.fn().mockResolvedValue([real, sample]);
  render(<MemoryRouter><SampleLeftState /></MemoryRouter>, {
    authOverrides: { currentOrg: sample as never, orgs: (opts.orgs ?? [real, sample]) as never, switchOrg, refreshOrgs } as never,
  });
  return fake as unknown as Fake;
}

const openCall = (f: Fake) => f.calls.find((c) => c.table === "rpc:open_sample");

describe("SampleLeftState", () => {
  beforeEach(() => { localStorage.clear(); vi.clearAllMocks(); });

  it("reopens from the stored return org, never the sample, and keeps the return key", async () => {
    localStorage.setItem(SAMPLE_RETURN_KEY, "real-1");
    const fake = setup();
    fireEvent.click(screen.getByRole("button", { name: "Open it again" }));
    await waitFor(() => expect(openCall(fake)).toBeDefined());
    expect(openCall(fake)?.args).toEqual([{ p_from_org: "real-1", p_lang: "en" }]);
    expect(localStorage.getItem(SAMPLE_RETURN_KEY)).toBe("real-1");
  });

  it("falls back to the first real org when nothing is stored", async () => {
    const fake = setup();
    fireEvent.click(screen.getByRole("button", { name: "Open it again" }));
    await waitFor(() => expect(openCall(fake)).toBeDefined());
    expect(openCall(fake)?.args).toEqual([{ p_from_org: "real-1", p_lang: "en" }]);
    expect(localStorage.getItem(SAMPLE_RETURN_KEY)).not.toBe("sample-1");
  });

  it("says so calmly when reopening fails", async () => {
    localStorage.setItem(SAMPLE_RETURN_KEY, "real-1");
    setup({ error: true });
    fireEvent.click(screen.getByRole("button", { name: "Open it again" }));
    await waitFor(() => expect(toast.error).toHaveBeenCalled());
  });

  it("links to Get running when the user has no real org", () => {
    setup({ orgs: [sample] });
    expect(screen.getByRole("link", { name: "Back to Get running" })).toBeInTheDocument();
  });
});
