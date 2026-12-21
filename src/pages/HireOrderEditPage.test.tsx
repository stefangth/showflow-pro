import { describe, expect, it, vi, beforeEach } from "vitest";
import { act, fireEvent, screen, waitFor, within } from "@testing-library/react";
import { MemoryRouter, Routes, Route } from "react-router-dom";
import { renderWithProviders } from "@/test/renderWithProviders";
import { createTestQueryClient } from "@/test/queryClient";
import { createFakeSupabase, type ArraySeedEntry, type TableSeed } from "@/test/supabaseFake";

// Same harness as HireOrderDetailPage.test.tsx: a call-recording fake swapped
// into a hoisted holder (never a hand-rolled vi.mock chain), useAuth as a
// vi.fn() so each test picks the org/role, and a real MemoryRouter (the page
// reads useParams/useNavigate for real).
const { client } = vi.hoisted(() => ({ client: {} as Record<string, unknown> }));
vi.mock("@/integrations/supabase/client", () => ({ supabase: client }));
vi.mock("@/features/auth/AuthContext", () => ({ useAuth: vi.fn() }));
// Spy, not a stub: the REAL rows still render, but the props each field row is
// handed are recorded per render. Unlike the DOM this keeps a history, so the
// FIRST interactive render stays inspectable after act() settles everything.
vi.mock("@/components/hireOrders/edit/FieldSection", async (orig) => {
  const actual = await orig<typeof import("@/components/hireOrders/edit/FieldSection")>();
  return { ...actual, FieldSection: vi.fn(actual.FieldSection) };
});

function seedClient(seed: Record<string, TableSeed>) {
  for (const key of Object.keys(client)) delete client[key];
  Object.assign(client, createFakeSupabase(seed));
}

import { useAuth } from "@/features/auth/AuthContext";
import HireOrderEditPage from "./HireOrderEditPage";
import { FieldSection } from "@/components/hireOrders/edit/FieldSection";
import { createSingleFlightRunner } from "@/lib/singleFlight";

function authAs(role: "admin" | "producer" = "producer", orgId = "org-1") {
  vi.mocked(useAuth).mockReturnValue({
    currentOrg: { id: orgId, name: "Aurora Productions", slug: "aurora" },
    hasRole: (r: string) => r === role,
    roles: [role],
  } as never);
}

/** Exercises all four FieldSource values across the twelve order fields. */
const DATA = {
  artist_name: { value: "Ada Lovelace", source: "showflow" },
  recipient_email: { value: "ada@example.com", source: "showflow" },
  role: { value: "Lead vocalist", source: "showflow" },
  cast: { value: "Berlin 1", source: "sheet" },
  date: { value: "2026-02-01", source: "showflow" },
  venue: { value: "Main Hall", source: "showflow" },
  city: { value: "Berlin", source: "showflow" },
  duration_min: { value: 90, source: "showflow" },
  sessions: { value: ["19:00", "21:00"], source: "showflow" },
  fee: { value: 4500, source: "manual" },
  currency: { value: "EUR", source: "default" },
  notes: { value: "Bring own mic", source: "manual" },
};

const V1 = "2026-01-10T09:00:00.000001+00:00";

/** hire_orders seed: the order row for the fetch, and for a save filtered on the
 *  order's own version a returned row (the fake keeps the version unchanged, so any
 *  number of saves in one test match). A save expecting another version gets the
 *  plain row, not a list, and fails as a conflict, just as no row would. */
function hireOrdersSeed(orderRow: Record<string, unknown> | null): TableSeed {
  if (!orderRow) return { data: null, error: null };
  return [
    { when: { updated_at: orderRow.updated_at }, data: [{ updated_at: orderRow.updated_at }], error: null },
    { data: orderRow, error: null },
  ];
}

function order(overrides: Record<string, unknown> = {}) {
  return {
    id: "ho-1",
    order_no: "HO-2026-0201-1",
    status: "draft",
    booking_id: "bk-1",
    artist_id: "ar-1",
    show_date_id: "sd-1",
    org_id: "org-1",
    fee_amount: 4500,
    fee_currency: "EUR",
    terms_variant: "standard",
    pdf_path: null,
    created_at: "2026-01-10T09:00:00Z",
    updated_at: V1,
    issued_at: null,
    countersigned_at: null,
    data: DATA,
    artists: { name: "Ada Lovelace" },
    ...overrides,
  };
}

const LETTERHEAD_READY = { legal_name: "Aurora Productions GmbH", address_lines: [], registration_line: "" };
const PREVIEW_PDF_B64 = "QUJD";

const LETTERHEAD_SEED: ArraySeedEntry = {
  when: { key: "hire_order_letterhead" },
  data: [{ key: "hire_order_letterhead", org_id: null, value: LETTERHEAD_READY }],
  error: null,
};

/** A terms setting whose template actually HAS clauses.
 *
 *  The Issue button now shares one readiness rule with the slide-over, the bulk bar
 *  and the edge function's `issueOne`, and that rule requires the order's variant to
 *  resolve to at least one clause (`missing_terms`). A test that expects Issue to be
 *  ENABLED therefore has to seed real clauses: an org whose only template is empty is
 *  one the server refuses to issue for, so the older empty-clause seeds described a
 *  state where an enabled button was the bug. */
function termsSeed(templates: { id: string; name: string }[], defaultId: string): ArraySeedEntry {
  return {
    when: { key: "hire_order_terms" },
    data: [{
      org_id: "org-1",
      value: {
        templates: templates.map((t) => ({ ...t, clauses: [{ title: "Payment", body: "Paid within 14 days." }] })),
        default_id: defaultId,
      },
    }],
    error: null,
  };
}

