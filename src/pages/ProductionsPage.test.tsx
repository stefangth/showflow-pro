import { describe, it, expect, vi, beforeEach } from "vitest";
import { fireEvent, screen, waitFor, within } from "@testing-library/react";
import { MemoryRouter } from "react-router-dom";
import { renderWithProviders } from "@/test/renderWithProviders";

const reorderShows = vi.fn((..._a: unknown[]) => Promise.resolve());
const archiveShow = vi.fn((..._a: unknown[]) => Promise.resolve());
const deleteShow = vi.fn((..._a: unknown[]) => Promise.resolve());
vi.mock("@/integrations/supabase/client", () => ({ supabase: {} }));
// The list's measured width. 0 = not measured, so nothing hides (the default for the older tests).
let listWidth = 0;
// The super-admin editor shows raw ids in the header; the menu must keep the real labels.
const editorConfig = { isEditorMode: false, getColumnLabel: (id: string) => id };
vi.mock("@/hooks/useElementWidth", () => ({ useElementWidth: () => [() => {}, listWidth] }));
// v3 is the app default. This page mocks the supabase client as {}, so the real
// useGetRunningV3 that FinishSetupLink runs finds no actionable step and renders nothing.
vi.mock("@/features/auth/AuthContext", () => ({ useAuth: () => ({ currentOrg: { id: "org-1" }, user: { id: "u1" }, hasRole: () => true }) }));
vi.mock("@/hooks/useCapabilities", async (orig) => ({ ...(await orig<typeof import("@/hooks/useCapabilities")>()), useCan: vi.fn() }));
vi.mock("@/data/shows", async (orig) => ({ ...(await orig<typeof import("@/data/shows")>()), reorderShows: (...a: unknown[]) => reorderShows(...a), archiveShow: (...a: unknown[]) => archiveShow(...a), deleteShow: (...a: unknown[]) => deleteShow(...a) }));

import { useCan } from "@/hooks/useCapabilities";
const mockUseCan = (allowed: Record<string, boolean>) =>
  vi.mocked(useCan).mockImplementation((action: string) => allowed[action] ?? true);

const SHOWS = [
  { id: "s1", program: "Manual", sub_program: null, category: null, description: null, status: "active", main_cast_slots: 2, understudy_slots: 1, airtable_program_key: null, sort_order: 1, dateCount: 0 },
  { id: "s2", program: "Imported", sub_program: null, category: null, description: null, status: "active", main_cast_slots: null, understudy_slots: null, airtable_program_key: "K", sort_order: 2, dateCount: 3 },
  { id: "s3", program: "TJE", sub_program: "Murder", category: null, description: null, status: "active", main_cast_slots: 2, understudy_slots: 1, airtable_program_key: null, sort_order: 3, dateCount: 0 },
  { id: "s4", program: "Solo", sub_program: null, category: null, description: null, status: "active", main_cast_slots: 3, understudy_slots: null, airtable_program_key: null, sort_order: 4, dateCount: 0 },
];
vi.mock("@/hooks/useShows", async (orig) => {
  const real = await orig<typeof import("@/hooks/useShows")>();
  return { ...real, useShows: () => ({ data: SHOWS, isLoading: false, isError: false }) };
});

const DEFAULT_TEMPLATE = ["shows.program", "shows.sub_program", "shows.category", "_computed.slots", "_computed.date_count", "shows.status"];
// The column order the template gives; a test may lead with another column.
const template = { ids: DEFAULT_TEMPLATE };
vi.mock("@/features/editor/EditorContext", () => ({
  useColumnTemplate: () => ({
    orderedColumns: template.ids.map((columnId, order) => ({ columnId, visible: true, order })),
    isVisible: () => true,
    visibleCount: 6,
    activeRole: "admin",
  }),
  useEditorConfig: () => editorConfig,
}));
vi.mock("@/features/editor/ColumnLayoutEditor", () => ({ ColumnLayoutEditor: () => null }));

