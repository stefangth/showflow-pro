import { describe, it, expect, vi, beforeEach } from "vitest";
import { fireEvent, screen } from "@testing-library/react";
import { renderWithProviders } from "@/test/renderWithProviders";
import type { RunOfShowTemplate } from "@/data/runOfShow";
import i18n from "@/i18n";

vi.mock("sonner", () => ({ toast: { success: vi.fn(), error: vi.fn() } }));
import { toast } from "sonner";

vi.mock("@/hooks/useRunOfShow", () => ({ useCopyRunOfShowFromTemplate: vi.fn() }));
import { useCopyRunOfShowFromTemplate } from "@/hooks/useRunOfShow";
import { ReplaceFromTemplateDialog } from "./ReplaceFromTemplateDialog";

const TEMPLATE: RunOfShowTemplate = {
  id: "t-1",
  name: "Gala evening",
  description: null,
  rowCount: 34,
  totalSeconds: 7800,
  columnLabels: [],
  defaultShowId: null,
  usedOn: 0,
  updatedAt: "2026-12-01T10:00:00Z",
};
const mutate = vi.fn();

function renderDialog(over: Partial<React.ComponentProps<typeof ReplaceFromTemplateDialog>> = {}) {
  const onClose = vi.fn();
  renderWithProviders(<ReplaceFromTemplateDialog showDateId="sd-4" template={TEMPLATE} onClose={onClose} {...over} />);
  return { onClose };
}

describe("ReplaceFromTemplateDialog", () => {
  beforeEach(async () => {
    vi.resetAllMocks();
    await i18n.changeLanguage("en");
    vi.mocked(useCopyRunOfShowFromTemplate).mockReturnValue({ mutate, isPending: false } as never);
  });

  it("renders nothing without a template", () => {
    renderDialog({ template: null });
    expect(screen.queryByRole("alertdialog")).toBeNull();
  });

  it("names the template and says History keeps what is there now", () => {
    renderDialog();
    expect(screen.getByText("Replace the rows with Gala evening?")).toBeInTheDocument();
    expect(screen.getByText("What is there now is saved in History first, so you can undo this.")).toBeInTheDocument();
    expect(mutate).not.toHaveBeenCalled();
  });

  it("applies with replace true, toasts and closes on success", () => {
    const { onClose } = renderDialog();
    fireEvent.click(screen.getByRole("button", { name: "Replace" }));
    expect(mutate.mock.calls[0][0]).toEqual({ showDateId: "sd-4", templateId: "t-1", replace: true });
    expect(onClose).not.toHaveBeenCalled();
    mutate.mock.calls[0][1].onSuccess();
    expect(toast.success).toHaveBeenCalledWith("Started from Gala evening.");
    expect(onClose).toHaveBeenCalledTimes(1);
  });

  it("closes on error without a success toast", () => {
    const { onClose } = renderDialog();
    fireEvent.click(screen.getByRole("button", { name: "Replace" }));
    mutate.mock.calls[0][1].onError();
    expect(onClose).toHaveBeenCalledTimes(1);
    expect(toast.success).not.toHaveBeenCalled();
  });

  it("disables Replace while refreshing", () => {
    renderDialog({ refreshing: true });
    expect(screen.getByRole("button", { name: "Replace" })).toBeDisabled();
  });

  it("disables Replace while pending", () => {
    vi.mocked(useCopyRunOfShowFromTemplate).mockReturnValue({ mutate, isPending: true } as never);
    renderDialog();
    expect(screen.getByRole("button", { name: "Replace" })).toBeDisabled();
  });

  it("Cancel calls nothing and closes", () => {
    const { onClose } = renderDialog();
    fireEvent.click(screen.getByRole("button", { name: "Cancel" }));
    expect(mutate).not.toHaveBeenCalled();
    expect(onClose).toHaveBeenCalled();
  });
});