// app_settings now serves TWO keyed queries per page load (hire_order_letterhead
// AND hire_order_terms, added for the dynamic terms picker) -- a single-object
// seed would return the SAME row to both queries regardless of key, so the
// letterhead row must be scoped with `when: { key }`. An unmatched key (terms,
// here) falls through to no rows, which resolveOrgSetting reads as "no
// override" and returns its own fallback default -- exactly what the
// letterhead-only tests below want.
function seedFor(orderRow: Record<string, unknown> | null, extra: Record<string, TableSeed> = {}) {
  seedClient({
    hire_orders: hireOrdersSeed(orderRow),
    app_settings: [
      {
        when: { key: "hire_order_letterhead" },
        data: [{ key: "hire_order_letterhead", org_id: null, value: LETTERHEAD_READY }],
        error: null,
      },
    ],
    "fn:generate-hire-orders": { data: { pdf_base64: PREVIEW_PDF_B64 }, error: null },
    ...extra,
  });
}

function renderPage(id = "ho-1", opts: { queryClient?: ReturnType<typeof createTestQueryClient> } = {}) {
  return renderWithProviders(
    <MemoryRouter initialEntries={[`/contracts/${id}/edit`]}>
      <Routes>
        <Route path="/contracts/:id/edit" element={<HireOrderEditPage />} />
        <Route path="/contracts/:id" element={<div>DETAIL STUB</div>} />
      </Routes>
    </MemoryRouter>,
    opts,
  );
}

function invokeCalls() {
  return (client.calls ?? []) as { table: string; method: string; args: unknown[] }[];
}
function updateCalls() {
  return invokeCalls().filter((c) => c.table === "hire_orders" && c.method === "update");
}
function previewInvokeCalls() {
  return invokeCalls().filter(
    (c) => c.table === "fn:generate-hire-orders" && c.method === "invoke" && (c.args[0] as { action?: string })?.action === "preview",
  );
}

