import { describe, it, expect, vi, beforeEach } from "vitest";
import { screen, fireEvent, waitFor, within } from "@testing-library/react";
import { renderWithProviders } from "@/test/renderWithProviders";
import { createFakeSupabase, type TableSeed } from "@/test/supabaseFake";
import type { SeasonPlan } from "@/lib/seasonImport/preview";

const { client } = vi.hoisted(() => ({ client: {} as Record<string, unknown> }));
vi.mock("@/integrations/supabase/client", () => ({ supabase: client }));

function seed(s: Record<string, TableSeed>) {
  for (const k of Object.keys(client)) delete client[k];
  Object.assign(client, createFakeSupabase(s));
}
const calls = () => (client as unknown as ReturnType<typeof createFakeSupabase>).calls;

import { SeasonPreview } from "./SeasonPreview";

const ORG = { id: "org-1", name: "Org", slug: "org", status: "active", is_demo: false, org_kind: "production" as const, org_kind_set_at: null };

const PLAN: SeasonPlan = {
  rowsRead: 52,
  shows: [
    { key: "n", program: "Nachtzirkus", subProgram: null, showId: null, dateCount: 14 },
    { key: "s", program: "Ballet", subProgram: "Swan Lake on Ice", showId: "s1", dateCount: 11 },
  ],
  cities: [
    { key: "berlin", name: "Berlin", cityId: "c1" },
    { key: "wien", name: "Wien", cityId: null },
  ],
  venues: ["Tempodrom"],
  rows: [],
  skips: [
    { rowIndex: 17, code: "missing_date" },
    { rowIndex: 23, code: "invalid_date", value: "2027-02-31" },
    { rowIndex: 30, code: "duplicate_row", duplicateOf: 29 },
    { rowIndex: 41, code: "past_date", value: "2026-11-12" },
  ],
  newDates: 25,
  updatedDates: 0,
};

const SHEET_SETTINGS = {
  url: "https://docs.google.com/spreadsheets/d/e/x/pub?output=csv&format=csv",
  map: { program: "Production", date: "Datum" },
};

function seedSheet(over: Record<string, TableSeed> = {}) {
  seed({
    app_settings: [{ when: { key: "sheet_import_settings" }, data: [{ org_id: ORG.id, value: SHEET_SETTINGS }], error: null }],
    "fn:fetch-remote-sheet": { data: { csv: "Production,Datum\nNachtzirkus,01.03.2027\n" }, error: null },
    "fn:import-sheet-dates": { data: { plan: PLAN }, error: null },
    ...over,
  });
}

function renderPreview(via: "sheet" | "airtable" = "sheet", onDone = vi.fn()) {
  renderWithProviders(<SeasonPreview via={via} orgId={ORG.id} onBack={vi.fn()} onDone={onDone} />, {
    authOverrides: { currentOrg: ORG, roles: ["admin"], hasRole: (r) => r === "admin" },
  });
  return { onDone };
}

const invokes = (fn: string) => calls().filter((c) => c.table === `fn:${fn}`);

beforeEach(() => seedSheet());

