import { describe, expect, it, vi, beforeEach } from "vitest";
import { fireEvent, screen, waitFor, within } from "@testing-library/react";
import { MemoryRouter } from "react-router-dom";
import { renderWithProviders } from "@/test/renderWithProviders";
import { createFakeSupabase, type RecordedCall, type TableSeed } from "@/test/supabaseFake";

const { client } = vi.hoisted(() => ({ client: {} as Record<string, unknown> }));
vi.mock("@/integrations/supabase/client", () => ({ supabase: client }));
vi.mock("@/features/auth/AuthContext", () => ({ useAuth: vi.fn() }));
vi.mock("sonner", () => ({ toast: { success: vi.fn(), error: vi.fn() } }));

import { toast } from "sonner";
import { useAuth } from "@/features/auth/AuthContext";
import { LibraryCard } from "./LibraryCard";

const ORG = "org-1";

const TEMPLATES = [
  {
    id: "tpl-1",
    name: "Gala evening",
    description: "Two halves",
    row_count: 12,
    total_seconds: 5400,
    column_labels: ["Audio"],
    default_show_id: "show-1",
    used_on: 3,
    updated_at: "2026-12-10T09:30:00Z",
  },
  {
    id: "tpl-2",
    name: "Matinee",
    description: null,
    row_count: 4,
    total_seconds: 900,
    column_labels: [],
    default_show_id: null,
    used_on: 0,
    updated_at: "2026-12-01T09:30:00Z",
  },
];

const SEGMENTS = [
  {
    id: "seg-1",
    name: "Interval",
    row_count: 2,
    total_seconds: 1200,
    rows: [{ title: "Bar opens" }, { title: "" }],
    updated_at: "2026-12-05T10:00:00Z",
  },
];

const SHOWS = [
  { id: "show-1", program: "Hamlet", sub_program: null, status: "active" },
  { id: "show-2", program: "Macbeth", sub_program: null, status: "active" },
];

function seedClient(extra: Record<string, TableSeed> = {}) {
  for (const key of Object.keys(client)) delete client[key];
  Object.assign(
    client,
    createFakeSupabase({
      "rpc:list_run_of_show_templates": { data: TEMPLATES, error: null },
      "rpc:run_of_show_template_dates": {
        data: [
          { show_date_id: "sd-1", date: "2026-12-18", show_title: "Hamlet", venue: "Main Hall" },
          { show_date_id: "sd-2", date: "2026-12-19", show_title: "Hamlet", venue: null },
        ],
        error: null,
      },
      "rpc:update_run_of_show_template": { data: null, error: null },
      "rpc:set_run_of_show_template_default": { data: null, error: null },
      "rpc:delete_run_of_show_template": { data: null, error: null },
      "rpc:rename_run_of_show_segment": { data: null, error: null },
      "rpc:delete_run_of_show_segment": { data: null, error: null },
      run_of_show_segments: { data: SEGMENTS, error: null },
      shows: { data: SHOWS, error: null },
      show_dates: { data: [], error: null },
      ...extra,
    }),
  );
}

const rpcCalls = (fn: string) => (client.calls as RecordedCall[]).filter((c) => c.table === `rpc:${fn}`);

function renderCard() {
  vi.mocked(useAuth).mockReturnValue({ currentOrg: { id: ORG, name: "Org", slug: "org" } } as never);
  return renderWithProviders(
    <MemoryRouter>
      <LibraryCard orgId={ORG} />
    </MemoryRouter>,
  );
}

async function templateRow(name: string) {
  const rows = await screen.findAllByTestId("library-template-row");
  const row = rows.find((r) => within(r).queryByText(name));
  if (!row) throw new Error(`no row for ${name}`);
  return row;
}

function clickSegmentsTab() {
  // Radix Tabs activate on mousedown.
  fireEvent.mouseDown(screen.getByRole("tab", { name: /Segments/ }));
}

