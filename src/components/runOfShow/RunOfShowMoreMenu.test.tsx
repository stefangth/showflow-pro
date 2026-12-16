import { describe, it, expect, vi, beforeEach } from "vitest";
import { fireEvent, screen } from "@testing-library/react";
import { renderWithProviders } from "@/test/renderWithProviders";
import i18n from "@/i18n";

vi.mock("sonner", () => ({ toast: { success: vi.fn(), error: vi.fn() } }));
import { toast } from "sonner";

vi.mock("@/hooks/useRunOfShow", () => ({ useClearRunOfShow: vi.fn() }));
import { useClearRunOfShow } from "@/hooks/useRunOfShow";
import { RunOfShowMoreMenu } from "./RunOfShowMoreMenu";

const mutate = vi.fn();

function openConfirm(rowCount = 14, refreshing = false) {
  renderWithProviders(<RunOfShowMoreMenu sheetId="sh-1" dateIso="2027-01-09" rowCount={rowCount} refreshing={refreshing} />);
  fireEvent.keyDown(screen.getByRole("button", { name: "More actions" }), { key: "Enter" });
  fireEvent.click(screen.getByRole("menuitem", { name: "Clear all rows" }));
}

describe("RunOfShowMoreMenu", () => {
  beforeEach(async () => {
    vi.resetAllMocks();
    await i18n.changeLanguage("en");
    vi.mocked(useClearRunOfShow).mockReturnValue({ mutate, isPending: false } as never);
  });

  it("the menu holds Clear all rows and says what stays", () => {
    renderWithProviders(<RunOfShowMoreMenu sheetId="sh-1" dateIso="2027-01-09" rowCount={14} />);
    fireEvent.keyDown(screen.getByRole("button", { name: "More actions" }), { key: "Enter" });
    expect(screen.getByRole("menuitem", { name: "Clear all rows" })).toBeInTheDocument();
    expect(screen.getByText("Columns, share links and settings stay.")).toBeInTheDocument();
  });

  it("confirms with the row count in the title and on the button, and nothing runs before", () => {
    openConfirm();
    expect(screen.getByRole("alertdialog")).toBeInTheDocument();
    expect(screen.getByText("Clear all 14 rows?")).toBeInTheDocument();
    expect(screen.getByText(/Every row on .*9.* goes, with its cell text and linked/)).toBeInTheDocument();
    expect(screen.getByText("This cannot be undone.")).toBeInTheDocument();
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
});