describe("HireOrderEditPage", () => {
  beforeEach(() => authAs("producer"));

  it("renders the header with the mono order number and status badge", async () => {
    seedFor(order());
    renderPage();
    expect(await screen.findByText("HO-2026-0201-1")).toBeInTheDocument();
    expect(screen.getByText("HO-2026-0201-1")).toHaveClass("font-mono");
    expect(screen.getByText("Draft", { selector: "div" })).toBeInTheDocument();
    expect(document.body.textContent).not.toMatch(/[—–]/);
  });

  it("renders every field row with the chip matching its resolved source", async () => {
    seedFor(order());
    renderPage();
    await screen.findByText("HO-2026-0201-1");
    expect(within(screen.getByTestId("field-artist_name")).getByText("SF")).toBeInTheDocument();
    expect(within(screen.getByTestId("field-cast")).getByText("Sheet")).toBeInTheDocument();
    expect(within(screen.getByTestId("field-fee")).getByText("Manual")).toBeInTheDocument();
    expect(within(screen.getByTestId("field-currency")).getByText("Default")).toBeInTheDocument();
  });

  it("editing an input flips that field's chip to Manual and stages the patch", async () => {
    seedFor(order());
    renderPage();
    await screen.findByText("HO-2026-0201-1");
    expect(within(screen.getByTestId("field-role")).getByText("SF")).toBeInTheDocument();

    fireEvent.change(screen.getByLabelText("Role"), { target: { value: "Understudy" } });

    expect(within(screen.getByTestId("field-role")).getByText("Manual")).toBeInTheDocument();
    expect(screen.getByLabelText("Role")).toHaveValue("Understudy");
    // Untouched fields keep their original source unaffected by the edit.
    expect(within(screen.getByTestId("field-artist_name")).getByText("SF")).toBeInTheDocument();
  });

  it.each(["issued", "countersigned", "void"])(
    "renders read-only with a notice for %s orders, no inputs, no Save/Issue",
    async (status) => {
      seedFor(order({ status }));
      renderPage();
      expect(await screen.findByText(/can no longer be edited/i)).toBeInTheDocument();
      expect(screen.queryByLabelText("Role")).not.toBeInTheDocument();
      expect(screen.queryByRole("button", { name: /^save draft$/i })).not.toBeInTheDocument();
      expect(screen.queryByRole("button", { name: /issue and send/i })).not.toBeInTheDocument();
      expect(screen.getByRole("button", { name: /view contract/i })).toBeInTheDocument();
    },
  );

  it("Refresh from ShowFlow re-resolves non-manual fields from a fresh layer while preserving manual edits", async () => {
    seedFor(order(), {
      artists: { data: { name: "Ada Lovelace", email: "ada@example.com", cast_role: "Swing" }, error: null },
      show_dates: {
        data: {
          date: "2026-02-01", venue: "Grand Hall", duration_minutes: 120,
          session_1: "20:00", session_2: null, session_3: null,
          cities: { name: "Munich" },
        },
        error: null,
      },
    });
    renderPage();
    await screen.findByText("HO-2026-0201-1");

    fireEvent.click(screen.getByRole("button", { name: /refresh from showflow/i }));

    await waitFor(() => expect(screen.getByLabelText("Role")).toHaveValue("Swing"));
    expect(screen.getByLabelText("Venue")).toHaveValue("Grand Hall");
    expect(within(screen.getByTestId("field-role")).getByText("SF")).toBeInTheDocument();
    // The fee was already manual-sourced before the refresh — preserved as-is.
    expect(screen.getByLabelText("Engagement fee")).toHaveValue(4500);
    expect(within(screen.getByTestId("field-fee")).getByText("Manual")).toBeInTheDocument();
  });

  it("disables Refresh from ShowFlow for an unlinked (manual) order", async () => {
    seedFor(order({ show_date_id: null, artist_id: null }));
    renderPage();
    await screen.findByText("HO-2026-0201-1");
    expect(screen.getByRole("button", { name: /refresh from showflow/i })).toBeDisabled();
  });

  it("clearing a field with a showflow fallback keeps it empty instead of reverting, shows Manual, and saves the empty value", async () => {
    seedFor(order());
    renderPage();
    await screen.findByText("HO-2026-0201-1");
    expect(within(screen.getByTestId("field-role")).getByText("SF")).toBeInTheDocument();

    fireEvent.change(screen.getByLabelText("Role"), { target: { value: "" } });

    // The input must not silently snap back to the showflow fallback value.
    expect(screen.getByLabelText("Role")).toHaveValue("");
    expect(within(screen.getByTestId("field-role")).getByText("Manual")).toBeInTheDocument();

    fireEvent.click(screen.getByRole("button", { name: /^save draft$/i }));

    await waitFor(() => {
      const update = updateCalls().at(-1);
      expect(update).toBeDefined();
      const patch = update!.args[0] as { data?: Record<string, { value: unknown; source: string }> };
      expect(patch.data?.role).toEqual({ value: "", source: "manual" });
    });
  });

  it("re-typing a value into a previously-cleared field un-clears it back to a normal manual edit", async () => {
    seedFor(order());
    renderPage();
    await screen.findByText("HO-2026-0201-1");

    fireEvent.change(screen.getByLabelText("Role"), { target: { value: "" } });
    expect(within(screen.getByTestId("field-role")).getByText("Manual")).toBeInTheDocument();

    fireEvent.change(screen.getByLabelText("Role"), { target: { value: "Swing" } });
    expect(screen.getByLabelText("Role")).toHaveValue("Swing");
    expect(within(screen.getByTestId("field-role")).getByText("Manual")).toBeInTheDocument();
  });

  it("Save draft persists the resolved snapshot via updateHireOrderDraft and invalidates hire-orders", async () => {
    seedFor(order());
    const queryClient = createTestQueryClient();
    const invalidateSpy = vi.spyOn(queryClient, "invalidateQueries");
    renderPage("ho-1", { queryClient });
    await screen.findByText("HO-2026-0201-1");

    fireEvent.change(screen.getByLabelText("Role"), { target: { value: "Understudy" } });
    fireEvent.click(screen.getByRole("button", { name: /^save draft$/i }));

    await waitFor(() => {
      const update = updateCalls().at(-1);
      expect(update).toBeDefined();
      const patch = update!.args[0] as { data?: Record<string, { value: unknown; source: string }>; fee_amount?: number };
      expect(patch.data?.role).toEqual({ value: "Understudy", source: "manual" });
      expect(patch.fee_amount).toBe(4500);
    });
    await waitFor(() => expect(invalidateSpy).toHaveBeenCalledWith({ queryKey: ["hire-orders"] }));
  });

  it("a save someone else beat is refused, and after a reload the typed values land on their version", async () => {
    seedFor(order());
    const queryClient = createTestQueryClient();
    renderPage("ho-1", { queryClient });
    await screen.findByText("HO-2026-0201-1");
    fireEvent.change(screen.getByLabelText("Role"), { target: { value: "Swing" } });

    // Meanwhile someone else saved a new venue: the row is at V2 now.
    const V2 = "2026-01-10T09:05:00.000002+00:00";
    const theirs = order({ updated_at: V2, data: { ...DATA, venue: { value: "Studio B", source: "manual" } } });
    seedFor(theirs, {
      hire_orders: [
        { when: { updated_at: V1 }, data: [], error: null },
        { when: { updated_at: V2 }, data: [{ updated_at: V2 }], error: null },
        { data: theirs, error: null },
      ],
    });

    fireEvent.click(screen.getByRole("button", { name: /^save draft$/i }));
    await waitFor(() => expect(updateCalls().length).toBeGreaterThan(0));
    // Refused: the venue on screen is still the one this page read, the typed role stays.
    expect(screen.getByLabelText("Venue")).toHaveValue("Main Hall");
    expect(screen.getByLabelText("Role")).toHaveValue("Swing");

    // Reload (what the toast's button does): their venue arrives, the typed role stays.
    await act(async () => { await queryClient.invalidateQueries({ queryKey: ["hire-orders"] }); });
    await waitFor(() => expect(screen.getByLabelText("Venue")).toHaveValue("Studio B"));
    expect(screen.getByLabelText("Role")).toHaveValue("Swing");

    invokeCalls().length = 0;
    fireEvent.click(screen.getByRole("button", { name: /^save draft$/i }));
    await waitFor(() => expect(updateCalls().length).toBeGreaterThan(0));
    expect(invokeCalls()).toContainEqual({ table: "hire_orders", method: "eq", args: ["updated_at", V2] });
    const patch = updateCalls().at(-1)!.args[0] as { data: Record<string, { value: unknown }> };
    expect(patch.data.venue.value).toBe("Studio B");
    expect(patch.data.role.value).toBe("Swing");
  });

  it("a cleared field and a picked terms template survive the re-seed after a reload", async () => {
    const V2 = "2026-01-10T09:05:00.000002+00:00";
    const settings = [LETTERHEAD_SEED, termsSeed([{ id: "tpl-a", name: "Standard" }, { id: "tpl-b", name: "VIP" }], "tpl-a")];
    const mine = order({ terms_variant: "tpl-a" });
    seedFor(mine, { app_settings: settings });
    const queryClient = createTestQueryClient();
    renderPage("ho-1", { queryClient });
    await screen.findByText("HO-2026-0201-1");

    fireEvent.change(screen.getByLabelText("Notes"), { target: { value: "" } });
    fireEvent.click(await screen.findByRole("radio", { name: "VIP" }));

    // Someone else saved a new venue (their terms and notes unchanged): this save is refused.
    const theirs = order({
      terms_variant: "tpl-a", updated_at: V2,
      data: { ...DATA, venue: { value: "Studio B", source: "manual" } },
    });
    seedFor(theirs, {
      app_settings: settings,
      hire_orders: [
        { when: { updated_at: V1 }, data: [], error: null },
        { when: { updated_at: V2 }, data: [{ updated_at: V2 }], error: null },
        { data: theirs, error: null },
      ],
    });
    fireEvent.click(screen.getByRole("button", { name: /^save draft$/i }));
    await waitFor(() => expect(updateCalls().length).toBeGreaterThan(0));

    await act(async () => { await queryClient.invalidateQueries({ queryKey: ["hire-orders"] }); });
    await waitFor(() => expect(screen.getByLabelText("Venue")).toHaveValue("Studio B"));
    expect(screen.getByLabelText("Notes")).toHaveValue("");
    expect(screen.getByRole("radio", { name: "VIP" })).toBeChecked();

    invokeCalls().length = 0;
    fireEvent.click(screen.getByRole("button", { name: /^save draft$/i }));
    await waitFor(() => expect(updateCalls().length).toBeGreaterThan(0));
    const patch = updateCalls().at(-1)!.args[0] as {
      data: Record<string, { value: unknown; source: string }>; terms_variant?: string;
    };
    expect(patch.data.notes).toEqual({ value: "", source: "manual" });
    expect(patch.terms_variant).toBe("tpl-b");
    expect(patch.data.venue.value).toBe("Studio B");
    expect(invokeCalls()).toContainEqual({ table: "hire_orders", method: "eq", args: ["updated_at", V2] });
  });

  it("a conflict before the page's own save has refetched does not re-seed from the stale order", async () => {
    // The first save writes V2, but every fetch still returns the order at V1 (the
    // refetch of that save has not caught up). The second save expects V2 and is refused.
    const V2 = "2026-01-10T09:05:00.000002+00:00";
    seedFor(order(), {
      hire_orders: [
        { when: { updated_at: V1 }, data: [{ updated_at: V2 }], error: null },
        { when: { updated_at: V2 }, data: [], error: null },
        { data: order(), error: null },
      ],
    });
    renderPage();
    await screen.findByText("HO-2026-0201-1");

    fireEvent.change(screen.getByLabelText("Role"), { target: { value: "Swing" } });
    fireEvent.click(screen.getByRole("button", { name: /^save draft$/i }));
    await waitFor(() => expect(updateCalls().length).toBeGreaterThan(0));
    await waitFor(() => expect(screen.getByRole("button", { name: /^save draft$/i })).not.toBeDisabled());

    fireEvent.change(screen.getByLabelText("Venue"), { target: { value: "Studio B" } });
    const before = updateCalls().length;
    fireEvent.click(screen.getByRole("button", { name: /^save draft$/i }));
    await waitFor(() => expect(updateCalls().length).toBeGreaterThan(before));
    expect(invokeCalls()).toContainEqual({ table: "hire_orders", method: "eq", args: ["updated_at", V2] });
    await waitFor(() => expect(screen.getByRole("button", { name: /^save draft$/i })).not.toBeDisabled());

    // The stale V1 order (older than the refused V2) must not replace the snapshot:
    // the saved role and the typed venue both stay.
    expect(screen.getByLabelText("Role")).toHaveValue("Swing");
    expect(screen.getByLabelText("Venue")).toHaveValue("Studio B");
  });

  it("preserves aggregate engagement dates when an editable field is re-resolved and the full snapshot is saved", async () => {
    const engagementDates = {
      value: [
        { show_date_id: "sd-1", date: "2026-02-01", venue: "Main Hall", city: "Berlin" },
        { show_date_id: "sd-2", date: "2026-02-02", venue: "Main Hall", city: "Berlin" },
      ],
      source: "showflow",
    };
    seedFor(order({ data: { ...DATA, engagement_dates: engagementDates } }), {
      artists: { data: { name: "Ada Lovelace", email: "ada@example.com", cast_role: "Swing" }, error: null },
      show_dates: {
        data: {
          date: "2026-02-01", venue: "Grand Hall", duration_minutes: 120,
          session_1: "20:00", session_2: null, session_3: null,
          cities: { name: "Munich" },
        },
        error: null,
      },
    });
    renderPage();
    await screen.findByText("HO-2026-0201-1");

    fireEvent.click(screen.getByRole("button", { name: /refresh from showflow/i }));
    await waitFor(() => expect(screen.getByLabelText("Role")).toHaveValue("Swing"));
    fireEvent.change(screen.getByLabelText("Role"), { target: { value: "Understudy" } });
    fireEvent.click(screen.getByRole("button", { name: /^save draft$/i }));

    await waitFor(() => {
      const update = updateCalls().at(-1);
      expect(update).toBeDefined();
      const patch = update!.args[0] as { data?: Record<string, { value: unknown; source: string }> };
      expect(patch.data?.engagement_dates).toEqual(engagementDates);
    });
  });

  describe("derived fee fields", () => {
    // A 3-date aggregate billed at 500 per date. `fee` is the TOTAL; the two
    // derived keys explain how it was reached and are not editable fields, so
    // resolveFields knows nothing about them.
    const PER_DATE_DATA = {
      ...DATA,
      fee: { value: 1500, source: "manual" },
      fee_basis: { value: "per_date", source: "manual" },
      fee_per_date: { value: 500, source: "manual" },
      engagement_dates: {
        value: [
          { show_date_id: "sd-1", date: "2026-02-01", venue: "Main Hall", city: "Berlin" },
          { show_date_id: "sd-2", date: "2026-02-02", venue: "Main Hall", city: "Berlin" },
          { show_date_id: "sd-3", date: "2026-02-03", venue: "Main Hall", city: "Berlin" },
        ],
        source: "showflow",
      },
    };

    async function saveAfter(edit: () => void) {
      seedFor(order({ data: PER_DATE_DATA, fee_amount: 1500 }));
      renderPage();
      await screen.findByText("HO-2026-0201-1");
      edit();
      fireEvent.click(screen.getByRole("button", { name: /^save draft$/i }));
      let patch: { data?: Record<string, unknown> } = {};
      await waitFor(() => {
        const update = updateCalls().at(-1);
        expect(update).toBeDefined();
        patch = update!.args[0] as { data?: Record<string, unknown> };
        expect(patch.data).toBeDefined();
      });
      return patch;
    }

    it("carries fee_basis and fee_per_date through an edit that leaves the fee alone", async () => {
      // Without this, fixing a typo in the notes silently strips the PDF's
      // per-date breakdown from an aggregate order.
      const patch = await saveAfter(() =>
        fireEvent.change(screen.getByLabelText("Notes"), { target: { value: "Bring two mics" } })
      );
      expect(patch.data?.fee_basis).toEqual({ value: "per_date", source: "manual" });
      expect(patch.data?.fee_per_date).toEqual({ value: 500, source: "manual" });
      expect(patch.data?.notes).toEqual({ value: "Bring two mics", source: "manual" });
    });

    it("drops both derived fields when the fee itself is edited", async () => {
      const patch = await saveAfter(() =>
        fireEvent.change(screen.getByLabelText("Engagement fee"), { target: { value: "1200" } })
      );
      expect(patch.data && "fee_basis" in patch.data).toBe(false);
      expect(patch.data && "fee_per_date" in patch.data).toBe(false);
      expect(patch.data?.fee).toEqual({ value: "1200", source: "manual" });
    });

    it("drops both derived fields when the fee is cleared", async () => {
      const patch = await saveAfter(() =>
        fireEvent.change(screen.getByLabelText("Engagement fee"), { target: { value: "" } })
      );
      expect(patch.data && "fee_basis" in patch.data).toBe(false);
      expect(patch.data && "fee_per_date" in patch.data).toBe(false);
    });

    it("keeps them across a Refresh from ShowFlow that leaves the fee alone", async () => {
      seedFor(order({ data: PER_DATE_DATA, fee_amount: 1500 }), {
        artists: { data: { name: "Ada Lovelace", email: "ada@example.com", cast_role: "Swing" }, error: null },
        show_dates: {
          data: {
            date: "2026-02-01", venue: "Grand Hall", duration_minutes: 120,
            session_1: "20:00", session_2: null, session_3: null,
            cities: { name: "Munich" },
          },
          error: null,
        },
      });
      renderPage();
      await screen.findByText("HO-2026-0201-1");

      fireEvent.click(screen.getByRole("button", { name: /refresh from showflow/i }));
      await waitFor(() => expect(screen.getByLabelText("Role")).toHaveValue("Swing"));
      fireEvent.click(screen.getByRole("button", { name: /^save draft$/i }));

      await waitFor(() => {
        const update = updateCalls().at(-1);
        expect(update).toBeDefined();
        const patch = update!.args[0] as { data?: Record<string, unknown> };
        expect(patch.data?.fee_basis).toEqual({ value: "per_date", source: "manual" });
        expect(patch.data?.fee_per_date).toEqual({ value: 500, source: "manual" });
      });
    });
  });

  it("fetches an initial live preview on mount, before any edit", async () => {
    seedFor(order());
    renderPage();
    const frame = await screen.findByTitle(/contract live preview/i);
    await waitFor(() => expect(frame).toHaveAttribute("src", `data:application/pdf;base64,${PREVIEW_PDF_B64}`));
    expect(previewInvokeCalls().length).toBeGreaterThanOrEqual(1);
  });

  it(
    "serializes the mount preview and an edit that lands inside its round trip, so the edit's fresher preview always wins",
    async () => {
      seedFor(order());
      // An edit fires while the mount preview's own `generate-hire-orders`
      // invoke is still in flight (its response is gated below). If the
      // mount fetch runs through the SAME single-flight runner as the
      // debounced edit cycle (the fix for finding 14), the edit's trigger
      // must coalesce into a trailing rerun rather than firing a second,
      // concurrent invoke — so invokeCount stays at 1 until the mount call
      // is released, and the edit's response (not the stale mount response)
      // is what ends up in `previewSrc`.
      const gate = deferred<{ data: unknown; error: null }>();
      let invokeCount = 0;
      const invokeSpy = vi.fn(() => {
        invokeCount += 1;
        if (invokeCount === 1) return gate.promise;
        return Promise.resolve({ data: { pdf_base64: "RURJVA==" }, error: null });
      });
      (client as unknown as { functions: { invoke: unknown } }).functions.invoke = invokeSpy;

      renderPage();
      await waitFor(() => expect(invokeCount).toBe(1));

      fireEvent.change(screen.getByLabelText("Notes"), { target: { value: "Updated during mount fetch" } });

      // Past the 800ms debounce window, but the mount call is still gated:
      // no second invoke should have started (proves the edit's trigger was
      // coalesced into the mount cycle's runner, not run independently).
      await new Promise((r) => setTimeout(r, 900));
      expect(invokeCount).toBe(1);

      // Release the stale mount response.
      gate.resolve({ data: { pdf_base64: PREVIEW_PDF_B64 }, error: null });

      // The trailing rerun (persist the edit, then re-preview) now runs, and
      // its result is the final state — never clobbered back to the mount
      // cycle's own (stale) response.
      await waitFor(() => {
        const frame = screen.getByTitle(/contract live preview/i);
        expect(frame).toHaveAttribute("src", "data:application/pdf;base64,RURJVA==");
      });
      expect(invokeCount).toBe(2);
      const lastUpdate = updateCalls().at(-1);
      expect(lastUpdate).toBeDefined();
      const patch = lastUpdate!.args[0] as { data?: Record<string, { value: unknown }> };
      expect(patch.data?.notes?.value).toBe("Updated during mount fetch");
    },
    8000,
  );

  it(
    "after a refused background save, later edits only re-preview until a reload, then save again",
    async () => {
      const V2 = "2026-01-10T09:05:00.000002+00:00";
      const theirs = order({ updated_at: V2 });
      // Someone else is already at V2; the page read V1, so its saves are refused.
      seedFor(order(), {
        hire_orders: [
          { when: { updated_at: V1 }, data: [], error: null },
          { when: { updated_at: V2 }, data: [{ updated_at: V2 }], error: null },
          { data: order(), error: null },
        ],
      });
      const queryClient = createTestQueryClient();
      renderPage("ho-1", { queryClient });
      await screen.findByTitle(/contract live preview/i);
      await waitFor(() => expect(previewInvokeCalls().length).toBe(1));

      fireEvent.change(screen.getByLabelText("Notes"), { target: { value: "First" } });
      await waitFor(() => expect(updateCalls().length).toBe(1), { timeout: 2000 });

      // The conflict is open: the next debounced cycle previews but does not save.
      const previews = previewInvokeCalls().length;
      fireEvent.change(screen.getByLabelText("Notes"), { target: { value: "Second" } });
      await waitFor(() => expect(previewInvokeCalls().length).toBeGreaterThan(previews), { timeout: 2000 });
      expect(updateCalls().length).toBe(1);

      // Reload brings V2; the page re-seeds and the next edit saves against V2.
      seedFor(theirs, {
        hire_orders: [
          { when: { updated_at: V2 }, data: [{ updated_at: V2 }], error: null },
          { data: theirs, error: null },
        ],
      });
      await act(async () => { await queryClient.invalidateQueries({ queryKey: ["hire-orders"] }); });
      fireEvent.change(screen.getByLabelText("Notes"), { target: { value: "Third" } });
      await waitFor(() => expect(updateCalls().length).toBe(1), { timeout: 2000 });
      expect(invokeCalls()).toContainEqual({ table: "hire_orders", method: "eq", args: ["updated_at", V2] });
      const patch = updateCalls()[0].args[0] as { data: Record<string, { value: unknown }> };
      expect(patch.data.notes.value).toBe("Third");
    },
    10000,
  );

  it(
    "a conflict that a reload cannot explain clears once an explicit save goes through, and background saves resume",
    async () => {
      // The refusal is not backed by a newer order (say a stale read): Reload brings
      // back the same version, so the page has nothing to re-seed from.
      seedFor(order(), {
        hire_orders: [
          { when: { updated_at: V1 }, data: [], error: null },
          { data: order(), error: null },
        ],
      });
      renderPage();
      await screen.findByTitle(/contract live preview/i);
      fireEvent.change(screen.getByLabelText("Notes"), { target: { value: "First" } });
      fireEvent.click(screen.getByRole("button", { name: /^save draft$/i }));
      await waitFor(() => expect(updateCalls().length).toBeGreaterThan(0));

      // Now the same version is writable again; the user presses Save draft as the toast says.
      seedFor(order());
      fireEvent.click(screen.getByRole("button", { name: /^save draft$/i }));
      await waitFor(() => expect(updateCalls().length).toBe(1));
      await waitFor(() => expect(screen.getByRole("button", { name: /^save draft$/i })).not.toBeDisabled());

      // The background save is back: the next edit persists without another click.
      invokeCalls().length = 0;
      fireEvent.change(screen.getByLabelText("Notes"), { target: { value: "Second" } });
      await waitFor(() => expect(updateCalls().length).toBe(1), { timeout: 2000 });
      const patch = updateCalls()[0].args[0] as { data: Record<string, { value: unknown }> };
      expect(patch.data.notes.value).toBe("Second");
    },
    10000,
  );

  it(
    "re-requests the preview action debounced 800ms after an edit (save-then-preview)",
    async () => {
      seedFor(order());
      renderPage();
      await screen.findByTitle(/contract live preview/i);
      await waitFor(() => expect(previewInvokeCalls().length).toBe(1));

      fireEvent.change(screen.getByLabelText("Notes"), { target: { value: "Updated note" } });

      // Not yet within the debounce window.
      await new Promise((r) => setTimeout(r, 300));
      expect(previewInvokeCalls().length).toBe(1);

      await waitFor(() => expect(previewInvokeCalls().length).toBeGreaterThan(1), { timeout: 2000 });
      // The debounced cycle persists before re-previewing.
      const lastUpdate = updateCalls().at(-1);
      const patch = lastUpdate!.args[0] as { data?: Record<string, { value: unknown }> };
      expect(patch.data?.notes?.value).toBe("Updated note");
    },
    8000,
  );

  it("disables Issue and send while orderReadyIssues is non-empty, with a title listing the readable issue copy", async () => {
    const dataWithoutFee = { ...DATA, fee: undefined };
    seedFor(order({ data: dataWithoutFee, fee_amount: null }), {
      app_settings: { data: [], error: null },
    });
    renderPage();
    const btn = await screen.findByRole("button", { name: /issue and send/i });
    expect(btn).toBeDisabled();
    expect(btn.getAttribute("title")).toContain("Set an engagement fee before issuing");
    expect(btn.getAttribute("title")).toContain("Add a letterhead in Settings before issuing");
  });

  // I2: the three ways to issue an order (this button, the slide-over, the bulk bar)
  // must agree, and must agree with issueOne. `orderReadyIssues` alone carries no
  // terms rule, so a live-but-empty template used to leave this button enabled for an
  // order the server rejects with `missing_terms` -- the post-hoc toast this whole
  // feature exists to remove, printed right beside a callout saying the back page is
  // empty.
  it("blocks Issue and send when the order's terms template has no clauses, the same rule the server enforces", async () => {
    seedFor(order({ terms_variant: "tpl-a" }), {
      app_settings: [
        {
          when: { key: "hire_order_letterhead" },
          data: [{ key: "hire_order_letterhead", org_id: null, value: LETTERHEAD_READY }],
          error: null,
        },
        {
          when: { key: "hire_order_terms" },
          data: [
            { org_id: "org-1", value: { templates: [{ id: "tpl-a", name: "VIP Contract", clauses: [] }], default_id: "tpl-a" } },
          ],
          error: null,
        },
      ],
    });
    renderPage();
    const btn = await screen.findByRole("button", { name: /issue and send/i });
    // The title is what proves the gate saw the terms rule: a still-loading or
    // letterhead-only gate never produces this string.
    await waitFor(() => expect(btn.getAttribute("title")).toContain("Add terms in Settings before issuing"));
    expect(btn).toBeDisabled();
    // The picked template IS live, so this is the terms rule blocking, not the
    // removed-reference chip.
    expect(screen.queryByRole("button", { name: /removed/i })).not.toBeInTheDocument();
  });

  it("Issue and send calls the issue action when ready, and navigates to the detail page on success", async () => {
    // order()'s stored terms_variant is "standard", so the org needs a live
    // "standard" template WITH clauses for this order to be genuinely ready.
    seedFor(order(), {
      app_settings: [LETTERHEAD_SEED, termsSeed([{ id: "standard", name: "Standard" }], "standard")],
      "fn:generate-hire-orders": { data: { issued: ["ho-1"], pdf_base64: PREVIEW_PDF_B64 }, error: null },
    });
    renderPage();
    const btn = await screen.findByRole("button", { name: /issue and send/i });
    expect(btn).toBeEnabled();
    fireEvent.click(btn);

    await waitFor(() => {
      const invoke = invokeCalls().find(
        (c) => c.table === "fn:generate-hire-orders" && c.method === "invoke" && (c.args[0] as { action?: string })?.action === "issue",
      );
      expect(invoke).toBeDefined();
      expect((invoke!.args[0] as { order_ids?: string[] }).order_ids).toEqual(["ho-1"]);
    });
    expect(await screen.findByText("DETAIL STUB")).toBeInTheDocument();
  });

  it("renders one radio per org template, labelled by name, checked by the order's stored id", async () => {
    seedFor(order({ terms_variant: "tpl-b" }), {
      app_settings: [
        {
          when: { key: "hire_order_letterhead" },
          data: [{ key: "hire_order_letterhead", org_id: null, value: LETTERHEAD_READY }],
          error: null,
        },
        {
          when: { key: "hire_order_terms" },
          data: [
            {
              org_id: "org-1",
              value: {
                templates: [
                  { id: "tpl-a", name: "VIP Contract", clauses: [] },
                  { id: "tpl-b", name: "Standard Package", clauses: [] },
                ],
                default_id: "tpl-a",
              },
            },
          ],
          error: null,
        },
      ],
    });
    renderPage();
    await screen.findByText("HO-2026-0201-1");
    await waitFor(() => {
      expect(screen.getByRole("radio", { name: "VIP Contract" })).toBeInTheDocument();
      expect(screen.getByRole("radio", { name: "Standard Package" })).toHaveAttribute("aria-checked", "true");
      expect(screen.queryByRole("radio", { name: "Lean" })).not.toBeInTheDocument();
      expect(screen.queryByRole("radio", { name: "Full" })).not.toBeInTheDocument();
    });
  });

  it("shows a disabled removed chip when the order's stored terms_variant is no longer among the org's templates, and blocks issuing until a live template is chosen", async () => {
    seedFor(order({ terms_variant: "deleted-tpl" }), {
      app_settings: [LETTERHEAD_SEED, termsSeed([{ id: "tpl-a", name: "VIP Contract" }], "tpl-a")],
    });
    renderPage();
    await screen.findByText("HO-2026-0201-1");

    await waitFor(() => {
      expect(screen.getByRole("button", { name: /removed/i })).toBeDisabled();
      expect(screen.getByRole("radio", { name: "VIP Contract" })).toBeInTheDocument();
    });
    const issueBtn = screen.getByRole("button", { name: /issue and send/i });
    expect(issueBtn).toBeDisabled();
    expect(issueBtn.getAttribute("title")).toContain("Choose a terms template before issuing");

    // Picking the live template clears the block, without the app ever crashing.
    fireEvent.click(screen.getByRole("radio", { name: "VIP Contract" }));
    await waitFor(() => expect(issueBtn).toBeEnabled());
  });

  it("seeds the selection to the org's real default once the terms query resolves for a brand-new order with no stored terms_variant, without a false Removed chip", async () => {
    // No stored terms_variant at all -- the state the report's own "Concerns"
    // section flagged as untested (a brand-new order in an org whose custom
    // templates don't include "standard").
    const newOrder = order({ terms_variant: "" });
    seedFor(newOrder, {
      app_settings: [
        LETTERHEAD_SEED,
        termsSeed([{ id: "tpl-a", name: "VIP Contract" }, { id: "tpl-b", name: "Standard Package" }], "tpl-b"),
      ],
    });
    const queryClient = createTestQueryClient();
    // Pre-cache the order so it's on hand at the VERY FIRST render -- before
    // the (still-fetching) terms query resolves. This reproduces the exact
    // race finding 2 describes: the order settles first, the org's real terms
    // setting settles later, and the seed must not get stuck on whatever
    // HIRE_ORDER_DEFAULT_TERMS fallback (id "standard") was current at that
    // first moment.
    queryClient.setQueryData(["hire-orders", "detail", "ho-1"], newOrder);
    renderPage("ho-1", { queryClient });
    await screen.findByText("HO-2026-0201-1");
    await waitFor(() => {
      expect(screen.getByRole("radio", { name: "Standard Package" })).toHaveAttribute("aria-checked", "true");
    });
    expect(screen.queryByRole("button", { name: /removed/i })).not.toBeInTheDocument();
    expect(screen.getByRole("button", { name: /issue and send/i })).toBeEnabled();
  });

  it("shows a 'no terms templates configured' message and blocks issuing when the org has zero terms templates", async () => {
    // order() carries a genuinely stored terms_variant ("standard"); the org
    // has since deleted every template, so there's nothing above to "choose"
    // -- the removed-reference chip/hint would be a dead end here.
    seedFor(order(), {
      app_settings: [
        {
          when: { key: "hire_order_letterhead" },
          data: [{ key: "hire_order_letterhead", org_id: null, value: LETTERHEAD_READY }],
          error: null,
        },
        {
          when: { key: "hire_order_terms" },
          data: [{ org_id: "org-1", value: { templates: [], default_id: null } }],
          error: null,
        },
      ],
    });
    renderPage();
    await screen.findByText("HO-2026-0201-1");
    await waitFor(() => {
      expect(screen.getByText(/no terms templates configured/i)).toBeInTheDocument();
    });
    expect(screen.queryByRole("radio")).not.toBeInTheDocument();
    expect(screen.queryByRole("button", { name: /removed/i })).not.toBeInTheDocument();
    const issueBtn = screen.getByRole("button", { name: /issue and send/i });
    expect(issueBtn).toBeDisabled();
    expect(issueBtn.getAttribute("title")).toContain("No terms templates configured");
  });

  // I1: the callout is fed fail-safe blockers (an unread org setting reads as a gap),
  // so the page must hand it the read's own state and let it stay honest. Without
  // that, a transient app_settings failure on a correctly configured org prints a
  // confident, wrong statement about the customer's own document.
  it("does not state a failed org-settings read as a gap on the document", async () => {
    seedClient({
      hire_orders: hireOrdersSeed(order()),
      app_settings: { data: null, error: new Error("boom") },
      "fn:generate-hire-orders": { data: { pdf_base64: PREVIEW_PDF_B64 }, error: null },
    });
    renderPage();
    await screen.findByText("HO-2026-0201-1");

    await waitFor(() => expect(screen.getByText(/could not check/i)).toBeInTheDocument());
    expect(screen.queryByText(/The header on this document is empty/i)).not.toBeInTheDocument();
    expect(screen.queryByText(/back page of this document/i)).not.toBeInTheDocument();
  });

  it("surfaces a destructive alert when the order cannot be loaded", async () => {
    seedClient({ hire_orders: { data: null, error: new Error("permission denied") } });
    renderPage();
    expect(await screen.findByRole("alert")).toBeInTheDocument();
    expect(screen.getByText(/could not load/i)).toBeInTheDocument();
  });

  // The editable snapshot was a COPY of the order, seeded a commit AFTER the one
  // where `order` arrived and the isLoading gate opened. In between the builder was
  // fully interactive over `resolvedData === null`, so "Save draft" -- whose only
  // guard is `if (!order) return`, and `order` is exactly what is present in that
  // window -- wrote a snapshot resolved from nothing, plus terms_variant "", over the
  // order's real stored fields. Priming the cache puts the order in the FIRST render,
  // where a lagging snapshot is visible; asserting on the settled DOM only ever sees
  // the state after the effect ran.
  it("builds the first interactive render from the order's own fields, not an empty snapshot", async () => {
    seedFor(order());
    const queryClient = createTestQueryClient();
    queryClient.setQueryData(["hire-orders", "detail", "ho-1"], order());
    vi.mocked(FieldSection).mockClear();

    renderPage("ho-1", { queryClient });

    const firstArtistRow = vi.mocked(FieldSection).mock.calls
      .map((call) => call[0])
      .find((props) => props.fieldKey === "artist_name");
    expect(firstArtistRow?.source).toBe("showflow");
  });
});

