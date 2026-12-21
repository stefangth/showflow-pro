import { describe, it, expect, vi, beforeEach } from "vitest";
import { fireEvent, screen } from "@testing-library/react";
import { renderWithProviders } from "@/test/renderWithProviders";
import i18n from "@/i18n";

vi.mock("sonner", () => ({ toast: { success: vi.fn(), error: vi.fn() } }));
import { toast } from "sonner";

vi.mock("@/hooks/useRunOfShow", () => ({
  useClearRunOfShow: vi.fn(),
  useSaveRunOfShowTemplate: vi.fn(),
  useRunOfShowTemplates: vi.fn(),
}));
import { useClearRunOfShow, useRunOfShowTemplates, useSaveRunOfShowTemplate } from "@/hooks/useRunOfShow";
import { RunOfShowMoreMenu } from "./RunOfShowMoreMenu";

const mutate = vi.fn();
const saveMutate = vi.fn();
const EXTRA = { orgId: "org-1", showId: "show-1", showTitle: "Winter Gala", totalSeconds: 7800, columnCount: 3 };

function openConfirm(rowCount = 14, refreshing = false) {
  renderWithProviders(<RunOfShowMoreMenu sheetId="sh-1" dateIso="2027-01-09" rowCount={rowCount} refreshing={refreshing} {...EXTRA} />);
  fireEvent.keyDown(screen.getByRole("button", { name: "More actions" }), { key: "Enter" });
  fireEvent.click(screen.getByRole("menuitem", { name: "Clear all rows" }));
}

