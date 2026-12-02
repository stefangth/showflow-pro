import { describe, it, expect, vi, beforeEach } from "vitest";
import { fireEvent, waitFor } from "@testing-library/react";
import { MemoryRouter } from "react-router-dom";
import { renderWithProviders, screen } from "@/test/renderWithProviders";
import { createFakeSupabase } from "@/test/supabaseFake";
import type { QuickStartDate } from "@/lib/getRunning/quickStart";

const { client } = vi.hoisted(() => ({ client: {} as Record<string, unknown> }));
vi.mock("@/integrations/supabase/client", () => ({ supabase: client }));
vi.mock("sonner", () => ({ toast: { success: vi.fn(), error: vi.fn(), info: vi.fn(), warning: vi.fn() } }));

import { toast } from "sonner";
import { SendFirstAskStep } from "./SendFirstAskStep";

type InvokeResult = { data: unknown; error: unknown };

/** The dry run and the real send both invoke `open-offer-tier`; the fake's single seed per
 *  function cannot tell them apart, so its `invoke` is swapped for one that branches on the
 *  `dry_run` flag in the body, and records every body it was given. */
function seed(dry: InvokeResult, send: InvokeResult = { data: { offers_created: 12 }, error: null }) {
  for (const k of Object.keys(client)) delete client[k];
  const fake = createFakeSupabase({
    shows: { data: [{ id: "s1", program: "Messe Hamburg", sub_program: null, main_cast_slots: 2, status: "active" }], error: null },
    show_dates: { data: [], error: null },
    cities: { data: [{ id: "c1", name: "Hamburg", airtable_city_key: null }], error: null },
    show_cast_eligibility: { data: [], error: null },
    cast_city_priority: { data: [{ cast_id: "cast-1", priority: 1 }], error: null },
    casts: { data: [{ id: "cast-1", name: "Everyone", auto_kind: "everyone", auto_sync: true }], error: null },
    cast_members: { data: Array.from({ length: 12 }, (_, i) => ({ cast_id: "cast-1", artist_id: `a${i}` })), error: null },
    app_settings: { data: [], error: null },
  });
  const bodies: Record<string, unknown>[] = [];
  fake.functions.invoke = (name: string, opts?: { body?: unknown }) => {
    const body = (opts?.body ?? {}) as Record<string, unknown>;
    bodies.push({ name, ...body });
    return Promise.resolve(body.dry_run ? dry : send);
  };
  Object.assign(client, fake);
  return bodies;
}

const ORG = { id: "org-1", name: "Org", slug: "org", status: "active", is_demo: false, org_kind: "staffing" as const, org_kind_set_at: null };
const TARGET: QuickStartDate = { id: "d1", showId: "s1", date: "2026-12-12", cityId: "c1", session1: "19:30:00", status: "scheduled" };
const CANDIDATES = { data: { candidates: [{ id: "a1", name: "Lena" }, { id: "a2", name: "Mo" }], excluded: {} }, error: null };

function renderStep() {
  const onNotYet = vi.fn();
  const onSent = vi.fn();
  renderWithProviders(
    <MemoryRouter>
      <SendFirstAskStep orgId="org-1" target={TARGET} onNotYet={onNotYet} onSent={onSent} />
    </MemoryRouter>,
    { authOverrides: { currentOrg: ORG, roles: ["admin"], hasRole: (r) => r === "admin" } },
  );
  return { onNotYet, onSent };
}

beforeEach(() => {
  vi.mocked(toast.error).mockClear();
  vi.mocked(toast.success).mockClear();
});

