import { describe, it, expect, vi, beforeEach, afterEach } from "vitest";
import { act, fireEvent, waitFor } from "@testing-library/react";
import { MemoryRouter } from "react-router-dom";
import { renderWithProviders, screen } from "@/test/renderWithProviders";
import i18n from "@/i18n";
import { createFakeSupabase } from "@/test/supabaseFake";

const { client } = vi.hoisted(() => ({ client: {} as Record<string, unknown> }));
vi.mock("@/integrations/supabase/client", () => ({ supabase: client }));
vi.mock("sonner", () => ({ toast: { success: vi.fn(), error: vi.fn(), info: vi.fn(), warning: vi.fn() } }));

import { toast } from "sonner";
import { SampleEntryCard } from "./SampleEntryCard";

type Role = "admin" | "producer" | "artist";

function setup(opts: { role: Role; sample?: boolean; seed?: Record<string, unknown> }) {
  const fake = createFakeSupabase({ "rpc:open_sample": { data: "sample-org", error: null }, ...opts.seed } as never);
  for (const k of Object.keys(client)) delete client[k];
  Object.assign(client, fake);
  renderWithProviders(
    <MemoryRouter>
      <SampleEntryCard />
    </MemoryRouter>,
    {
      authOverrides: {
        currentOrg: {
          id: "org-1", name: "Org", slug: "org", status: "active", is_demo: false,
          org_kind: "production", org_kind_set_at: null,
          sample_kind: opts.sample ? "production" : null,
        } as never,
        roles: [opts.role],
        hasRole: (r: string) => r === opts.role,
      },
    },
  );
  return fake as unknown as { calls: { table: string; args: unknown[] }[] };
}

describe("SampleEntryCard", () => {
  beforeEach(async () => {
    vi.clearAllMocks();
    await i18n.changeLanguage("en");
  });
  afterEach(() => vi.restoreAllMocks());

  it("is hidden for an artist", () => {
    setup({ role: "artist" });
    expect(screen.queryByTestId("sample-entry-card")).toBeNull();
  });

  it("is hidden inside a sample org", () => {
    setup({ role: "admin", sample: true });
    expect(screen.queryByTestId("sample-entry-card")).toBeNull();
  });

  it("shows for a producer", () => {
    setup({ role: "producer" });
    expect(screen.getByText("See a finished example")).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Open the sample" })).toBeInTheDocument();
  });

  it("opens the sample with the current org and the rendered language, not the browser's", async () => {
    vi.spyOn(window.navigator, "language", "get").mockReturnValue("de-DE");
    // The app renders English (as AppLayout forces when language_packages is off) while the browser prefers German.
    const fake = setup({ role: "admin" });
    await act(async () => { await i18n.changeLanguage("en"); });
    fireEvent.click(screen.getByRole("button", { name: "Open the sample" }));
    await waitFor(() => {
      expect(fake.calls).toContainEqual(
        expect.objectContaining({ table: "rpc:open_sample", args: [{ p_from_org: "org-1", p_lang: "en" }] }),
      );
    });
  });

  it("disables the button while opening", async () => {
    setup({ role: "admin" });
    fireEvent.click(screen.getByRole("button", { name: "Open the sample" }));
    await waitFor(() => expect(screen.getByRole("button")).toBeDisabled());
  });

  it("toasts an error when opening fails", async () => {
    setup({ role: "admin", seed: { "rpc:open_sample": { data: null, error: { message: "boom" } } } });
    fireEvent.click(screen.getByRole("button", { name: "Open the sample" }));
    await waitFor(() => expect(toast.error).toHaveBeenCalled());
  });
});