describe("RunOfShowMoreMenu", () => {
  beforeEach(async () => {
    vi.resetAllMocks();
    await i18n.changeLanguage("en");
    vi.mocked(useClearRunOfShow).mockReturnValue({ mutate, isPending: false } as never);
    vi.mocked(useSaveRunOfShowTemplate).mockReturnValue({ mutate: saveMutate, isPending: false } as never);
    vi.mocked(useRunOfShowTemplates).mockReturnValue({ data: [], isLoading: false, isError: false } as never);
  });

  it("the menu holds Clear all rows and says what stays", () => {
    renderWithProviders(<RunOfShowMoreMenu sheetId="sh-1" dateIso="2027-01-09" rowCount={14} {...EXTRA} />);
    fireEvent.keyDown(screen.getByRole("button", { name: "More actions" }), { key: "Enter" });
    expect(screen.getByRole("menuitem", { name: "Clear all rows" })).toBeInTheDocument();
    expect(screen.getByText("Columns, share links and settings stay.")).toBeInTheDocument();
  });

  it("while the sheet is live, Clear all rows is greyed out and says why", () => {
    renderWithProviders(<RunOfShowMoreMenu sheetId="sh-1" dateIso="2027-01-09" rowCount={14} live {...EXTRA} />);
    fireEvent.keyDown(screen.getByRole("button", { name: "More actions" }), { key: "Enter" });
    const item = screen.getByRole("menuitem", { name: "Clear all rows" });
    expect(item).toHaveAttribute("aria-disabled", "true");
    expect(screen.getByText("You can clear the rows once the sheet is no longer live.")).toBeInTheDocument();
    fireEvent.click(item);
    expect(screen.queryByRole("alertdialog")).not.toBeInTheDocument();
  });

  it("lists Save as template above Clear all rows", () => {
    renderWithProviders(<RunOfShowMoreMenu sheetId="sh-1" dateIso="2027-01-09" rowCount={14} {...EXTRA} />);
    fireEvent.keyDown(screen.getByRole("button", { name: "More actions" }), { key: "Enter" });
    const items = screen.getAllByRole("menuitem").map((i) => i.textContent);
    expect(items).toEqual(["Save as template", "Clear all rows"]);
  });

  it("Save as template opens the dialog with this sheet's summary and saves this sheet", () => {
    renderWithProviders(<RunOfShowMoreMenu sheetId="sh-1" dateIso="2027-01-09" rowCount={14} {...EXTRA} />);
    fireEvent.keyDown(screen.getByRole("button", { name: "More actions" }), { key: "Enter" });
    fireEvent.click(screen.getByRole("menuitem", { name: "Save as template" }));
    expect(screen.getByRole("dialog")).toBeInTheDocument();
    expect(screen.getByTestId("save-template-summary")).toHaveTextContent("14 rows · 2:10:00 · 3 columns.");
    expect(screen.getByRole("checkbox", { name: "Offer it first on new dates of Winter Gala" })).toBeChecked();
    fireEvent.change(screen.getByLabelText("Name"), { target: { value: "Gala evening" } });
    fireEvent.click(screen.getByRole("button", { name: "Save template" }));
    expect(saveMutate.mock.calls[0][0]).toEqual({
      sheetId: "sh-1",
      name: "Gala evening",
      description: null,
      defaultForShow: true,
    });
  });

  it("confirms with the row count in the title and on the button, and nothing runs before", () => {
    openConfirm();
    expect(screen.getByRole("alertdialog")).toBeInTheDocument();
    expect(screen.getByText("Clear all 14 rows?")).toBeInTheDocument();
    expect(screen.getByText(/Every row on .*9.* goes, with its cell text and linked/)).toBeInTheDocument();
    expect(screen.getByText("The rows are saved in History first, so you can undo this.")).toBeInTheDocument();
    expect(mutate).not.toHaveBeenCalled();
  });

  it("a single row reads in the singular", () => {
    openConfirm(1);
    expect(screen.getByText("Clear the only row?")).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Clear 1 row" })).toBeInTheDocument();
  });

  it("Clear runs the clear for this sheet and toasts the count it removed", () => {
    mutate.mockImplementation((_args, opts) => opts.onSuccess(14));
    openConfirm();
    fireEvent.click(screen.getByRole("button", { name: "Clear 14 rows" }));
    expect(mutate).toHaveBeenCalledWith({ sheetId: "sh-1" }, expect.anything());
    expect(toast.success).toHaveBeenCalledWith("Cleared 14 rows.");
    expect(screen.queryByRole("alertdialog")).not.toBeInTheDocument();
  });

  it("Cancel closes without clearing", () => {
    openConfirm();
    fireEvent.click(screen.getByRole("button", { name: "Cancel" }));
    expect(mutate).not.toHaveBeenCalled();
    expect(screen.queryByRole("alertdialog")).not.toBeInTheDocument();
  });

  it("Clear waits while the sheet is refreshing, since the count may be stale", () => {
    openConfirm(14, true);
    expect(screen.getByRole("button", { name: "Clear 14 rows" })).toBeDisabled();
  });

  it("holds Replace from another date, which opens the date list and hands back the pick", () => {
    const onReplaceFrom = vi.fn();
    const source = { sheetId: "sh-2", date: "2027-01-02", venue: "Main Hall", status: "scheduled", rowCount: 9 };
    renderWithProviders(
      <RunOfShowMoreMenu
        sheetId="sh-1"
        dateIso="2027-01-09"
        rowCount={14}
        {...EXTRA}
        replaceSources={[source] as never}
        onReplaceFrom={onReplaceFrom}
      />,
    );
    fireEvent.keyDown(screen.getByRole("button", { name: "More actions" }), { key: "Enter" });
    const items = screen.getAllByRole("menuitem");
    expect(items[0].textContent).toMatch(/^Replace from another/);
    fireEvent.click(items[0]);
    fireEvent.click(screen.getByText("Main Hall"));
    expect(onReplaceFrom).toHaveBeenCalledWith(source);
  });

  it("offers no Replace while live or without dates", () => {
    renderWithProviders(<RunOfShowMoreMenu sheetId="sh-1" dateIso="2027-01-09" rowCount={14} live {...EXTRA} replaceSources={[]} onReplaceFrom={vi.fn()} />);
    fireEvent.keyDown(screen.getByRole("button", { name: "More actions" }), { key: "Enter" });
    expect(screen.queryByRole("menuitem", { name: /Replace from/ })).toBeNull();
  });
});
