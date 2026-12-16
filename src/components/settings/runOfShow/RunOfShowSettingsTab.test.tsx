import { describe, expect, it, vi, beforeEach } from "vitest";
import { fireEvent, screen, waitFor, within } from "@testing-library/react";
import { MemoryRouter } from "react-router-dom";
import { renderWithProviders } from "@/test/renderWithProviders";
import { createFakeSupabase, type RecordedCall, type TableSeed } from "@/test/supabaseFake";

const { client } = vi.hoisted(() => ({ client: {} as Record<string, unknown> }));
vi.mock("@/integrations/supabase/client", () => ({ supabase: client }));
vi.mock("@/features/auth/AuthContext", () => ({ useAuth: vi.fn() }));
const feature = vi.hoisted(() => ({ on: true }));
vi.mock("@/hooks/useEntitlements", () => ({ useFeature: () => feature.on }));
const capability = vi.hoisted(() => ({ on: true }));
vi.mock("@/hooks/useCapabilities", () => ({ useCapability: () => capability.on }));
vi.mock("sonner", () => ({ toast: { success: vi.fn(), error: vi.fn() } }));

import { toast } from "sonner";
import { useAuth } from "@/features/auth/AuthContext";
import { RunOfShowSettingsTab } from "./RunOfShowSettingsTab";

const ORG = "org-1";

function seedClient(extra: Record<string, TableSeed> = {}) {
  for (const key of Object.keys(client)) delete client[key];
  Object.assign(
    client,
    createFakeSupabase({
      app_settings: { data: [], error: null },
      settings_audit_log: { data: [], error: null },
      profiles: { data: [], error: null },
      run_of_show_share_links: { data: null, error: null, count: 2 },
      "rpc:revoke_run_of_show_share_links": { data: 2, error: null },
      ...extra,
    }),
  );
}

const calls = () => client.calls as RecordedCall[];
const upserts = () => calls().filter((c) => c.table === "app_settings" && c.method === "upsert");

function renderTab(opts: { role?: "admin" | "producer"; readOnly?: boolean; superAdmin?: boolean } = {}) {
  vi.mocked(useAuth).mockReturnValue({
    currentOrg: { id: ORG, name: "Org", slug: "org" },
    hasRole: (r: string) => r === (opts.role ?? "admin"),
    isSuperAdmin: !!opts.superAdmin,
  } as never);
  return renderWithProviders(
    <MemoryRouter>
      <RunOfShowSettingsTab readOnly={opts.readOnly} />
    </MemoryRouter>,
  );
}