describe("SendFirstAskStep", () => {
  it("shows the target date facts and who is asked first", async () => {
    seed(CANDIDATES);
    renderStep();
    expect(await screen.findByText("Messe Hamburg")).toBeInTheDocument();
    expect(await screen.findByText("Hamburg")).toBeInTheDocument();
    expect(screen.getByText("19:30")).toBeInTheDocument();
    expect(screen.getByText("2")).toBeInTheDocument();
    // The automatic team is shown by its localised name, with its active member count.
    expect(await screen.findByText("Everyone")).toBeInTheDocument();
    expect(await screen.findByText("12")).toBeInTheDocument();
  });

  it("runs the dry run first and enables Send only with candidates", async () => {
    const bodies = seed(CANDIDATES);
    renderStep();
    await waitFor(() => expect(screen.getByRole("button", { name: "Send the ask" })).toBeEnabled());
    expect(bodies[0]).toMatchObject({ name: "open-offer-tier", show_date_id: "d1", tier: 1, dry_run: true });
  });

  it("disables Send with nobody to ask, shows an unknown engine message as is, and links the ranking", async () => {
    seed({
      data: { candidates: [], excluded: { not_eligible: 3 }, message: "Something the app has no copy for" },
      error: null,
    });
    renderStep();
    expect(await screen.findByText("Something the app has no copy for")).toBeInTheDocument();
    expect(screen.getByText("Nobody can be asked yet")).toBeInTheDocument();
    expect(screen.getByRole("link", { name: "Fix the ranking" })).toHaveAttribute("href", "/settings?tab=casts-coverage");
    expect(screen.getByRole("button", { name: "Send the ask" })).toBeDisabled();
  });

  it("shows a known engine message in the app's own words", async () => {
    seed({ data: { candidates: [], excluded: {}, message: "No casts configured at tier 1 for this city" }, error: null });
    renderStep();
    expect(await screen.findByText("No cast is ranked first in this city.")).toBeInTheDocument();
    expect(screen.queryByText("No casts configured at tier 1 for this city")).not.toBeInTheDocument();
    expect(screen.getByRole("link", { name: "Fix the ranking" })).toHaveAttribute("href", "/settings?tab=casts-coverage");
  });

  it("points at skills when missing skills is the main reason", async () => {
    seed({
      data: {
        candidates: [],
        excluded: { missing_skills: 3, blocked: 1 },
        message: "All eligible artists already have offers, are blocked, or do not qualify",
      },
      error: null,
    });
    renderStep();
    expect(await screen.findByRole("link", { name: "Check skills" })).toHaveAttribute("href", "/settings?tab=skills");
  });

  it("points at who is available when blocked dates are the main reason", async () => {
    seed({ data: { candidates: [], excluded: { blocked: 4, missing_skills: 1 }, message: "x" }, error: null });
    renderStep();
    expect(await screen.findByRole("link", { name: "See who is available" })).toHaveAttribute("href", "/artists");
  });

  it("explains a 409 from the engine instead of asking to retry", async () => {
    seed({
      data: null,
      error: { context: new Response(JSON.stringify({ error: "Booking flow is off for this organization." }), { status: 409 }) },
    });
    renderStep();
    expect(await screen.findByText(/your booking flow is off/i)).toBeInTheDocument();
    expect(screen.getByRole("link", { name: "Open the booking flow" })).toHaveAttribute("href", "/settings?tab=booking");
    expect(screen.queryByText(/could not check who can be asked/i)).not.toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Send the ask" })).toBeDisabled();
  });

  it("asks to retry only when the failure is unknown", async () => {
    seed({ data: null, error: new Error("Failed to fetch") });
    renderStep();
    expect(await screen.findByText(/could not check who can be asked/i)).toBeInTheDocument();
  });

  it("sends tier 1 for the target date", async () => {
    const bodies = seed(CANDIDATES);
    const { onSent } = renderStep();
    await waitFor(() => expect(screen.getByRole("button", { name: "Send the ask" })).toBeEnabled());
    fireEvent.click(screen.getByRole("button", { name: "Send the ask" }));
    await waitFor(() => expect(onSent).toHaveBeenCalled());
    const real = bodies.filter((b) => !b.dry_run);
    expect(real).toEqual([{ name: "open-offer-tier", show_date_id: "d1", tier: 1 }]);
  });

  it("shows an error toast and stays put when sending fails", async () => {
    seed(CANDIDATES, { data: null, error: new Error("Flow is off") });
    const { onSent } = renderStep();
    await waitFor(() => expect(screen.getByRole("button", { name: "Send the ask" })).toBeEnabled());
    fireEvent.click(screen.getByRole("button", { name: "Send the ask" }));
    await waitFor(() => expect(toast.error).toHaveBeenCalledWith("Flow is off"));
    expect(onSent).not.toHaveBeenCalled();
  });

  it("closes on Not yet", async () => {
    seed(CANDIDATES);
    const { onNotYet } = renderStep();
    fireEvent.click(await screen.findByRole("button", { name: "Not yet" }));
    expect(onNotYet).toHaveBeenCalled();
  });
});