// framer's drag needs real pointer layout, which jsdom lacks. This stand-in keeps the page's
// wiring under test: an item starts a drag on pointer down and, on pointer up, drops the row
// at the end of the list, then ends the drag, which is when the page saves the order.
vi.mock("framer-motion", async (orig) => {
  const real = await orig<typeof import("framer-motion")>();
  type GroupProps<T> = { values: T[]; onReorder: (next: T[]) => void; children?: React.ReactNode; axis?: string };
  type ItemProps<T> = {
    value: T; children?: React.ReactNode; className?: string;
    onDragStart?: () => void; onDragEnd?: () => void;
  };
  let group: { values: unknown[]; onReorder: (next: unknown[]) => void } | null = null;
  function Group<T>({ values, onReorder, children }: GroupProps<T>) {
    group = { values, onReorder: onReorder as (next: unknown[]) => void };
    return <ul>{children}</ul>;
  }
  const latestDragEnd = new Map<unknown, (() => void) | undefined>();
  function Item<T>({ value, children, className, onDragStart, onDragEnd }: ItemProps<T>) {
    // framer reads the handler at drag end, after the reorder re-rendered the page.
    latestDragEnd.set(value, onDragEnd);
    return (
      <li
        className={className}
        onPointerDown={() => onDragStart?.()}
        onPointerUp={() => {
          if (group) group.onReorder([...group.values.filter((v) => v !== value), value]);
          // Let the reordered state commit before the drag ends, as framer does.
          setTimeout(() => latestDragEnd.get(value)?.(), 0);
        }}
      >
        {children}
      </li>
    );
  }
  return { ...real, Reorder: { Group, Item } };
});

import ProductionsPage from "./ProductionsPage";

