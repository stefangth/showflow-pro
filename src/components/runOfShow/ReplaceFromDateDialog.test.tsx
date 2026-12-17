import { describe, it, expect, vi, beforeEach } from "vitest";
import { fireEvent, screen } from "@testing-library/react";
import { renderWithProviders } from "@/test/renderWithProviders";
import type { RunOfShowCopySource } from "@/data/runOfShow";
import i18n from "@/i18n";

vi.mock("sonner", () => ({ toast: { success: vi.fn(), error: vi.fn() } }));
import { toast } from "sonner";

vi.mock("@/hooks/useRunOfShow", () => ({ useCopyRunOfShow: vi.fn() }));
import { useCopyRunOfShow } from "@/hooks/useRunOfShow";
import { ReplaceFromDateDialog } from "./ReplaceFromDateDialog";

const SOURCE: RunOfShowCopySource = {
  sheetId: "sh-2",
  showDateId: "sd-2",
  date: "2026-01-17",
  venue: "Tempodrom",
  status: "fully_filled",
  rowCount: 12,
  suggested: false,
};
const mutate = vi.fn();

function renderDialog(over: Partial<React.ComponentProps<typeof ReplaceFromDateDialog>> = {}) {
  const onClose = vi.fn();
  renderWithProviders(
    <ReplaceFromDateDialog showDateId="sd-4" source={SOURCE} currentRowCount={7} onClose={onClose} {...over} />,
  );
  return { onClose };
}

describe("ReplaceFromDateDialog", () => {
  beforeEach(async () => {
    vi.resetAllMocks();
    await i18n.changeLanguage("en");
    vi.mocked(useCopyRunOfShow).mockReturnValue({ mutate, isPending: false } as never);
  });

  it("renders nothing without a source", () => {
    renderDialog({ source: null });
    expect(screen.queryByRole("alertdialog")).toBeNull();
  });

  it("asks first, with the current row count, and copies nothing yet", () => {
    renderDialog();
    expect(screen.getByRole("alertdialog")).toBeInTheDocument();
    expect(screen.getByText("Replace this running order?")).toBeInTheDocument();
    expect(screen.getByText(/All 7 rows of this date are replaced/)).toBeInTheDocument();
    expect(screen.getByText(/saved in History first, so you can undo this/)).toBeInTheDocument();
    expect(mutate).not.toHaveBeenCalled();
  });

  it("uses the singular for one row", () => {
    renderDialog({ currentRowCount: 1 });
    expect(screen.getByText(/This date's 1 row is replaced/)).toBeInTheDocument();
  });

  it("shows a count-less body when the row count is 0", () => {
    renderDialog({ currentRowCount: 0 });
    expect(screen.getByText(/The rows of this date are replaced by the rows from/)).toBeInTheDocument();
    expect(screen.queryByText(/0 rows/)).toBeNull();
  });

  it("disables Replace while the sheet is refetching", () => {
    renderDialog({ refreshing: true });
    expect(screen.getByRole("button", { name: "Replace" })).toBeDisabled();
  });

  it("copies with replace true only after Replace is pressed, and closes on success", () => {
    const { onClose } = renderDialog();
    fireEvent.click(screen.getByRole("button", { name: "Replace" }));
    expect(mutate).toHaveBeenCalledTimes(1);
    expect(mutate.mock.calls[0][0]).toEqual({ showDateId: "sd-4", sourceSheetId: "sh-2", replace: true });
    expect(onClose).not.toHaveBeenCalled();
    expect(screen.getByRole("alertdialog")).toBeInTheDocument();
    mutate.mock.calls[0][1].onSuccess();
    expect(toast.success).toHaveBeenCalledWith("Running order replaced.");
    expect(onClose).toHaveBeenCalledTimes(1);
  });

  it("closes on error too and keeps the action disabled while pending", () => {
    const { onClose } = renderDialog();
    fireEvent.click(screen.getByRole("button", { name: "Replace" }));
    mutate.mock.calls[0][1].onError();
    expect(onClose).toHaveBeenCalledTimes(1);
    expect(toast.success).not.toHaveBeenCalled();
  });

  it("disables Replace while pending", () => {
    vi.mocked(useCopyRunOfShow).mockReturnValue({ mutate, isPending: true } as never);
    renderDialog();
    expect(screen.getByRole("button", { name: "Replace" })).toBeDisabled();
  });

  it("Cancel calls nothing and closes", () => {
    const { onClose } = renderDialog();
    fireEvent.click(screen.getByRole("button", { name: "Cancel" }));
    expect(mutate).not.toHaveBeenCalled();
    expect(onClose).toHaveBeenCalled();
  });

  it("has German plural copy for one and many rows", () => {
    const de = (count: number) => i18n.t("runOfShow:copy.replaceBody", { lng: "de", count, dateLabel: "Sa., 17.01.2026" });
    expect(de(1)).toBe("Die 1 Zeile dieses Termins wird durch die Zeilen vom Sa., 17.01.2026 ersetzt. Was jetzt da ist, wird vorher im Verlauf gesichert. So kannst Du das rückgängig machen.");
    expect(de(3)).toContain("Alle 3 Zeilen dieses Termins werden");
  });
});