describe("LibraryCard", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    seedClient();
  });

  it("lists templates with rows, length, used on, updated and the show it is first for", async () => {
    renderCard();
    const gala = await templateRow("Gala evening");
    expect(await within(gala).findByText("First for Hamlet")).toBeInTheDocument();
    expect(within(gala).getByText("12")).toBeInTheDocument();
    expect(within(gala).getByText("1:30:00")).toBeInTheDocument();
    expect(within(gala).getByRole("button", { name: "3 dates" })).toBeInTheDocument();
    expect(within(gala).getByText("10/12/2026")).toBeInTheDocument();

    const matinee = await templateRow("Matinee");
    expect(within(matinee).getByText("Not yet")).toBeInTheDocument();
    expect(within(matinee).getByText("15:00")).toBeInTheDocument();
    expect(within(matinee).queryByText(/First for/)).not.toBeInTheDocument();

    expect(screen.getByRole("tab", { name: /Templates/ })).toHaveTextContent("2");
    await waitFor(() => expect(screen.getByRole("tab", { name: /Segments/ })).toHaveTextContent("1"));
  });

  it("opens the dates a template is used on, each linking to its run of show", async () => {
    renderCard();
    const gala = await templateRow("Gala evening");
    fireEvent.click(within(gala).getByRole("button", { name: "3 dates" }));
    const link = await screen.findByRole("link", { name: /Hamlet, Main Hall/ });
    expect(link).toHaveAttribute("href", "/run-of-show/sd-1");
    expect(link).toHaveTextContent("Fri, 18/12/2026");
    expect(rpcCalls("run_of_show_template_dates")[0].args).toEqual([{ p_template: "tpl-1" }]);
  });

  it("saves name and description, and moves the default only when the show changed", async () => {
    renderCard();
    fireEvent.click(await screen.findByRole("button", { name: "Edit Gala evening" }));
    const dialog = await screen.findByRole("dialog");
    expect(within(dialog).getByText("Edit template")).toBeInTheDocument();
    fireEvent.change(within(dialog).getByLabelText("Name"), { target: { value: "  Gala night " } });
    fireEvent.change(within(dialog).getByLabelText(/Description/), { target: { value: "  " } });
    fireEvent.click(within(dialog).getByRole("button", { name: "Save" }));
    await waitFor(() => expect(toast.success).toHaveBeenCalledWith("Template saved."));
    expect(rpcCalls("update_run_of_show_template")[0].args).toEqual([
      { p_template: "tpl-1", p_name: "Gala night", p_description: null },
    ]);
    expect(rpcCalls("set_run_of_show_template_default")).toHaveLength(0);
    await waitFor(() => expect(screen.queryByRole("dialog")).not.toBeInTheDocument());
  });

  it("sets the show a template is offered first for", async () => {
    renderCard();
    fireEvent.click(await screen.findByRole("button", { name: "Edit Matinee" }));
    const dialog = await screen.findByRole("dialog");
    expect(
      within(dialog).getByText(
        "Each show offers one template first. Picking a show here takes it from any other template.",
      ),
    ).toBeInTheDocument();
    fireEvent.click(within(dialog).getByRole("combobox", { name: "Offer it first for" }));
    fireEvent.click(await screen.findByRole("option", { name: "Macbeth" }));
    fireEvent.click(within(dialog).getByRole("button", { name: "Save" }));
    await waitFor(() => expect(rpcCalls("set_run_of_show_template_default")).toHaveLength(1));
    expect(rpcCalls("set_run_of_show_template_default")[0].args).toEqual([{ p_template: "tpl-2", p_show: "show-2" }]);
  });

  it("keeps the edit dialog open when saving fails", async () => {
    seedClient({ "rpc:update_run_of_show_template": { data: null, error: { message: "boom" } } });
    renderCard();
    fireEvent.click(await screen.findByRole("button", { name: "Edit Matinee" }));
    const dialog = await screen.findByRole("dialog");
    fireEvent.click(within(dialog).getByRole("button", { name: "Save" }));
    await waitFor(() => expect(toast.error).toHaveBeenCalled());
    expect(screen.getByRole("dialog")).toBeInTheDocument();
    expect(toast.success).not.toHaveBeenCalled();
  });

  it("refuses a blank template name", async () => {
    renderCard();
    fireEvent.click(await screen.findByRole("button", { name: "Edit Matinee" }));
    const dialog = await screen.findByRole("dialog");
    fireEvent.change(within(dialog).getByLabelText("Name"), { target: { value: "   " } });
    expect(within(dialog).getByRole("alert")).toHaveTextContent("Give the template a name.");
    expect(within(dialog).getByRole("button", { name: "Save" })).toBeDisabled();
  });

  it("deletes a template after a confirm", async () => {
    renderCard();
    fireEvent.click(await screen.findByRole("button", { name: "Delete Gala evening" }));
    const confirm = await screen.findByRole("alertdialog");
    expect(within(confirm).getByText("Delete Gala evening?")).toBeInTheDocument();
    expect(
      within(confirm).getByText("Dates already made from it keep their rows. It just stops showing up in Start from."),
    ).toBeInTheDocument();
    expect(rpcCalls("delete_run_of_show_template")).toHaveLength(0);
    fireEvent.click(within(confirm).getByRole("button", { name: "Delete template" }));
    await waitFor(() => expect(rpcCalls("delete_run_of_show_template")).toHaveLength(1));
    expect(rpcCalls("delete_run_of_show_template")[0].args).toEqual([{ p_template: "tpl-1" }]);
    await waitFor(() => expect(toast.success).toHaveBeenCalledWith("Template deleted."));
  });

  it("lists segments, renames one and deletes one after a confirm", async () => {
    renderCard();
    await templateRow("Gala evening");
    clickSegmentsTab();
    const [row] = await screen.findAllByTestId("library-segment-row");
    expect(within(row).getByText("Interval")).toBeInTheDocument();
    expect(within(row).getByText("2")).toBeInTheDocument();
    expect(within(row).getByText("20:00")).toBeInTheDocument();
    expect(within(row).getByText("05/12/2026")).toBeInTheDocument();

    fireEvent.click(within(row).getByRole("button", { name: "Rename Interval" }));
    const dialog = await screen.findByRole("dialog");
    fireEvent.change(within(dialog).getByLabelText("Name"), { target: { value: "Pause" } });
    fireEvent.click(within(dialog).getByRole("button", { name: "Save" }));
    await waitFor(() => expect(toast.success).toHaveBeenCalledWith("Segment renamed."));
    expect(rpcCalls("rename_run_of_show_segment")[0].args).toEqual([{ p_segment: "seg-1", p_name: "Pause" }]);

    fireEvent.click(within(row).getByRole("button", { name: "Delete Interval" }));
    const confirm = await screen.findByRole("alertdialog");
    expect(within(confirm).getByText("Rows already added from it stay where they are.")).toBeInTheDocument();
    fireEvent.click(within(confirm).getByRole("button", { name: "Delete segment" }));
    await waitFor(() => expect(rpcCalls("delete_run_of_show_segment")).toHaveLength(1));
    expect(rpcCalls("delete_run_of_show_segment")[0].args).toEqual([{ p_segment: "seg-1" }]);
  });

  it("explains the empty library", async () => {
    seedClient({
      "rpc:list_run_of_show_templates": { data: [], error: null },
      run_of_show_segments: { data: [], error: null },
    });
    renderCard();
    expect(await screen.findByText("No templates yet")).toBeInTheDocument();
    expect(screen.getByText("Open a run of show and choose Save as template in its More menu.")).toBeInTheDocument();
    clickSegmentsTab();
    expect(await screen.findByText("No segments yet")).toBeInTheDocument();
    expect(screen.getByText("Pick rows in a run of show and choose Save as segment.")).toBeInTheDocument();
  });

  it("shows an error when the library cannot load", async () => {
    seedClient({ "rpc:list_run_of_show_templates": { data: null, error: { message: "nope" } } });
    renderCard();
    expect(await screen.findByText("Could not load the library.")).toBeInTheDocument();
  });
});