describe("ProductionsPage", () => {
  beforeEach(() => {
    template.ids = DEFAULT_TEMPLATE;
  });

  beforeEach(() => { vi.clearAllMocks(); mockUseCan({}); listWidth = 0; editorConfig.isEditorMode = false; editorConfig.getColumnLabel = (id: string) => id; }); // all capabilities default true

  it("uses the full program · sub_program identity label for compound shows", () => {
    renderWithProviders(<ProductionsPage />);
    expect(screen.getByLabelText("Edit TJE · Murder")).toBeInTheDocument();
  });

  it("renders rows and an unconfigured badge for null slots", () => {
    renderWithProviders(<ProductionsPage />);
    expect(screen.getByText("Manual")).toBeInTheDocument();
    expect(screen.getByText("Imported")).toBeInTheDocument();
    expect(screen.getAllByText(/unconfigured/i).length).toBeGreaterThanOrEqual(1);
  });

  it("renders the computed slot column as main + understudy, main-only showing + 0", () => {
    renderWithProviders(<ProductionsPage />);
    // A main-only show (understudy_slots NULL) is configured, not "Unconfigured": it
    // renders its computed 3 + 0 rather than the destructive badge.
    expect(screen.getByText("Solo")).toBeInTheDocument();
    expect(screen.getByText("3 + 0")).toBeInTheDocument();
    expect(screen.getAllByText("2 + 1").length).toBeGreaterThanOrEqual(1);
  });

  it("delete is enabled only for a manual, zero-date show", () => {
    renderWithProviders(<ProductionsPage />);
    expect(screen.getByTestId("delete-s1")).not.toBeDisabled(); // manual, 0 dates
    expect(screen.getByTestId("delete-s2")).toBeDisabled();     // synced + has dates
  });

  it("hard_delete_productions off: no delete control renders (read stays)", () => {
    mockUseCan({ hard_delete_productions: false });
    renderWithProviders(<ProductionsPage />);
    expect(screen.queryByTestId("delete-s1")).not.toBeInTheDocument();
    expect(screen.getByText("Manual")).toBeInTheDocument();
  });

  it("manage_productions off: create and edit are disabled, read stays", () => {
    mockUseCan({ manage_productions: false });
    renderWithProviders(<ProductionsPage />);
    expect(screen.getByRole("button", { name: "New production" })).toBeDisabled();
    expect(screen.getByLabelText("Edit TJE · Murder")).toBeDisabled();
    expect(screen.getByText("Manual")).toBeInTheDocument();
  });

  it("manage_productions on: create and edit are enabled", () => {
    renderWithProviders(<ProductionsPage />);
    expect(screen.getByRole("button", { name: "New production" })).not.toBeDisabled();
    expect(screen.getByLabelText("Edit TJE · Murder")).not.toBeDisabled();
  });

  it("clicking a production's name opens its edit dialog; the pencil stays", async () => {
    renderWithProviders(<ProductionsPage />);
    expect(screen.getByLabelText("Edit Manual")).toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: "Manual" }));
    expect(await screen.findByRole("dialog")).toBeInTheDocument();
  });

  it("manage_productions off: the name is plain text, not a button", () => {
    mockUseCan({ manage_productions: false });
    renderWithProviders(<ProductionsPage />);
    expect(screen.getByText("Manual")).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: "Manual" })).not.toBeInTheDocument();
  });

  it("archive_productions off: archive toggle is disabled for every row", () => {
    mockUseCan({ archive_productions: false });
    renderWithProviders(<ProductionsPage />);
    screen.getAllByLabelText("Toggle archive").forEach((btn) => expect(btn).toBeDisabled());
  });

  it("reorder_productions off: no drag handles render, rows still read", () => {
    mockUseCan({ reorder_productions: false });
    const { container } = renderWithProviders(<ProductionsPage />);
    expect(container.querySelectorAll(".cursor-grab")).toHaveLength(0);
    expect(screen.getByText("Manual")).toBeInTheDocument();
  });

  it("reorder_productions on: drag handles render for the active list", () => {
    const { container } = renderWithProviders(<ProductionsPage />);
    expect(container.querySelectorAll(".cursor-grab").length).toBeGreaterThan(0);
  });

  it("renders configured columns with headers and a date count", () => {
    renderWithProviders(<ProductionsPage />);
    // header label comes from the mocked getColumnLabel (returns the column id)
    expect(screen.getByText("shows.program")).toBeInTheDocument();
    expect(screen.getByText("_computed.date_count")).toBeInTheDocument();
    // date_count cell for the synced show (dateCount: 3)
    expect(screen.getByText(/3 dates/)).toBeInTheDocument();
  });

  it("v3 off: no finish-setup affordance beside New production", () => {
    renderWithProviders(<ProductionsPage />);
    expect(screen.queryByRole("link", { name: /finish setup/i })).not.toBeInTheDocument();
  });

  describe("columns that fit the list width", () => {
    it("narrow list hides category and folds sub-program", () => {
      listWidth = 760;
      renderWithProviders(<ProductionsPage />);
      expect(screen.queryByText("shows.category")).not.toBeInTheDocument();
      expect(screen.queryByText("shows.sub_program")).not.toBeInTheDocument();
      expect(
        screen.getByRole("button", { name: "2 columns hidden to fit: shows.category, shows.sub_program. Choose columns" }),
      ).toHaveTextContent("+2 columns");
      // The sub-program is not lost: it reads as a second line under the name.
      const folded = screen.getByText("Murder");
      expect(folded.closest("[data-column='shows.program']")).toHaveTextContent("TJE");
    });

    it("ticked category comes back and the list scrolls", () => {
      listWidth = 760;
      const { container } = renderWithProviders(<ProductionsPage />);
      fireEvent.click(screen.getByRole("button", { name: /^Columns/ }));
      fireEvent.click(screen.getByRole("checkbox", { name: "shows.category" }));
      expect(container.querySelector("[data-column='shows.category']")).toHaveTextContent("shows.category");
      expect(container.querySelector("[data-overflow]")).toHaveAttribute("data-overflow", "true");
      expect(screen.getByText("Scroll sideways for more.")).toBeInTheDocument();
      // The first column is pinned while the list scrolls.
      expect(container.querySelector("[data-column='shows.program']")?.className).toContain("sticky");
    });

    it("wide list hides nothing", () => {
      listWidth = 1400;
      const { container } = renderWithProviders(<ProductionsPage />);
      for (const id of ["shows.program", "shows.sub_program", "shows.category", "_computed.slots", "_computed.date_count", "shows.status"]) {
        expect(screen.getByText(id)).toBeInTheDocument();
      }
      expect(screen.queryByRole("button", { name: /hidden to fit/ })).not.toBeInTheDocument();
      expect(container.querySelector("[data-overflow]")).toHaveAttribute("data-overflow", "false");
    });

    it("edit still opens the edit dialog with the folded line present", async () => {
      listWidth = 760;
      renderWithProviders(<ProductionsPage />);
      expect(screen.getByText("Murder")).toBeInTheDocument();
      fireEvent.click(screen.getByLabelText("Edit TJE · Murder"));
      expect(await screen.findByRole("dialog")).toBeInTheDocument();
    });

    it("the name still opens the edit dialog with the folded line under it", async () => {
      listWidth = 760;
      renderWithProviders(<ProductionsPage />);
      expect(screen.getByText("Murder")).toBeInTheDocument();
      fireEvent.click(screen.getByRole("button", { name: "TJE" }));
      expect(await screen.findByRole("dialog")).toBeInTheDocument();
    });

    it("drag handle still renders on every row in the Active filter", () => {
      listWidth = 300;
      const { container } = renderWithProviders(<ProductionsPage />);
      expect(container.querySelectorAll(".cursor-grab")).toHaveLength(SHOWS.length);
      const rows = container.querySelectorAll("[data-column='shows.program']");
      // header + one per row, each still naming its show
      expect(within(rows[1] as HTMLElement).getByText("Manual")).toBeInTheDocument();
    });

    it("a drag on the pinned list still ends in a saved order, with the grip and name stuck", async () => {
      listWidth = 300;
      // Waiting lets FinishSetupLink settle into a <Link>, which needs a router.
      const { container } = renderWithProviders(<MemoryRouter><ProductionsPage /></MemoryRouter>);
      const items = container.querySelectorAll("li");
      // The Reorder stand-in above: pointer down starts the drag, drop moves the row to the end.
      // The list overflows at 300px, so the first column (grip and name) sticks.
      expect(container.querySelector("[data-overflow]")).toHaveAttribute("data-overflow", "true");
      const firstCell = items[0].querySelector("[data-column='shows.program']");
      expect(firstCell?.className).toContain("group-data-[overflow=true]/list:sticky");
      expect(firstCell?.querySelector(".cursor-grab")).not.toBeNull();
      fireEvent.pointerDown(items[0]);
      fireEvent.pointerUp(items[0]);
      await waitFor(() => expect(reorderShows).toHaveBeenCalled());
      expect(reorderShows.mock.calls[0][1]).toEqual(["s2", "s3", "s4", "s1"]);
    });

    it("a drag that ends on the name does not open the edit dialog", async () => {
      listWidth = 300;
      const { container } = renderWithProviders(<MemoryRouter><ProductionsPage /></MemoryRouter>);
      const first = container.querySelectorAll("li")[0];
      fireEvent.pointerDown(first);
      fireEvent.pointerUp(first);
      await waitFor(() => expect(reorderShows).toHaveBeenCalled());
      // The click that ends the drag lands on the name, now at the end of the list.
      fireEvent.click(screen.getByRole("button", { name: "Manual" }));
      expect(screen.queryByRole("dialog")).not.toBeInTheDocument();
    });

    it("gives the first column its declared fixed width while the list scrolls", () => {
      listWidth = 300;
      const { container } = renderWithProviders(<ProductionsPage />);
      container.querySelectorAll("[data-column='shows.program']").forEach((cell) => {
        expect(cell.className).toContain("w-44");
        expect(cell.className).toContain("shrink-0");
        expect(cell.className).not.toContain("flex-1");
      });
    });

    it("lets the first column flex while the list fits", () => {
      listWidth = 1400;
      const { container } = renderWithProviders(<ProductionsPage />);
      expect(container.querySelector("[data-column='shows.program']")?.className).toContain("flex-1");
    });

    it("folds the sub-program only under the name: led by another column, it steps aside instead", () => {
      template.ids = ["shows.category", "shows.program", "shows.sub_program", "_computed.slots", "_computed.date_count", "shows.status"];
      listWidth = 760;
      renderWithProviders(<ProductionsPage />);
      expect(screen.queryByText("Murder")).not.toBeInTheDocument();
      expect(screen.getByRole("button", { name: /hidden to fit: .*shows\.sub_program/ })).toBeInTheDocument();
    });

    it("lifts each row into its own layer so a dragged row passes over pinned names", () => {
      listWidth = 300;
      const { container } = renderWithProviders(<ProductionsPage />);
      container.querySelectorAll("li").forEach((li) => {
        expect(li.className).toContain("relative");
        expect(li.className).toContain("isolate");
      });
    });

    it("names columns by their label in the menu, even in editor mode", () => {
      editorConfig.isEditorMode = true;
      editorConfig.getColumnLabel = (id: string) => (id === "shows.category" ? "Category" : id);
      renderWithProviders(<ProductionsPage />);
      fireEvent.click(screen.getByRole("button", { name: /^Columns/ }));
      expect(screen.getByRole("checkbox", { name: "Category" })).toBeInTheDocument();
    });

    it("needs exactly 920px for every column: one pixel less drops category", () => {
      listWidth = 920;
      const { unmount } = renderWithProviders(<ProductionsPage />);
      expect(screen.queryByRole("button", { name: /hidden to fit/ })).not.toBeInTheDocument();
      unmount();
      listWidth = 919;
      renderWithProviders(<ProductionsPage />);
      expect(screen.getByRole("button", { name: /hidden to fit: shows\.category\./ })).toBeInTheDocument();
    });

    it("gives the header action cell and every row's actions the same width", () => {
      listWidth = 1400;
      const { container } = renderWithProviders(<ProductionsPage />);
      const actions = container.querySelectorAll("[data-actions]");
      expect(actions.length).toBe(SHOWS.length + 1);
      actions.forEach((el) => expect(el.className).toContain("w-24"));
    });
  });
});
