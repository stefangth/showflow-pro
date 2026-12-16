import { describe, it, expect, vi, beforeEach } from "vitest";
import { fireEvent, screen, waitFor } from "@testing-library/react";
import { renderWithProviders } from "@/test/renderWithProviders";
import type { RunOfShowCopySource } from "@/data/runOfShow";
import { StartFromPanel } from "./StartFromPanel";

vi.mock("sonner", () => ({ toast: { success: vi.fn(), error: vi.fn() } }));
import { toast } from "sonner";

vi.mock("@/hooks/useRunOfShow", () => ({
  useRunOfShowCopySources: vi.fn(),
  useCopyRunOfShow: vi.fn(),
  useEnsureRunOfShowSheet: vi.fn(),
  useRunOfShowTemplates: vi.fn(),
  useCopyRunOfShowFromTemplate: vi.fn(),
}));
import {
  useRunOfShowCopySources,
  useCopyRunOfShow,
  useEnsureRunOfShowSheet,
  useRunOfShowTemplates,
  useCopyRunOfShowFromTemplate,
} from "@/hooks/useRunOfShow";
import type { RunOfShowTemplate } from "@/data/runOfShow";

const src = (over: Partial<RunOfShowCopySource>): RunOfShowCopySource => ({
  sheetId: "sh-x",
  showDateId: "sd-x",
  date: "2026-01-17",
  venue: "Tempodrom",
  status: "fully_filled",
  rowCount: 12,
  suggested: false,
  ...over,
});

const SUGGESTED = src({ sheetId: "sh-2", date: "2026-01-17", suggested: true });
const OLDER = src({ sheetId: "sh-1", date: "2026-01-10", rowCount: 1 });
const LATER = src({ sheetId: "sh-5", date: "2026-03-01", venue: "Arena", status: "cancelled", rowCount: 4 });

const tpl = (over: Partial<RunOfShowTemplate>): RunOfShowTemplate => ({
  id: "t-x",
  name: "Template",
  description: null,
  rowCount: 34,
  totalSeconds: 7800,
  columnLabels: ["Light", "Sound"],
  defaultShowId: null,
  usedOn: 0,
  updatedAt: "2026-12-01T10:00:00Z",
  ...over,
});
const GALA = tpl({ id: "t-gala", name: "Gala evening" });
const TOUR = tpl({ id: "t-tour", name: "Tour standard", rowCount: 1, totalSeconds: 600, columnLabels: [] });
const OWN = tpl({ id: "t-own", name: "Winter default", defaultShowId: "show-1" });

const copyMutate = vi.fn();
const ensureMutate = vi.fn();
const templateMutate = vi.fn();

function setSources(state: { data?: RunOfShowCopySource[]; isLoading?: boolean; isError?: boolean }) {
  vi.mocked(useRunOfShowCopySources).mockReturnValue({
    data: state.data,
    isLoading: state.isLoading ?? false,
    isError: state.isError ?? false,
  } as never);
}
function setTemplates(state: { data?: RunOfShowTemplate[]; isLoading?: boolean; isError?: boolean }) {
  vi.mocked(useRunOfShowTemplates).mockReturnValue({
    data: state.data,
    isLoading: state.isLoading ?? false,
    isError: state.isError ?? false,
  } as never);
}
function setPending(copy = false, ensure = false, template = false) {
  vi.mocked(useCopyRunOfShow).mockReturnValue({ mutate: copyMutate, isPending: copy } as never);
  vi.mocked(useEnsureRunOfShowSheet).mockReturnValue({ mutate: ensureMutate, isPending: ensure } as never);
  vi.mocked(useCopyRunOfShowFromTemplate).mockReturnValue({ mutate: templateMutate, isPending: template } as never);
}

function renderPanel(over: Partial<React.ComponentProps<typeof StartFromPanel>> = {}) {
  const onTargetNotEmpty = vi.fn();
  const onTemplateTargetNotEmpty = vi.fn();
  renderWithProviders(
    <StartFromPanel
      showDateId="sd-4"
      showTitle="Winter Gala"
      orgId="org-1"
      showId="show-1"
      hasSheet={false}
      lang="en"
      onTargetNotEmpty={onTargetNotEmpty}
      onTemplateTargetNotEmpty={onTemplateTargetNotEmpty}
      {...over}
    />,
  );
  return { onTargetNotEmpty, onTemplateTargetNotEmpty };
}

