import { describe, it, expect, vi, beforeEach } from "vitest";
import { fireEvent, screen } from "@testing-library/react";
import { renderWithProviders } from "@/test/renderWithProviders";
import i18n from "@/i18n";

vi.mock("sonner", () => ({ toast: { success: vi.fn(), error: vi.fn() } }));
import { toast } from "sonner";
vi.mock("@/hooks/useRunOfShow", () => ({ useSaveRunOfShowVersion: vi.fn() }));
import { useSaveRunOfShowVersion } from "@/hooks/useRunOfShow";
import { SaveVersionDialog, VERSION_LABEL_MAX } from "./SaveVersionDialog";

const mutate = vi.fn();

function setup() {
  vi.mocked(useSaveRunOfShowVersion).mockReturnValue({ mutate, isPending: false } as never);
  const onClose = vi.fn();
  renderWithProviders(<SaveVersionDialog sheetId="sh-1" open onClose={onClose} />);
  return { onClose, input: screen.getByLabelText("Name") as HTMLInputElement };
}

describe("SaveVersionDialog", () => {
  beforeEach(async () => {
    vi.resetAllMocks();
    await i18n.changeLanguage("en");
  });

  it("asks for a name with an example, and Save waits for one", () => {
    const { input } = setup();
    expect(input).toHaveAttribute("placeholder", "For example Final for dress rehearsal");
    expect(screen.getByRole("button", { name: "Save" })).toBeDisabled();
    fireEvent.change(input, { target: { value: "   " } });
    expect(screen.getByRole("button", { name: "Save" })).toBeDisabled();
  });

  it("saves the trimmed name for this sheet, toasts and closes", () => {
    mutate.mockImplementation((_args, opts) => opts.onSuccess("v-new"));
    const { input, onClose } = setup();
    fireEvent.change(input, { target: { value: "  Final for dress  " } });
    fireEvent.click(screen.getByRole("button", { name: "Save" }));
    expect(mutate).toHaveBeenCalledWith({ sheetId: "sh-1", label: "Final for dress" }, expect.anything());
    expect(toast.success).toHaveBeenCalledWith("Version saved");
    expect(onClose).toHaveBeenCalled();
  });

  it("caps the name at 80 characters", () => {
    const { input } = setup();
    expect(VERSION_LABEL_MAX).toBe(80);
    expect(input).toHaveAttribute("maxLength", "80");
    fireEvent.change(input, { target: { value: "x".repeat(95) } });
    expect(input.value).toHaveLength(80);
  });

  it("Cancel closes without saving", () => {
    const { onClose } = setup();
    fireEvent.click(screen.getByRole("button", { name: "Cancel" }));
    expect(onClose).toHaveBeenCalled();
    expect(mutate).not.toHaveBeenCalled();
  });
});
