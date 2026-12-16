import { describe, it, expect, vi, beforeEach } from "vitest";
import { fireEvent, screen } from "@testing-library/react";
import { renderWithProviders } from "@/test/renderWithProviders";
import type { RunOfShowTemplate } from "@/data/runOfShow";
import i18n from "@/i18n";

vi.mock("sonner", () => ({ toast: { success: vi.fn(), error: vi.fn() } }));
import { toast } from "sonner";

vi.mock("@/hooks/useRunOfShow", () => ({ useSaveRunOfShowTemplate: vi.fn(), useRunOfShowTemplates: vi.fn() }));
import { useRunOfShowTemplates, useSaveRunOfShowTemplate } from "@/hooks/useRunOfShow";
import { SaveTemplateDialog } from "./SaveTemplateDialog";

const OTHER: RunOfShowTemplate = {
  id: "t-9",
  name: "Old evening",
  description: null,
  rowCount: 3,
  totalSeconds: 600,
  columnLabels: [],
  defaultShowId: "show-1",
  usedOn: 2,
  updatedAt: "2026-12-01T10:00:00Z",
};
const mutate = vi.fn();

function renderDialog(
  over: Partial<React.ComponentProps<typeof SaveTemplateDialog>> = {},
  templates: RunOfShowTemplate[] = [],
) {
  vi.mocked(useRunOfShowTemplates).mockReturnValue({ data: templates, isLoading: false, isError: false } as never);
  const onClose = vi.fn();
  renderWithProviders(
    <SaveTemplateDialog
      sheetId="sh-1"
      orgId="org-1"
      showId="show-1"
      showTitle="Winter Gala"
      rowCount={34}
      totalSeconds={7800}
      columnCount={4}
      open
      onClose={onClose}
      {...over}
    />,
  );
  return { onClose };
}

const nameInput = () => screen.getByLabelText("Name");
const saveButton = () => screen.getByRole("button", { name: "Save template" });
const offerFirst = () => screen.getByRole("checkbox", { name: "Offer it first on new dates of Winter Gala" });

describe("SaveTemplateDialog", () => {
  beforeEach(async () => {
    vi.resetAllMocks();
    await i18n.changeLanguage("en");
    vi.mocked(useSaveRunOfShowTemplate).mockReturnValue({ mutate, isPending: false } as never);
  });

  it("starts with an empty name and Save disabled until a name is typed", () => {
    renderDialog();
    expect(screen.getByRole("heading", { name: "Save as template" })).toBeInTheDocument();
    expect(nameInput()).toHaveValue("");
    expect(saveButton()).toBeDisabled();
    fireEvent.change(nameInput(), { target: { value: "   " } });
    expect(saveButton()).toBeDisabled();
    fireEvent.change(nameInput(), { target: { value: "Gala evening" } });
    expect(saveButton()).toBeEnabled();
    expect(screen.getByText("Optional")).toBeInTheDocument();
  });

  it("caps the name at 80 and the description at 280 characters", () => {
    renderDialog();
    fireEvent.change(nameInput(), { target: { value: "x".repeat(90) } });
    expect(nameInput()).toHaveValue("x".repeat(80));
    fireEvent.change(screen.getByLabelText("Description"), { target: { value: "y".repeat(300) } });
    expect(screen.getByLabelText("Description")).toHaveValue("y".repeat(280));
  });

  it("ticks Offer it first when the show has no default yet", () => {
    renderDialog({}, [{ ...OTHER, defaultShowId: "show-2" }]);
    expect(offerFirst()).toBeChecked();
    expect(screen.getByText("Start from opens on this template for new dates of Winter Gala.")).toBeInTheDocument();
  });

  it("leaves it unticked and names the current default when there is one", () => {
    renderDialog({}, [OTHER]);
    expect(offerFirst()).not.toBeChecked();
    expect(screen.getByText("Replaces Old evening as the first offer.")).toBeInTheDocument();
  });

  it("has no offer-first choice when the show is unknown", () => {
    renderDialog({ showId: null });
    expect(screen.queryByRole("checkbox")).toBeNull();
  });

  it("summarises rows, length and columns and says artist links are left out", () => {
    renderDialog();
    const summary = screen.getByTestId("save-template-summary");
    expect(summary).toHaveTextContent("34 rows · 2:10:00 · 4 columns. Artist links are left out.");
  });

  it("saves trimmed values with the checkbox, toasts and closes on success", () => {
    const { onClose } = renderDialog();
    fireEvent.change(nameInput(), { target: { value: "  Gala evening " } });
    fireEvent.change(screen.getByLabelText("Description"), { target: { value: "  Two acts " } });
    fireEvent.click(saveButton());
    expect(mutate.mock.calls[0][0]).toEqual({
      sheetId: "sh-1",
      name: "Gala evening",
      description: "Two acts",
      defaultForShow: true,
    });
    mutate.mock.calls[0][1].onSuccess();
    expect(toast.success).toHaveBeenCalledWith("Template saved. Find it under Start from on any date.");
    expect(onClose).toHaveBeenCalledTimes(1);
  });

  it("sends a blank description as null and an unticked box as false", () => {
    renderDialog({}, [OTHER]);
    fireEvent.change(nameInput(), { target: { value: "Gala" } });
    fireEvent.click(saveButton());
    expect(mutate.mock.calls[0][0]).toMatchObject({ description: null, defaultForShow: false });
  });

  it("unticking the box saves without the default", () => {
    renderDialog();
    fireEvent.click(offerFirst());
    expect(offerFirst()).not.toBeChecked();
    fireEvent.change(nameInput(), { target: { value: "Gala" } });
    fireEvent.click(saveButton());
    expect(mutate.mock.calls[0][0]).toMatchObject({ defaultForShow: false });
  });

  it("stays open on error (the hook toasts it)", () => {
    const { onClose } = renderDialog();
    fireEvent.change(nameInput(), { target: { value: "Gala" } });
    fireEvent.click(saveButton());
    expect(mutate.mock.calls[0][1].onError).toBeUndefined();
    expect(onClose).not.toHaveBeenCalled();
    expect(screen.getByRole("dialog")).toBeInTheDocument();
  });

  it("disables Save while pending", () => {
    vi.mocked(useSaveRunOfShowTemplate).mockReturnValue({ mutate, isPending: true } as never);
    renderDialog();
    fireEvent.change(nameInput(), { target: { value: "Gala" } });
    expect(saveButton()).toBeDisabled();
  });
});