/** A manually-resolvable promise, for controlling exactly when an in-flight
 *  `run()` call settles relative to test assertions. */
function deferred<T = void>() {
  let resolve!: (v: T) => void;
  const promise = new Promise<T>((res) => {
    resolve = res;
  });
  return { promise, resolve };
}

/** Drains the microtask queue `times` rounds deep — enough for a chain of
 *  `await`s inside `createSingleFlightRunner`'s loop (run's own continuation,
 *  then the loop's continuation, then the next run's synchronous prefix) to
 *  settle, without needing fake timers (the runner has no timers of its own;
 *  the 800ms debounce lives in the component's effect, not this primitive). */
async function flushMicrotasks(times = 5) {
  for (let i = 0; i < times; i++) await Promise.resolve();
}

// Regression coverage for the debounced live-preview race (finding 1): two
// overlapping persist+preview cycles must never run concurrently, so
// whichever one is "stale" can never write the DB or set previewSrc after a
// newer one. `createSingleFlightRunner` is the primitive `HireOrderEditPage`
// wraps its persist+preview cycle in to guarantee that; it's pure (no React,
// no timers), so the race is reproduced deterministically here with
// hand-controlled deferred promises instead of trying to win a real timing
// race against jsdom/RTL's real-timer async utilities (which the rest of
// this file already relies on for the 800ms debounce itself — mixing fake
// timers into that suite would risk exactly the flakiness this file's other
// tests avoid by using real timers).
describe("createSingleFlightRunner", () => {
  it("never starts a second cycle while one is in flight, coalesces any number of mid-flight triggers into exactly one trailing rerun, and only starts the rerun after the first cycle fully settles", async () => {
    const calls: string[] = [];
    const gate1 = deferred<void>();
    const gate2 = deferred<void>();
    let callIndex = 0;
    const run = vi.fn(async () => {
      callIndex += 1;
      const idx = callIndex;
      calls.push(`start-${idx}`);
      await (idx === 1 ? gate1.promise : gate2.promise);
      calls.push(`end-${idx}`);
    });

    const trigger = createSingleFlightRunner(run);

    trigger();
    expect(run).toHaveBeenCalledTimes(1);
    expect(calls).toEqual(["start-1"]);

    // Three edits land while cycle 1's write/preview is still in flight (its
    // gate hasn't been released yet) — none may start a second, concurrent
    // cycle. This is the exact shape of the bug: rapid edits during a slow
    // persist+preview chain.
    trigger();
    trigger();
    trigger();
    expect(run).toHaveBeenCalledTimes(1);
    expect(calls).toEqual(["start-1"]);

    // Let cycle 1 finish.
    gate1.resolve();
    await flushMicrotasks();

    // Exactly ONE trailing rerun fired for the three mid-flight triggers —
    // not three, not zero — and it only started once cycle 1's own "end"
    // had already happened (proving strict sequencing, not concurrency).
    expect(calls).toEqual(["start-1", "end-1", "start-2"]);
    expect(run).toHaveBeenCalledTimes(2);

    gate2.resolve();
    await flushMicrotasks();
    expect(calls).toEqual(["start-1", "end-1", "start-2", "end-2"]);
    // No further rerun: nothing triggered during cycle 2's flight, so a
    // settled cycle does not loop forever.
    expect(run).toHaveBeenCalledTimes(2);
  });

  it("starts a fresh, independent cycle for a trigger that arrives after the previous cycle has already settled", async () => {
    const run = vi.fn(async () => {});
    const trigger = createSingleFlightRunner(run);

    trigger();
    await flushMicrotasks();
    expect(run).toHaveBeenCalledTimes(1);

    trigger();
    await flushMicrotasks();
    expect(run).toHaveBeenCalledTimes(2);
  });
});