describe("SeasonPreview", () => {
  it("renders the counts from the plan", async () => {
    renderPreview();
    const tiles = await screen.findByTestId("season-preview-tiles");
    expect(within(tiles).getByTestId("season-tile-shows")).toHaveTextContent("2");
    expect(within(tiles).getByTestId("season-tile-shows")).toHaveTextContent("1 new");
    expect(within(tiles).getByTestId("season-tile-dates")).toHaveTextContent("25");
    expect(within(tiles).getByTestId("season-tile-cities")).toHaveTextContent("1 new");
    expect(within(tiles).getByTestId("season-tile-venues")).toHaveTextContent("1");
  });

  it("lists each skip with its reason", async () => {
    renderPreview();
    const list = await screen.findByTestId("season-skips");
    expect(list).toHaveTextContent("Row 17");
    expect(list).toHaveTextContent("No date.");
    expect(list).toHaveTextContent("Date we cannot read: 2027-02-31.");
    expect(list).toHaveTextContent("Same show and date as row 29.");
    expect(list).toHaveTextContent("Date is in the past: 12/11/2026.");
  });

  it("says nobody is contacted yet", async () => {
    renderPreview();
    expect(
      await screen.findByText("Nobody is contacted yet. Artists only hear from you when you ask them to play a date."),
    ).toBeInTheDocument();
  });

  it("hides the artists tile without an artist list", async () => {
    renderPreview();
    await screen.findByTestId("season-preview-tiles");
    expect(screen.queryByTestId("season-tile-artists")).not.toBeInTheDocument();
  });

  it("commits the sheet exactly once on a double click and disables confirm meanwhile", async () => {
    const { onDone } = renderPreview();
    const confirm = await screen.findByRole("button", { name: "Create my season" });
    await waitFor(() => expect(confirm).toBeEnabled());
    seedSheet({ "fn:import-sheet-dates": { data: { processed: 1, new_dates: 25, updated: 0, held: 0, tiers_opened: 0, created_shows: 1, created_cities: 1 }, error: null } });
    // Hold the commit open so "pending" is observable, then let it land.
    const fns = (client as unknown as ReturnType<typeof createFakeSupabase>).functions;
    const realInvoke = fns.invoke.bind(fns);
    let release: () => void = () => {};
    const gate = new Promise<void>((r) => { release = r; });
    fns.invoke = (name: string, opts?: { body?: unknown }) => gate.then(() => realInvoke(name, opts));
    fireEvent.click(confirm);
    fireEvent.click(confirm);
    await waitFor(() => expect(confirm).toBeDisabled());
    fireEvent.click(confirm);
    release();
    await waitFor(() => expect(onDone).toHaveBeenCalledTimes(1));
    const commits = invokes("import-sheet-dates").filter((c) => !(c.args[0] as { dry_run?: boolean }).dry_run);
    expect(commits).toHaveLength(1);
  });

  it("disables confirm when the plan has no dates", async () => {
    seedSheet({ "fn:import-sheet-dates": { data: { plan: { ...PLAN, newDates: 0, updatedDates: 0 } }, error: null } });
    renderPreview();
    await screen.findByTestId("season-preview-tiles");
    expect(screen.getByRole("button", { name: "Create my season" })).toBeDisabled();
  });

  it("previews an Airtable base through the dry run", async () => {
    seedSheet({ "fn:airtable-poll": { data: { plan: PLAN }, error: null } });
    renderPreview("airtable");
    await screen.findByTestId("season-preview-tiles");
    expect(invokes("airtable-poll")[0].args[0]).toEqual({ org_id: ORG.id, dry_run: true });
  });

  it("talks about Airtable, not a sheet, on the Airtable path", async () => {
    const AT_PLAN = { ...PLAN, newDates: 0, updatedDates: 0, skips: [{ rowIndex: 17, code: "missing_date" as const }] };
    seedSheet({ "fn:airtable-poll": { data: { plan: AT_PLAN }, error: null } });
    renderPreview("airtable");
    await screen.findByTestId("season-preview-tiles");
    expect(screen.getByText("We found nothing to create yet. Fix your Airtable base and check again.")).toBeInTheDocument();
    expect(screen.getByText("Fix them in Airtable and check again, or go ahead without them.")).toBeInTheDocument();
    expect(screen.queryByText(/your sheet/)).not.toBeInTheDocument();
  });

  it("names the Airtable base when the Airtable dry run fails", async () => {
    seedSheet({ "fn:airtable-poll": { data: null, error: { message: "not_configured" } } });
    renderPreview("airtable");
    expect(
      await screen.findByText("We could not read your Airtable base. Check the connection and the field mapping, then check again."),
    ).toBeInTheDocument();
  });

  it("shows the artists tile after checking an artist list", async () => {
    seedSheet({
      "fn:fetch-remote-sheet": { data: { csv: "Production,Datum\nNachtzirkus,01.03.2027\n" }, error: null },
    });
    renderPreview();
    await screen.findByTestId("season-preview-tiles");
    seedSheet({
      "fn:fetch-remote-sheet": { data: { csv: "Name,Email\nAna,ana@example.com\nBo,bo@example.com\n" }, error: null },
      artists: { data: [{ id: "a1", name: "Bo", email: "bo@example.com" }], error: null },
    });
    fireEvent.change(screen.getByLabelText(/list of artists/i), { target: { value: "https://docs.google.com/spreadsheets/d/e/y/pub?output=csv" } });
    fireEvent.click(screen.getByRole("button", { name: "Check" }));
    const tile = await screen.findByTestId("season-tile-artists");
    expect(tile).toHaveTextContent("2");
    expect(tile).toHaveTextContent("1 already here");
  });
});