describe("StartFromPanel", () => {
  beforeEach(() => {
    vi.resetAllMocks();
    setPending();
    setTemplates({ data: [] });
  });

  it("shows today's empty state when there are no sources", () => {
    setSources({ data: [] });
    renderPanel();
    expect(screen.getByText("Nothing is planned for this date yet")).toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: "Start blank" }));
    expect(ensureMutate.mock.calls[0][0]).toEqual({ showDateId: "sd-4", lang: "en" });
    expect(screen.queryByText("Pick another date")).toBeNull();
  });

  it("falls back to the no-sources state when sources fail to load", () => {
    setSources({ isError: true });
    renderPanel();
    expect(screen.getByText("Nothing is planned for this date yet")).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Start blank" })).toBeInTheDocument();
  });

  it("shows a skeleton while sources load", () => {
    setSources({ isLoading: true });
    renderPanel();
    expect(screen.getByTestId("start-from-loading")).toBeInTheDocument();
  });

  it("offers the suggestion with its row count and copies it without replace", () => {
    setSources({ data: [LATER, SUGGESTED, OLDER] });
    renderPanel();
    expect(screen.getByText(/Start from Winter Gala at Tempodrom, /)).toBeInTheDocument();
    expect(screen.getByText("12 rows")).toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: "Use this" }));
    expect(copyMutate).toHaveBeenCalledTimes(1);
    expect(copyMutate.mock.calls[0][0]).toEqual({ showDateId: "sd-4", sourceSheetId: "sh-2", replace: false });
  });

  it("lists every source in the picker and copies the picked one", async () => {
    setSources({ data: [LATER, SUGGESTED, OLDER] });
    renderPanel();
    fireEvent.click(screen.getByRole("button", { name: "Pick another date" }));
    const options = await screen.findAllByRole("option");
    expect(options).toHaveLength(3);
    expect(options[0]).toHaveTextContent("Arena");
    expect(options[0]).toHaveTextContent("Cancelled");
    expect(options[0]).toHaveTextContent("4 rows");
    expect(options[2]).toHaveTextContent("1 row");
    expect(options[2]).not.toHaveTextContent("1 rows");
    expect(screen.getByText("Newest first. Later dates are listed too.")).toBeInTheDocument();
    fireEvent.click(options[2]);
    expect(copyMutate.mock.calls[0][0]).toEqual({ showDateId: "sd-4", sourceSheetId: "sh-1", replace: false });
  });

  it("opens on Blank without a suggestion or templates, and the date tab still has the picker", () => {
    setSources({ data: [OLDER] });
    renderPanel();
    expect(screen.getByText("Start this run of show")).toBeInTheDocument();
    expect(screen.getByRole("tab", { name: "Blank" })).toHaveAttribute("aria-selected", "true");
    expect(screen.getByText("An empty sheet with your starting columns from Settings.")).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Start blank" })).toBeInTheDocument();
    expect(screen.queryByRole("tab", { name: "A template" })).toBeNull();
    fireEvent.click(screen.getByRole("tab", { name: "An earlier date" }));
    expect(screen.getByRole("button", { name: "Pick another date" })).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: "Use this" })).toBeNull();
    expect(screen.queryByRole("button", { name: "Start blank" })).toBeNull();
  });

  it("has no Start blank when the empty sheet already exists", () => {
    setSources({ data: [SUGGESTED] });
    renderPanel({ hasSheet: true });
    expect(screen.getByRole("button", { name: "Use this" })).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: "Start blank" })).toBeNull();
  });

  it("renders nothing for an existing empty sheet without sources", () => {
    setSources({ data: [] });
    const { container } = renderWithProviders(
      <StartFromPanel showDateId="sd-4" showTitle="Gala" orgId="org-1" showId="show-1" hasSheet lang="en" onTargetNotEmpty={vi.fn()} />,
    );
    expect(container).toBeEmptyDOMElement();
  });

  it("disables the buttons while a copy is pending", () => {
    setSources({ data: [SUGGESTED] });
    setPending(true, false);
    renderPanel();
    expect(screen.getByRole("button", { name: "Use this" })).toBeDisabled();
    expect(screen.getByRole("button", { name: "Pick another date" })).toBeDisabled();
    fireEvent.click(screen.getByRole("tab", { name: "Blank" }));
    expect(screen.getByRole("button", { name: "Start blank" })).toBeDisabled();
  });

  it("hands a not-empty answer to the page with the source", async () => {
    setSources({ data: [SUGGESTED] });
    copyMutate.mockImplementation((_a: unknown, o: { onError: (e: unknown) => void }) =>
      o.onError({ message: "run_of_show_copy_target_not_empty" }),
    );
    const { onTargetNotEmpty } = renderPanel();
    fireEvent.click(screen.getByRole("button", { name: "Use this" }));
    await waitFor(() => expect(onTargetNotEmpty).toHaveBeenCalledWith(SUGGESTED));
  });

  it("does not call onTargetNotEmpty for other errors", () => {
    setSources({ data: [SUGGESTED] });
    copyMutate.mockImplementation((_a: unknown, o: { onError: (e: unknown) => void }) =>
      o.onError({ message: "run_of_show_copy_source_not_found" }),
    );
    const { onTargetNotEmpty } = renderPanel();
    fireEvent.click(screen.getByRole("button", { name: "Use this" }));
    expect(onTargetNotEmpty).not.toHaveBeenCalled();
  });

  it("falls back to No venue for an empty string venue", () => {
    setSources({ data: [src({ sheetId: "sh-2", suggested: true, venue: "" })] });
    renderPanel();
    expect(screen.getByText(/Start from Winter Gala at No venue, /)).toBeInTheDocument();
  });

  it("renders nothing while sources load when the sheet already exists", () => {
    setSources({ isLoading: true });
    const { container } = renderWithProviders(
      <StartFromPanel showDateId="sd-4" showTitle="Gala" orgId="org-1" showId="show-1" hasSheet lang="en" onTargetNotEmpty={vi.fn()} />,
    );
    expect(container).toBeEmptyDOMElement();
    expect(screen.queryByTestId("start-from-loading")).toBeNull();
  });

  it("ignores a second click while a copy is in flight", () => {
    setSources({ data: [SUGGESTED] });
    renderPanel();
    const btn = screen.getByRole("button", { name: "Use this" });
    fireEvent.click(btn);
    fireEvent.click(btn);
    expect(copyMutate).toHaveBeenCalledTimes(1);
  });

  it("allows another copy after the first settles", () => {
    setSources({ data: [SUGGESTED] });
    copyMutate.mockImplementation((_a: unknown, o: { onSettled: () => void }) => o.onSettled());
    renderPanel();
    const btn = screen.getByRole("button", { name: "Use this" });
    fireEvent.click(btn);
    fireEvent.click(btn);
    expect(copyMutate).toHaveBeenCalledTimes(2);
  });

  it("ignores a second Start blank click while ensure is in flight", () => {
    setSources({ data: [] });
    renderPanel();
    const btn = screen.getByRole("button", { name: "Start blank" });
    fireEvent.click(btn);
    fireEvent.click(btn);
    expect(ensureMutate).toHaveBeenCalledTimes(1);
  });

  describe("templates", () => {
    it("opens on the default template for this show, sorted first and selected", () => {
      setSources({ data: [SUGGESTED] });
      setTemplates({ data: [GALA, TOUR, OWN] });
      renderPanel();
      expect(screen.getByRole("tab", { name: "A template" })).toHaveAttribute("aria-selected", "true");
      const tiles = screen.getAllByRole("button").filter((b) => b.hasAttribute("aria-pressed"));
      expect(tiles.map((b) => b.textContent)).toEqual([
        expect.stringContaining("Winter default"),
        expect.stringContaining("Gala evening"),
        expect.stringContaining("Tour standard"),
      ]);
      expect(tiles[0]).toHaveAttribute("aria-pressed", "true");
      expect(screen.getByRole("button", { name: "Start from Winter default" })).toBeInTheDocument();
    });

    it("opens on the suggested date when no template is the default for this show", () => {
      setSources({ data: [SUGGESTED] });
      setTemplates({ data: [GALA, TOUR] });
      renderPanel();
      expect(screen.getByRole("tab", { name: "An earlier date" })).toHaveAttribute("aria-selected", "true");
      expect(screen.getByRole("button", { name: "Use this" })).toBeInTheDocument();
    });

    it("opens on the first template without a suggestion, and hides the date tab without sources", () => {
      setSources({ data: [] });
      setTemplates({ data: [GALA, TOUR] });
      renderPanel();
      expect(screen.getByRole("tab", { name: "A template" })).toHaveAttribute("aria-selected", "true");
      expect(screen.queryByRole("tab", { name: "An earlier date" })).toBeNull();
      expect(screen.getByRole("tab", { name: "Blank" })).toBeInTheDocument();
      expect(screen.getByRole("button", { name: "Start from Gala evening" })).toBeInTheDocument();
    });

    it("offers templates on a first date and has no Blank tab when the sheet exists", () => {
      setSources({ data: [] });
      setTemplates({ data: [GALA] });
      renderPanel({ hasSheet: true });
      // Only one tab is offered, so there is no switch at all.
      expect(screen.queryByRole("tablist")).toBeNull();
      expect(screen.getByRole("button", { name: "Start from Gala evening" })).toBeInTheDocument();
      expect(screen.queryByRole("button", { name: "Start blank" })).toBeNull();
    });

    it("shows rows, length and column chips on a tile", () => {
      setSources({ data: [] });
      setTemplates({ data: [GALA, TOUR] });
      renderPanel();
      expect(screen.getByText("34 rows")).toBeInTheDocument();
      expect(screen.getByText("2:10:00")).toBeInTheDocument();
      expect(screen.getByText("Light")).toBeInTheDocument();
      expect(screen.getByText("Sound")).toBeInTheDocument();
      expect(screen.getByText("1 row")).toBeInTheDocument();
      expect(screen.getByText("10:00")).toBeInTheDocument();
    });

    it("selecting another tile moves the ring and the action, and applies it without replace", () => {
      setSources({ data: [] });
      setTemplates({ data: [GALA, TOUR] });
      templateMutate.mockImplementation((_a: unknown, o: { onSuccess: () => void }) => o.onSuccess());
      renderPanel();
      const tour = screen.getByRole("button", { name: /^Tour standard/ });
      fireEvent.click(tour);
      expect(tour).toHaveAttribute("aria-pressed", "true");
      expect(screen.getByRole("button", { name: /^Gala evening/ })).toHaveAttribute("aria-pressed", "false");
      fireEvent.click(screen.getByRole("button", { name: "Start from Tour standard" }));
      expect(templateMutate).toHaveBeenCalledTimes(1);
      expect(templateMutate.mock.calls[0][0]).toEqual({ showDateId: "sd-4", templateId: "t-tour", replace: false });
      expect(toast.success).toHaveBeenCalledWith("Started from Tour standard.");
    });

    it("hands a not-empty answer for a template to the page", async () => {
      setSources({ data: [] });
      setTemplates({ data: [GALA] });
      templateMutate.mockImplementation((_a: unknown, o: { onError: (e: unknown) => void }) =>
        o.onError({ message: "run_of_show_copy_target_not_empty" }),
      );
      const { onTemplateTargetNotEmpty } = renderPanel();
      fireEvent.click(screen.getByRole("button", { name: "Start from Gala evening" }));
      await waitFor(() => expect(onTemplateTargetNotEmpty).toHaveBeenCalledWith(GALA));
    });

    it("does not hand other template errors to the page", () => {
      setSources({ data: [] });
      setTemplates({ data: [GALA] });
      templateMutate.mockImplementation((_a: unknown, o: { onError: (e: unknown) => void }) =>
        o.onError({ message: "run_of_show_template_not_found" }),
      );
      const { onTemplateTargetNotEmpty } = renderPanel();
      fireEvent.click(screen.getByRole("button", { name: "Start from Gala evening" }));
      expect(onTemplateTargetNotEmpty).not.toHaveBeenCalled();
    });

    it("ignores a second click while a template is applying", () => {
      setSources({ data: [] });
      setTemplates({ data: [GALA] });
      renderPanel();
      const btn = screen.getByRole("button", { name: "Start from Gala evening" });
      fireEvent.click(btn);
      fireEvent.click(btn);
      expect(templateMutate).toHaveBeenCalledTimes(1);
    });

    it("falls back to the plain empty state when templates fail to load and there are no sources", () => {
      setSources({ data: [] });
      setTemplates({ isError: true });
      renderPanel();
      expect(screen.getByText("Nothing is planned for this date yet")).toBeInTheDocument();
    });

    it("shows the skeleton while templates load", () => {
      setSources({ data: [SUGGESTED] });
      setTemplates({ isLoading: true });
      renderPanel();
      expect(screen.getByTestId("start-from-loading")).toBeInTheDocument();
    });
  });
});
