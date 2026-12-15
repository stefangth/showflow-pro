import { describe, it, expect, vi, beforeEach } from "vitest";
import { fireEvent, screen, waitFor } from "@testing-library/react";
import { renderWithProviders } from "@/test/renderWithProviders";
import type { RunOfShowCopySource } from "@/data/runOfShow";
import { StartFromPanel } from "./StartFromPanel";

vi.mock("@/hooks/useRunOfShow", () => ({
  useRunOfShowCopySources: vi.fn(),
  useCopyRunOfShow: vi.fn(),
  useEnsureRunOfShowSheet: vi.fn(),
}));
import { useRunOfShowCopySources, useCopyRunOfShow, useEnsureRunOfShowSheet } from "@/hooks/useRunOfShow";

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

const copyMutate = vi.fn();
const ensureMutate = vi.fn();

function setSources(state: { data?: RunOfShowCopySource[]; isLoading?: boolean; isError?: boolean }) {
  vi.mocked(useRunOfShowCopySources).mockReturnValue({
    data: state.data,
    isLoading: state.isLoading ?? false,
    isError: state.isError ?? false,
  } as never);
}
function setPending(copy = false, ensure = false) {
  vi.mocked(useCopyRunOfShow).mockReturnValue({ mutate: copyMutate, isPending: copy } as never);
  vi.mocked(useEnsureRunOfShowSheet).mockReturnValue({ mutate: ensureMutate, isPending: ensure } as never);
}

function renderPanel(over: Partial<React.ComponentProps<typeof StartFromPanel>> = {}) {
  const onTargetNotEmpty = vi.fn();
  renderWithProviders(
    <StartFromPanel
      showDateId="sd-4"
      showTitle="Winter Gala"
      hasSheet={false}
      lang="en"
      onTargetNotEmpty={onTargetNotEmpty}
      {...over}
    />,
  );
  return { onTargetNotEmpty };
}

describe("StartFromPanel", () => {
  beforeEach(() => {
    vi.resetAllMocks();
    setPending();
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

  it("offers the picker and blank without a suggestion", () => {
    setSources({ data: [OLDER] });
    renderPanel();
    expect(screen.getByText("Nothing is planned for this date yet")).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Pick another date" })).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Start blank" })).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: "Use this" })).toBeNull();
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
      <StartFromPanel showDateId="sd-4" showTitle="Gala" hasSheet lang="en" onTargetNotEmpty={vi.fn()} />,
    );
    expect(container).toBeEmptyDOMElement();
  });

  it("disables the buttons while a copy is pending", () => {
    setSources({ data: [SUGGESTED] });
    setPending(true, false);
    renderPanel();
    expect(screen.getByRole("button", { name: "Use this" })).toBeDisabled();
    expect(screen.getByRole("button", { name: "Pick another date" })).toBeDisabled();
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
      <StartFromPanel showDateId="sd-4" showTitle="Gala" hasSheet lang="en" onTargetNotEmpty={vi.fn()} />,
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
});