describe("RunOfShowSettingsTab", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    feature.on = true;
    capability.on = true;
    seedClient();
  });

  it("explains the module when it is off, with the Platform console only for super-admins", () => {
    feature.on = false;
    renderTab();
    expect(screen.getByText("Run of show is off for your workspace")).toBeInTheDocument();
    expect(screen.getByText("Ask your ShowFlow administrator to switch it on.")).toBeInTheDocument();
    expect(screen.queryByRole("link", { name: "Open the Platform console" })).not.toBeInTheDocument();
  });

  it("links a super-admin to the Platform console in the off state", () => {
    feature.on = false;
    renderTab({ superAdmin: true });
    expect(screen.getByRole("link", { name: "Open the Platform console" })).toHaveAttribute("href", "/platform");
  });

  it("shows the standard columns while none are set, with the counter", async () => {
    renderTab();
    expect(await screen.findByText("Not set yet. New sheets get these standard columns.")).toBeInTheDocument();
    expect(screen.getAllByTestId("starting-column")).toHaveLength(4);
    expect(screen.getByLabelText("Name of column 1")).toHaveValue("Audio");
    expect(screen.getByTestId("starting-columns-count")).toHaveTextContent("4 of 12 columns");
  });

  it("saves renamed, hidden, removed and added columns as one list", async () => {
    renderTab();
    await screen.findByLabelText("Name of column 1");
    fireEvent.change(screen.getByLabelText("Name of column 1"), { target: { value: "Sound" } });
    fireEvent.click(screen.getByRole("button", { name: "Column 2 is Shown in new sheets. Switch it." }));
    fireEvent.click(screen.getByRole("button", { name: "Remove column 3" }));
    fireEvent.click(screen.getByRole("button", { name: "Add column" }));
    fireEvent.click(screen.getByRole("button", { name: "Save starting columns" }));
    await waitFor(() => expect(upserts()).toHaveLength(1));
    const row = upserts()[0].args[0] as { org_id: string; key: string; value: { key: string; label: string; visible: boolean }[] };
    expect(row.org_id).toBe(ORG);
    expect(row.key).toBe("run_of_show_columns");
    expect(row.value.map((c) => c.label)).toEqual(["Sound", "Light", "Notes", "New column"]);
    expect(row.value[1].visible).toBe(false);
    expect(row.value[3].key).toMatch(/^col_[a-z0-9]{8}$/);
    expect(toast.success).toHaveBeenCalledWith("Starting columns saved.");
  });

  it("moves a column with the arrow keys on its handle", async () => {
    renderTab();
    await screen.findByLabelText("Name of column 1");
    fireEvent.keyDown(screen.getByRole("button", { name: "Move column 1. Drag, or use the arrow keys." }), {
      key: "ArrowDown",
    });
    expect(screen.getByLabelText("Name of column 1")).toHaveValue("Light");
    expect(screen.getByLabelText("Name of column 2")).toHaveValue("Audio");
  });

  it("refuses to save a blank column name", async () => {
    renderTab();
    await screen.findByLabelText("Name of column 1");
    fireEvent.change(screen.getByLabelText("Name of column 1"), { target: { value: "  " } });
    expect(screen.getByRole("alert")).toHaveTextContent("Every column needs a name.");
    expect(screen.getByRole("button", { name: "Save starting columns" })).toBeDisabled();
  });

  it("saves the item length and keeps the stored link default", async () => {
    seedClient({
      app_settings: {
        data: [{ org_id: ORG, key: "run_of_show_defaults", value: { item_seconds: 300, share_expiry: "show_day" } }],
        error: null,
      },
    });
    renderTab();
    const input = await screen.findByLabelText("Item length");
    expect(input).toHaveValue("5:00");
    fireEvent.change(input, { target: { value: "1:30" } });
    fireEvent.click(screen.getByRole("button", { name: "Save new rows" }));
    await waitFor(() => expect(upserts()).toHaveLength(1));
    expect(upserts()[0].args[0]).toEqual({
      org_id: ORG,
      key: "run_of_show_defaults",
      value: { item_seconds: 90, share_expiry: "show_day" },
    });
  });

  it("blocks an invalid item length", async () => {
    renderTab();
    fireEvent.change(await screen.findByLabelText("Item length"), { target: { value: "abc" } });
    expect(screen.getByText("Enter a length such as 5:00 or 90, up to 24 hours.")).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Save new rows" })).toBeDisabled();
  });

  it("shows the live link count and turns all links off after a confirm", async () => {
    renderTab();
    const live = await screen.findByTestId("share-links-live");
    await waitFor(() => expect(live).toHaveTextContent("2 live links"));
    fireEvent.click(within(live).getByRole("button", { name: "Turn off all links" }));
    const dialog = await screen.findByRole("alertdialog");
    fireEvent.click(within(dialog).getByRole("button", { name: "Turn off all links" }));
    await waitFor(() =>
      expect(calls()).toContainEqual({ table: "rpc:revoke_run_of_show_share_links", method: "rpc", args: [{ p_org: ORG }] }),
    );
    await waitFor(() => expect(toast.success).toHaveBeenCalledWith("2 links turned off."));
  });

  it("asks before switching share links off, then saves false", async () => {
    renderTab();
    fireEvent.click(await screen.findByRole("switch", { name: "Allow share links" }));
    const dialog = await screen.findByRole("alertdialog");
    expect(upserts()).toHaveLength(0);
    fireEvent.click(within(dialog).getByRole("button", { name: "Switch off" }));
    await waitFor(() => expect(upserts()).toHaveLength(1));
    expect(upserts()[0].args[0]).toEqual({ org_id: ORG, key: "run_of_show_share_links", value: false });
  });

  it("switches artist access off at once", async () => {
    renderTab();
    fireEvent.click(await screen.findByRole("switch", { name: "Booked artists can read the run of show" }));
    await waitFor(() => expect(upserts()).toHaveLength(1));
    expect(upserts()[0].args[0]).toEqual({ org_id: ORG, key: "run_of_show_artist_access", value: false });
  });

  it("shows the stored switches off and who can read", async () => {
    capability.on = false;
    seedClient({
      app_settings: {
        data: [
          { org_id: ORG, key: "run_of_show_share_links", value: false },
          { org_id: ORG, key: "run_of_show_artist_access", value: false },
        ],
        error: null,
      },
    });
    renderTab();
    expect(await screen.findByRole("switch", { name: "Allow share links" })).not.toBeChecked();
    expect(screen.getByRole("switch", { name: "Booked artists can read the run of show" })).not.toBeChecked();
    expect(screen.queryByTestId("share-links-live")).not.toBeInTheDocument();
    const who = screen.getByTestId("who-can-edit");
    expect(who).toHaveTextContent("Production TeamCan read only");
    expect(who).toHaveTextContent("Booked artistsNo access");
    expect(screen.getByRole("link", { name: "Change this in Roles and rights" })).toHaveAttribute(
      "href",
      "/settings?tab=permissions",
    );
  });

  it("a producer sees the switches read only and, without the right, the editor cards too", async () => {
    renderTab({ role: "producer", readOnly: true });
    expect(await screen.findByRole("switch", { name: "Allow share links" })).toBeDisabled();
    expect(screen.getByRole("switch", { name: "Booked artists can read the run of show" })).toBeDisabled();
    expect(screen.getAllByText("Only admins can change this.")).toHaveLength(2);
    expect(
      screen.getByText("You can see these settings. Changing them needs the Edit run of show right."),
    ).toBeInTheDocument();
    expect(screen.getByLabelText("Name of column 1")).toBeDisabled();
    expect(screen.getByLabelText("Item length")).toBeDisabled();
    expect(screen.getByRole("button", { name: "Save starting columns" })).toBeDisabled();
    expect(screen.getByText("An admin can change this in Roles and rights.")).toBeInTheDocument();
  });

  it("shows an error instead of the cards when the read fails", async () => {
    seedClient({ app_settings: { data: null, error: new Error("boom") } });
    renderTab();
    expect(await screen.findByText("Could not load the run of show settings.")).toBeInTheDocument();
    expect(screen.queryByLabelText("Item length")).not.toBeInTheDocument();
  });

  it("toasts the mapped error when the guard refuses a save", async () => {
    renderTab();
    await screen.findByLabelText("Name of column 1");
    seedClient({ app_settings: { data: null, error: { message: "run_of_show_setting_invalid", code: "22023" } } });
    fireEvent.click(screen.getByRole("button", { name: "Save starting columns" }));
    await waitFor(() =>
      expect(toast.error).toHaveBeenCalledWith("That value cannot be saved. Check it and try again."),
    );
  });
});
